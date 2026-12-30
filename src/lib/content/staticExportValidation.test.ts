import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readSeoRow } from "../../../scripts/seoExport.js";
import { validateStaticExport } from "../../../scripts/validateStaticExport.js";

const revision = `sha256:${"a".repeat(64)}`;
const directories: string[] = [];

async function makeExport() {
  const root = await mkdtemp(path.join(os.tmpdir(), "bizon-static-export-check-"));
  directories.push(root);
  const outDir = path.join(root, "out");
  await mkdir(path.join(outDir, "styles"), { recursive: true });
  await mkdir(path.join(outDir, "images"), { recursive: true });
  await mkdir(path.join(outDir, "fonts"), { recursive: true });
  await writeFile(path.join(outDir, "index.html"), [
    "<!doctype html><html><head><title>Home page</title>",
    '<meta name="description" content="Описание">',
    '<link rel="canonical" href="https://site.test/">',
    '<link rel="stylesheet" href="/styles/site.css">',
    '</head><body><h1>Home</h1><img src="/images/card.png"></body></html>',
  ].join(""));
  await writeFile(path.join(outDir, "styles", "site.css"), "@font-face { src: url('/fonts/site.woff2'); }");
  await writeFile(path.join(outDir, "images", "card.png"), "fixture image");
  await writeFile(path.join(outDir, "fonts", "site.woff2"), "fixture font");
  await writeFile(path.join(outDir, "robots.txt"), "User-Agent: *\nAllow: /\n\nSitemap: https://site.test/sitemap.xml\n");
  await writeFile(path.join(outDir, "sitemap.xml"), "<urlset><url><loc>https://site.test/</loc></url></urlset>");
  await writeFile(path.join(outDir, "media-manifest.json"), JSON.stringify({ schema: 1, revision, files: [] }));
  return outDir;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("static SEO head", () => {
  it("reads decoded values in any attribute order and ignores comments, scripts and body metadata", () => {
    const html = `<!doctype html><html><head>
      <!-- <link rel="canonical" href="https://other.test/"> -->
      <TITLE> Шины &amp; диски </TITLE>
      <LINK HREF='https://site.test/&#115;hop/' REL='Canonical'>
      <META CONTENT="Размер &quot;XL&quot;" NAME="Description">
      <meta content="index, follow" name="ROBOTS">
      <meta content="https://site.test/image?a=1&amp;b=2" property="OG:IMAGE">
      <script>document.title = "Changed"; const text = '<meta name="robots" content="none">'</script>
    </head><body><meta name="robots" content="noindex"></body></html>`;
    expect(readSeoRow(html, "https://site.test/shop/")).toEqual({
      path: "/shop/", title: "Шины & диски", description: 'Размер "XL"',
      canonical: "https://site.test/shop/", robots: "index, follow", ogImage: "https://site.test/image?a=1&b=2",
    });
  });

  it("uses explicit empty report fields when the head has no robots or image", async () => {
    const html = await readFile(path.join(await makeExport(), "index.html"), "utf8");
    expect(readSeoRow(html, "https://site.test/")).toMatchObject({ robots: "", ogImage: null });
  });
});

describe("static export validation", () => {
  it("checks route HTML, canonicals, robots, sitemap, CSS, and local assets", async () => {
    const outDir = await makeExport();
    await expect(validateStaticExport({ outDir, siteUrl: "https://site.test/", revision }))
      .resolves.toEqual({ routeCount: 1, mediaCount: 0 });
  });

  it("collects only sitemap pages and emits a row only after the page's local assets pass", async () => {
    const outDir = await makeExport();
    const html = await readFile(path.join(outDir, "index.html"), "utf8");
    const shop = path.join(outDir, "shop");
    await mkdir(shop);
    await writeFile(path.join(outDir, "unlisted.html"), html.replace("Home page", "Unlisted"));
    await writeFile(path.join(shop, "index.html"), html
      .replace("site.test/", "site.test/shop/")
      .replace("Home page", "Shop")
      .replace("card.png", "shop.png"));
    await writeFile(path.join(outDir, "sitemap.xml"),
      "<urlset><url><loc>https://site.test/</loc></url><url><loc>https://site.test/shop/</loc></url></urlset>");
    const rows: ReturnType<typeof readSeoRow>[] = [];
    const options = {
      outDir, siteUrl: "https://site.test/", revision,
      onSeoRow: (row: ReturnType<typeof readSeoRow>) => rows.push(row),
    };
    const home = {
      path: "/", title: "Home page", description: "Описание", canonical: "https://site.test/", robots: "", ogImage: null,
    };
    await expect(validateStaticExport(options)).rejects.toThrow("image for /shop/");
    expect(rows).toStrictEqual([home]);

    rows.length = 0;
    await writeFile(path.join(outDir, "images", "shop.png"), "fixture image");
    await expect(validateStaticExport(options)).resolves.toEqual({ routeCount: 2, mediaCount: 0 });
    expect(rows).toStrictEqual([home, { ...home, path: "/shop/", title: "Shop", canonical: "https://site.test/shop/" }]);
  });

  it("rejects an incorrect canonical before a release can be marked ready", async () => {
    const outDir = await makeExport();
    const file = path.join(outDir, "index.html");
    await writeFile(file, (await readFile(file, "utf8")).replace("https://site.test/", "https://wrong.test/"));
    await expect(validateStaticExport({ outDir, siteUrl: "https://site.test/", revision }))
      .rejects.toThrow("canonical does not match its sitemap route");
  });

  it.each([
    ['<meta name="robots" content="noindex,follow">', /noindex.*\//i],
    ['<meta content="NONE" name="googlebot">', /noindex.*\//i],
    ['<meta name="robots" content="index"><META CONTENT="follow, NO&#73;NDEX" NAME="RoBoTS">', /noindex.*\//i],
    ['<link href="https://site.test/" rel="canonical">', /canonical.*\//i],
    ['<meta http-equiv="refresh" content="0">', /refresh.*\//i],
  ] as const)("rejects non-indexable sitemap HTML with %s", async (extra, reason) => {
    const outDir = await makeExport();
    const file = path.join(outDir, "index.html");
    const html = await readFile(file, "utf8");
    await writeFile(file, html.replace("</head>", extra + "</head>"));
    await expect(validateStaticExport({ outDir, siteUrl: "https://site.test/", revision }))
      .rejects.toThrow(reason);
  });

  it.each([
    ["Описание", " &nbsp; ", /description.*\//i],
    ["Home page", "&#160;", /title.*\//i],
    ["https://site.test/", "/", /canonical.*\//i],
    ['<meta name="description" content="Описание">', "", /description.*\//i],
    ['<link rel="canonical" href="https://site.test/">', "", /canonical.*\//i],
  ] as const)("rejects missing or invalid head data after replacing %s", async (from, to, reason) => {
    const outDir = await makeExport();
    const file = path.join(outDir, "index.html");
    const html = await readFile(file, "utf8");
    await writeFile(file, html.replace(from, to));
    await expect(validateStaticExport({ outDir, siteUrl: "https://site.test/", revision }))
      .rejects.toThrow(reason);
  });

  it.each([
    ["User-Agent: *\nAllow: /\nDisallow: /\nSitemap: https://site.test/sitemap.xml", /robots.*\//i],
    ["User-Agent: *\nAllow: /\nDisallow: /*\nSitemap: https://site.test/sitemap.xml", /robots.*\//i],
    ["User-Agent: *\nAllow: /\nUser-Agent: Googlebot\nDisallow: /\nSitemap: https://site.test/sitemap.xml", /robots.*\//i],
    ["User-Agent: *\nAllow: /\nSitemap: https://site.test/sitemap.xml.fake", /sitemap/i],
    ["User-Agent: *\nAllow: /\n# Sitemap: https://site.test/sitemap.xml", /sitemap/i],
  ] as const)("checks active rules in robots.txt %s", async (robots, reason) => {
    const outDir = await makeExport();
    await writeFile(path.join(outDir, "robots.txt"), robots);
    await expect(validateStaticExport({ outDir, siteUrl: "https://site.test/", revision }))
      .rejects.toThrow(reason);
  });

  it("rejects a robots.txt block affecting a second sitemap route", async () => {
    const outDir = await makeExport();
    const html = await readFile(path.join(outDir, "index.html"), "utf8");
    await mkdir(path.join(outDir, "shop"));
    await writeFile(path.join(outDir, "shop", "index.html"), html.replace("site.test/", "site.test/shop/"));
    await writeFile(path.join(outDir, "sitemap.xml"),
      "<urlset><url><loc>https://site.test/</loc></url><url><loc>https://site.test/shop/</loc></url></urlset>");
    await writeFile(path.join(outDir, "robots.txt"),
      "User-Agent: *\nAllow: /\nDisallow: /shop/\nSitemap: https://site.test/sitemap.xml\n");
    await expect(validateStaticExport({ outDir, siteUrl: "https://site.test/", revision }))
      .rejects.toThrow(/robots.*\/shop\//i);
  });

  it.each([
    "https://site.test/shop", "https://user@site.test/", "https://site.test/?", "https://site.test/#",
  ])("rejects an unclean sitemap URL %s", async (url) => {
    const outDir = await makeExport();
    await writeFile(path.join(outDir, "sitemap.xml"), `<urlset><url><loc>${url}</loc></url></urlset>`);
    await expect(validateStaticExport({ outDir, siteUrl: "https://site.test/", revision }))
      .rejects.toThrow("Sitemap route is not a clean URL");
  });

  it("verifies the bytes of every snapshotted media file against its manifest hash", async () => {
    const outDir = await makeExport();
    const bytes = Buffer.from("verified media bytes");
    const checksum = createHash("sha256").update(bytes).digest("hex");
    await mkdir(path.join(outDir, "snapshot-media"), { recursive: true });
    await writeFile(path.join(outDir, "snapshot-media", `${checksum}.png`), bytes);
    await writeFile(path.join(outDir, "media-manifest.json"), JSON.stringify({
      schema: 1,
      revision,
      files: [{ path: `/snapshot-media/${checksum}.png`, byteSize: bytes.length, sha256: checksum }],
    }));

    await expect(validateStaticExport({ outDir, siteUrl: "https://site.test/", revision }))
      .resolves.toEqual({ routeCount: 1, mediaCount: 1 });
    await writeFile(path.join(outDir, "snapshot-media", `${checksum}.png`), "tampered");
    await expect(validateStaticExport({ outDir, siteUrl: "https://site.test/", revision }))
      .rejects.toThrow("does not match its size or SHA-256");
  });
});
