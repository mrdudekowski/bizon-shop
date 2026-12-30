import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMediaSnapshot } from "../../../scripts/snapshotStaticMedia.js";
import { runAtomicStaticBuild } from "../../../scripts/buildWithContentRevision.js";
import { createArticleStructuredData, createProductStructuredData, jsonLdScriptContent } from "../seo/structuredData";

const temporaryDirectories: string[] = [];
const revision = `sha256:${"a".repeat(64)}`;

async function temporaryDirectory() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "bizon-media-snapshot-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("static media snapshot", () => {
  it.each(["before", "inside"])("handles a push boundary %s a URL in Flight without text records", async (boundary) => {
    const outDir = await temporaryDirectory();
    const sourceUrl = "https://media.example/bucket/cover.png";
    const body = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const flight = (image: string, src: string) =>
      `a:["$","meta","1",{"property":"og:image","content":"${image}"}]\n` +
      `b:["$","img",null,{"src":"${src}"}]\n`;
    const stream = flight(sourceUrl, sourceUrl);
    const split = stream.indexOf(sourceUrl) + (boundary === "before" ? 0 : sourceUrl.indexOf(".png"));
    const chunks = [stream.slice(0, split), stream.slice(split)];
    const inline = chunks.map((chunk) => `<script>self.__next_f.push(${JSON.stringify([1, chunk])})</script>`);
    await writeFile(path.join(outDir, "index.html"), `<meta property="og:image" content="${sourceUrl}"/>${inline.join("")}`);
    await writeFile(path.join(outDir, "index.txt"), stream);
    const fetchImpl = vi.fn(async () => new Response(body, { headers: { "content-type": "image/png" } }));

    await createMediaSnapshot({
      outDir, revision, publicOrigin: "https://site.test", publicMediaUrl: "https://media.example/bucket", fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(sourceUrl, expect.any(Object));
    const localPath = `/snapshot-media/${createHash("sha256").update(body).digest("hex")}.png`;
    const image = "https://site.test" + localPath;
    const html = await readFile(path.join(outDir, "index.html"), "utf8");
    const embedded = [...html.matchAll(/self\.__next_f\.push\((.*?)\)<\/script>/g)].map((m) => JSON.parse(m[1])[1]).join("");
    expect(html).toContain(`<meta property="og:image" content="${image}"/>`);
    expect(embedded).toBe(flight(image, localPath));
    expect(await readFile(path.join(outDir, "index.txt"), "utf8")).toBe(embedded);
  });

  it("detects the only Flight text header when its byte count spans two inline pushes", async () => {
    const outDir = await temporaryDirectory();
    const sourceUrl = "https://media.example/bucket/cover.png";
    const body = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const schema = (image: string) => jsonLdScriptContent({ headline: "Статья ".repeat(160), image });
    const length = Buffer.byteLength(schema(sourceUrl)).toString(16);
    const ref = '6:["$","script","0",{"type":"application/ld+json","dangerouslySetInnerHTML":{"__html":"$1a"}}]\n';
    const pushes = [`1a:T${length[0]}`, `${length.slice(1)},${schema(sourceUrl)}${ref}`]
      .map((chunk) => `<script>self.__next_f.push(${JSON.stringify([1, chunk])})</script>`);
    await writeFile(path.join(outDir, "index.html"), `<img src="${sourceUrl}"/>${pushes.join("")}`);

    await createMediaSnapshot({
      outDir, revision, publicOrigin: "https://site.test", publicMediaUrl: "https://media.example/bucket",
      fetchImpl: vi.fn().mockResolvedValue(new Response(body, { headers: { "content-type": "image/png" } })),
    });

    const localPath = `/snapshot-media/${createHash("sha256").update(body).digest("hex")}.png`;
    const html = await readFile(path.join(outDir, "index.html"), "utf8");
    expect(html).toContain(`<img src="${localPath}"/>`);
    const embedded = [...html.matchAll(/self\.__next_f\.push\((.*?)\)<\/script>/g)].map((m) => JSON.parse(m[1])[1]).join("");
    const expected = schema("https://site.test" + localPath);
    expect(embedded).toBe(`1a:T${Buffer.byteLength(expected).toString(16)},${expected}${ref}`);
  });

  it("preserves UTF-8 Flight text framing for long JSON-LD and ordinary content across inline chunks and .txt", async () => {
    const outDir = await temporaryDirectory();
    const sourceUrl = "https://media.example/bucket/tyre.png";
    const body = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const publicOrigin = "https://site.test";
    const article = createArticleStructuredData({
      path: "/tire-iq/tyre", title: "Ресурс шины", image: sourceUrl,
      excerpt: "Проверьте давление в шинах 🛞. ".repeat(50),
    });
    const schema = jsonLdScriptContent(article);
    const text = `<p>${"Описание ".repeat(130)}</p>\n<img src="${sourceUrl}"></script>`;
    const ref = JSON.stringify(["$", "script", "0", {
      type: "application/ld+json", dangerouslySetInnerHTML: { __html: "$1a" },
    }]);
    const chunks = [
      `1:"$Sreact.fragment"\n1a:T${Buffer.byteLength(schema).toString(16)},`,
      schema,
      `1b:T${Buffer.byteLength(text).toString(16)},`,
      text,
      `6:[${ref},{"body":"$1b","image":"${sourceUrl}"}]\n`,
    ];
    await writeFile(path.join(outDir, "index.txt"), chunks.join(""));
    const inline = chunks.map((chunk) => {
      const push = JSON.stringify([1, chunk]).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e");
      return `<script>self.__next_f.push(${push})</script>`;
    });
    await writeFile(path.join(outDir, "index.html"), `<script type="application/ld+json">${schema}</script>${inline.join("")}`);

    await createMediaSnapshot({
      outDir, revision, publicOrigin, publicMediaUrl: "https://media.example/bucket",
      fetchImpl: vi.fn().mockResolvedValue(new Response(body, { headers: { "content-type": "image/png" } })),
    });

    const localPath = `/snapshot-media/${createHash("sha256").update(body).digest("hex")}.png`;
    const html = await readFile(path.join(outDir, "index.html"), "utf8");
    const flight = await readFile(path.join(outDir, "index.txt"), "utf8");
    const embedded = [...html.matchAll(/self\.__next_f\.push\((.*?)\)<\/script>/g)].map((m) => JSON.parse(m[1])[1]).join("");
    expect(embedded).toEqual(flight);
    expect(html).not.toContain(sourceUrl);
    expect(html).not.toContain("</p>");
    const expectedSchema = jsonLdScriptContent({ ...article, image: publicOrigin + localPath });
    expect(html).toContain(`<script type="application/ld+json">${expectedSchema}</script>`);
    const expectedText = text.replace(sourceUrl, localPath);
    expect(flight).toEqual(
      `1:"$Sreact.fragment"\n1a:T${Buffer.byteLength(expectedSchema).toString(16)},${expectedSchema}` +
      `1b:T${Buffer.byteLength(expectedText).toString(16)},${expectedText}` +
      `6:[${ref},{"body":"$1b","image":"${localPath}"}]\n`,
    );
  });

  it.each([undefined, "https://site.test"])("keeps assets local and uses %s for HTML and React metadata", async (publicOrigin) => {
    const outDir = await temporaryDirectory();
    const sourceUrl = "https://media.example/bucket/bizon/media/wheel.png";
    const body = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      Buffer.from("snapshot fixture"),
    ]);
    const product = createProductStructuredData({
      name: "Диск </script>", path: "/shop/product/wheel", image: sourceUrl,
      offer: { price: 120000, available: true },
    });
    const schema = jsonLdScriptContent(product);
    const flight = JSON.stringify([
      ["$", "meta", "10", { property: "og:image", content: sourceUrl }],
      ["$", "meta", "16", { name: "twitter:image", content: sourceUrl }],
      ["$", "script", "0", { type: "application/ld+json", dangerouslySetInnerHTML: { __html: schema } }],
      ["$", "$L1", null, { image: sourceUrl, imageUrl: sourceUrl, poster: sourceUrl }],
    ]);
    const push = JSON.stringify([1, `a:${flight}\n`]);
    await writeFile(path.join(outDir, "index.txt"), `a:${flight}\n`);
    await writeFile(path.join(outDir, "index.html"), [
      `<meta property="og:image" content="${sourceUrl}"/>`,
      `<meta name="twitter:image" content="${sourceUrl}"/>`,
      `<img src="${sourceUrl}"/><video poster="${sourceUrl}"></video>`,
      `<script type="application/ld+json">${schema}</script>`,
      `<script>self.__next_f.push(${push})</script>`,
    ].join(""));
    const fetchImpl = vi.fn().mockResolvedValue(new Response(body, { headers: { "content-type": "image/png" } }));

    await createMediaSnapshot({ outDir, revision, publicMediaUrl: "https://media.example/bucket", publicOrigin, fetchImpl });

    const localPath = `/snapshot-media/${createHash("sha256").update(body).digest("hex")}.png`;
    const image = (publicOrigin ?? "") + localPath;
    const manifest = JSON.parse(await readFile(path.join(outDir, "media-manifest.json"), "utf8"));
    expect(manifest.files).toMatchObject([{ path: localPath, sourceUrl }]);
    expect(fetchImpl).toHaveBeenCalledOnce();
    const html = await readFile(path.join(outDir, "index.html"), "utf8");
    expect(html).not.toContain(sourceUrl);
    expect(html).toContain(`<img src="${localPath}"/><video poster="${localPath}">`);
    expect(html).toContain(`property="og:image" content="${image}"`);
    expect(html).toContain(`name="twitter:image" content="${image}"`);
    const ld = html.split('<script type="application/ld+json">')[1].split("</script>")[0];
    expect(JSON.parse(ld)).toEqual({ ...product, image });

    const txt = await readFile(path.join(outDir, "index.txt"), "utf8");
    const embedded = JSON.parse(html.split("self.__next_f.push(")[1].split(")</script>")[0]);
    expect(embedded[1]).toEqual(txt);
    expect(txt).not.toContain(sourceUrl);
    const [og, twitter, script, props] = JSON.parse(txt.slice("a:".length));
    expect([og[3].content, twitter[3].content]).toEqual([image, image]);
    expect(JSON.parse(script[3].dangerouslySetInnerHTML.__html)).toEqual({ ...product, image });
    expect(props[3]).toEqual({ image: localPath, imageUrl: localPath, poster: localPath });
  });

  it("copies referenced S3 media, rewrites exported references, and records a checksum manifest", async () => {
    const outDir = await temporaryDirectory();
    const sourceUrl = "https://media.example/bucket/bizon/media/wheel.png";
    const body = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      Buffer.from("snapshot fixture"),
    ]);
    await writeFile(path.join(outDir, "index.html"), `<img src="${sourceUrl}" alt="Wheel">`);
    await writeFile(path.join(outDir, "index.txt"), JSON.stringify({ imageUrl: sourceUrl }));
    const fetchImpl = vi.fn().mockResolvedValue(new Response(body, {
      status: 200,
      headers: { "content-type": "image/png" },
    }));

    const summary = await createMediaSnapshot({
      outDir,
      revision,
      publicMediaUrl: "https://media.example/bucket",
      fetchImpl,
    });

    const checksum = createHash("sha256").update(body).digest("hex");
    const localPath = `/snapshot-media/${checksum}.png`;
    const manifest = JSON.parse(await readFile(path.join(outDir, "media-manifest.json"), "utf8"));
    expect(manifest).toMatchObject({ schema: 1, revision, files: [{ path: localPath, mimeType: "image/png", byteSize: body.length, sha256: checksum }] });
    expect(summary).toMatchObject({ manifestPath: "/media-manifest.json", mediaCount: 1 });
    expect(await readFile(path.join(outDir, "index.html"), "utf8")).toContain(localPath);
    expect(await readFile(path.join(outDir, "index.txt"), "utf8")).toContain(localPath);
    expect(await readFile(path.join(outDir, localPath.slice(1)))).toEqual(body);
    expect(await readFile(path.join(outDir, "media-manifest.json"), "utf8")).toContain(checksum);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("rejects missing or unsafe media instead of writing a complete manifest", async () => {
    const outDir = await temporaryDirectory();
    const sourceUrl = "https://media.example/bucket/bizon/media/wheel.svg";
    await writeFile(path.join(outDir, "index.html"), `<img src="${sourceUrl}">`);

    await expect(createMediaSnapshot({
      outDir,
      revision,
      publicMediaUrl: "https://media.example/bucket",
      fetchImpl: vi.fn().mockResolvedValue(new Response("<svg/>", {
        status: 200,
        headers: { "content-type": "image/svg+xml" },
      })),
    })).rejects.toThrow(/unsupported media type/i);

    await expect(readFile(path.join(outDir, "media-manifest.json"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("identifies the media object when the public URL returns 403", async () => {
    const outDir = await temporaryDirectory();
    const sourceUrl = "https://media.example/bucket/bizon/media/private-image.png";
    await writeFile(path.join(outDir, "index.html"), `<img src="${sourceUrl}">`);

    await expect(createMediaSnapshot({
      outDir,
      revision,
      publicMediaUrl: "https://media.example/bucket",
      fetchImpl: vi.fn().mockResolvedValue(new Response("Forbidden", { status: 403 })),
    })).rejects.toThrow(/HTTP 403.*\/bizon\/media\/private-image\.png/i);

    await expect(readFile(path.join(outDir, "media-manifest.json"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("removes an HTML-encoded quote before trailing markup punctuation", async () => {
    const outDir = await temporaryDirectory();
    const sourceUrl = "https://media.example/bucket/bizon/media/icon.png";
    const body = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      Buffer.from("snapshot fixture"),
    ]);
    await writeFile(path.join(outDir, "index.html"), `{"imageUrl":"url(${sourceUrl}&amp;quot;)"}`);
    const fetchImpl = vi.fn().mockResolvedValue(new Response(body, {
      status: 200,
      headers: { "content-type": "image/png" },
    }));

    await createMediaSnapshot({
      outDir,
      revision,
      publicMediaUrl: "https://media.example/bucket",
      fetchImpl,
    });

    const checksum = createHash("sha256").update(body).digest("hex");
    const html = await readFile(path.join(outDir, "index.html"), "utf8");
    expect(fetchImpl).toHaveBeenCalledWith(sourceUrl, expect.any(Object));
    expect(html).toContain(`"url(/snapshot-media/${checksum}.png)"`);
    expect(html).not.toContain("&quot");
  });

  it("reuses only the checksum-verified prior copy of the same source URL when S3 is unavailable", async () => {
    const root = await temporaryDirectory();
    const outDir = path.join(root, "new-output");
    const previousOutputDir = path.join(root, "previous-output");
    const sourceUrl = "https://media.example/bucket/bizon/media/wheel.png";
    const body = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      Buffer.from("last verified wheel image"),
    ]);
    const checksum = createHash("sha256").update(body).digest("hex");
    const localPath = `/snapshot-media/${checksum}.png`;
    await mkdir(path.join(outDir), { recursive: true });
    await mkdir(path.join(previousOutputDir, "snapshot-media"), { recursive: true });
    await writeFile(path.join(outDir, "index.html"), `<img src="${sourceUrl}" alt="Wheel">`);
    await writeFile(path.join(previousOutputDir, localPath.slice(1)), body);
    await writeFile(path.join(previousOutputDir, "media-manifest.json"), JSON.stringify({
      schema: 1,
      revision: `sha256:${"b".repeat(64)}`,
      files: [{
        sourceKey: "bizon/media/wheel.png",
        sourceUrl,
        path: localPath,
        mimeType: "image/png",
        byteSize: body.length,
        sha256: checksum,
      }],
    }));
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("S3 unavailable"));

    await createMediaSnapshot({
      outDir,
      previousOutputDir,
      revision,
      publicMediaUrl: "https://media.example/bucket",
      fetchImpl,
    });

    const manifest = JSON.parse(await readFile(path.join(outDir, "media-manifest.json"), "utf8"));
    expect(manifest.files).toMatchObject([{
      sourceUrl,
      path: localPath,
      sha256: checksum,
      reusedFromPreviousRelease: true,
    }]);
    expect(await readFile(path.join(outDir, localPath.slice(1)))).toEqual(body);
    expect(await readFile(path.join(outDir, "index.html"), "utf8")).toContain(localPath);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("does not reuse a previous file for a different source URL", async () => {
    const root = await temporaryDirectory();
    const outDir = path.join(root, "new-output");
    const previousOutputDir = path.join(root, "previous-output");
    const oldUrl = "https://media.example/bucket/bizon/media/old.png";
    const newUrl = "https://media.example/bucket/bizon/media/new.png";
    const body = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from("old image")]);
    const checksum = createHash("sha256").update(body).digest("hex");
    const localPath = `/snapshot-media/${checksum}.png`;
    await mkdir(outDir, { recursive: true });
    await mkdir(path.join(previousOutputDir, "snapshot-media"), { recursive: true });
    await writeFile(path.join(outDir, "index.html"), `<img src="${newUrl}">`);
    await writeFile(path.join(previousOutputDir, localPath.slice(1)), body);
    await writeFile(path.join(previousOutputDir, "media-manifest.json"), JSON.stringify({
      schema: 1,
      files: [{ sourceUrl: oldUrl, path: localPath, mimeType: "image/png", byteSize: body.length, sha256: checksum }],
    }));

    await expect(createMediaSnapshot({
      outDir,
      previousOutputDir,
      revision,
      publicMediaUrl: "https://media.example/bucket",
      fetchImpl: vi.fn().mockRejectedValue(new TypeError("S3 unavailable")),
    })).rejects.toThrow("S3 unavailable");
  });
});

describe("atomic static build output", () => {
  it("restores the active and previous snapshots when generation fails", async () => {
    const root = await temporaryDirectory();
    const outDir = path.join(root, "out");
    const previousDir = path.join(root, ".content-snapshot-previous");
    await mkdir(outDir);
    await mkdir(previousDir);
    await writeFile(path.join(outDir, "index.html"), "active-good");
    await writeFile(path.join(previousDir, "index.html"), "older-good");

    await expect(runAtomicStaticBuild({
      outDir,
      previousDir,
      runBuild: async () => {
        await mkdir(outDir);
        await writeFile(path.join(outDir, "index.html"), "partial-new-build");
      },
      runSnapshot: async () => { throw new Error("S3 unavailable"); },
    })).rejects.toThrow("S3 unavailable");

    expect(await readFile(path.join(outDir, "index.html"), "utf8")).toBe("active-good");
    expect(await readFile(path.join(previousDir, "index.html"), "utf8")).toBe("older-good");
  });

  it("promotes only a complete snapshot and retains the former active output as rollback", async () => {
    const root = await temporaryDirectory();
    const outDir = path.join(root, "out");
    const previousDir = path.join(root, ".content-snapshot-previous");
    await mkdir(outDir);
    await mkdir(previousDir);
    await writeFile(path.join(outDir, "index.html"), "active-good");
    await writeFile(path.join(previousDir, "index.html"), "older-good");

    await runAtomicStaticBuild({
      outDir,
      previousDir,
      runBuild: async () => {
        await mkdir(outDir);
        await writeFile(path.join(outDir, "index.html"), "new-good");
      },
      runSnapshot: async () => ({ revision, mediaCount: 1 }),
    });

    expect(await readFile(path.join(outDir, "index.html"), "utf8")).toBe("new-good");
    expect(await readFile(path.join(previousDir, "index.html"), "utf8")).toBe("active-good");
  });
});
