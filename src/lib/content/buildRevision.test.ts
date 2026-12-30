import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  fetchPreviousMediaFile,
  fetchPreviousMediaManifest,
  fetchPreviousContentSnapshot,
  fetchPublishedSnapshot,
  fetchRevision,
  resolvePublishedBuildSnapshot,
  runAtomicStaticBuild,
  runStableRevisionBuild,
  runValidatedExport,
} from "../../../scripts/buildWithContentRevision.js";

const before = { schema: 1, revision: `sha256:${"a".repeat(64)}` };
const after = { schema: 1, revision: `sha256:${"b".repeat(64)}` };
const snapshotContent = {
  home: null,
  shopHome: null,
  stubs: {},
  articles: [],
  tires: { types: [], models: [] },
  wheels: { types: [], byType: [] },
  shop: { categories: [], products: [] },
};

describe("SEO report and static release", () => {
  async function releaseFixture(confirmedByApi = true) {
    const root = await mkdtemp(path.join(os.tmpdir(), "bizon-release-"));
    onTestFinished(() => rm(root, { recursive: true, force: true }));
    const outDir = path.join(root, "out");
    const siteUrl = "https://site.test";
    const snapshot = { ...before, content: snapshotContent };
    const runBuild = async () => {
      await mkdir(outDir, { recursive: true });
      await writeFile(path.join(outDir, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml`);
      await writeFile(path.join(outDir, "sitemap.xml"), `<urlset><url><loc>${siteUrl}/</loc></url></urlset>`);
      await writeFile(path.join(outDir, "media-manifest.json"), JSON.stringify({ ...before, files: [] }));
      await writeFile(path.join(outDir, "index.html"), `<html><head><title>Главная</title>
        <meta name="description" content="Шины"><link rel="canonical" href="${siteUrl}/">
        </head><body><h1>Каталог</h1></body></html>`);
    };
    return {
      outDir, siteUrl, runBuild,
      resolved: { snapshot, confirmedByApi },
      fetchRevision: vi.fn().mockResolvedValue(before),
      runSnapshot: async () => ({ mediaCount: 0 }),
    };
  }

  it.each([true, false])("binds the HTML report to the marker with confirmedByApi=%s", async (confirmedByApi) => {
    const options = await releaseFixture(confirmedByApi);
    await runValidatedExport(options);
    const readJson = async (file: string) => JSON.parse(await readFile(path.join(options.outDir, file), "utf8"));
    const marker = await readJson("content-revision.json");
    expect(options.fetchRevision).toHaveBeenCalledTimes(confirmedByApi ? 1 : 0);
    expect(marker).toMatchObject({ ...before, mediaSnapshot: { mediaCount: 0 }, contentSnapshotPath: "/content-snapshot.json" });
    expect(new Date(marker.builtAt).toISOString()).toBe(marker.builtAt);
    expect(await readJson("content-snapshot.json")).toEqual(options.resolved.snapshot);
    expect(await readJson("seo-report.json")).toStrictEqual({
      schema: 1, revision: marker.revision, builtAt: marker.builtAt, confirmedByApi,
      rows: [{
        path: "/", title: "Главная", description: "Шины", canonical: "https://site.test/", robots: "", ogImage: null,
      }],
    });
    expect(await readdir(options.outDir)).not.toContain("seo-report.json.tmp");
  });

  it("discards parsed rows on revision drift before writing either file", async () => {
    const options = await releaseFixture();
    options.fetchRevision.mockResolvedValueOnce(after);
    await expect(runValidatedExport(options)).rejects.toThrow("Published content changed during the static build");
    const files = await readdir(options.outDir);
    expect(files).not.toContain("seo-report.json");
    expect(files).not.toContain("content-revision.json");
    await runValidatedExport(options);
    const report = JSON.parse(await readFile(path.join(options.outDir, "seo-report.json"), "utf8"));
    expect(report.rows).toHaveLength(1);
  });

  it("restores both earlier outputs if the report cannot be written before the marker", async () => {
    const options = await releaseFixture();
    const { outDir } = options;
    const previousDir = path.join(path.dirname(outDir), "previous");
    await mkdir(outDir);
    await mkdir(previousDir);
    await writeFile(path.join(outDir, "seo-report.json"), "active report");
    await writeFile(path.join(outDir, "content-revision.json"), "active marker");
    await writeFile(path.join(previousDir, "index.html"), "previous page");
    await expect(runAtomicStaticBuild({
      outDir, previousDir,
      runBuild: async () => {
        await mkdir(path.join(outDir, "seo-report.json.tmp"), { recursive: true });
        try {
          await runValidatedExport(options);
        } finally {
          expect(await readdir(outDir)).not.toContain("content-revision.json");
        }
      },
      runSnapshot: async () => undefined,
    })).rejects.toThrow("seo-report.json.tmp");
    expect(await readFile(path.join(outDir, "seo-report.json"), "utf8")).toBe("active report");
    expect(await readFile(path.join(outDir, "content-revision.json"), "utf8")).toBe("active marker");
    expect(await readFile(path.join(previousDir, "index.html"), "utf8")).toBe("previous page");
  });
});

describe("static build revision guard", () => {
  it("retries a transient 503 and returns the valid revision", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => before });
    const wait = vi.fn().mockResolvedValue(undefined);

    await expect(fetchRevision({ baseUrl: "https://backend.example", fetchImpl, wait })).resolves.toEqual(before);

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledWith(500);
  });

  it("stops after three transient failures without using a fallback revision", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    const wait = vi.fn().mockResolvedValue(undefined);

    await expect(fetchRevision({ baseUrl: "https://backend.example", fetchImpl, wait }))
      .rejects.toThrow("Content revision API returned HTTP 503");

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(wait.mock.calls.map(([milliseconds]) => milliseconds)).toEqual([500, 1000]);
  });

  it("does not retry non-transient HTTP failures", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 401 });
    const wait = vi.fn();

    await expect(fetchRevision({ baseUrl: "https://backend.example", fetchImpl, wait }))
      .rejects.toThrow("Content revision API returned HTTP 401");

    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(wait).not.toHaveBeenCalled();
  });

  it("marks the export only when the revision stays stable throughout the build", async () => {
    const fetchRevision = vi.fn().mockResolvedValueOnce(before).mockResolvedValueOnce(before);
    const runBuild = vi.fn().mockResolvedValue(undefined);
    const writeMarker = vi.fn().mockResolvedValue(undefined);

    await runStableRevisionBuild({ fetchRevision, runBuild, runSnapshot: undefined, writeMarker });

    expect(fetchRevision).toHaveBeenCalledTimes(2);
    expect(runBuild).toHaveBeenCalledOnce();
    expect(writeMarker).toHaveBeenCalledWith(before);
  });

  it("uses one snapshot as the initial revision and checks for changes after the build", async () => {
    const publishedSnapshot = { ...before, content: { ...snapshotContent, articles: [{ slug: "one" }] } };
    const fetchRevision = vi.fn().mockResolvedValueOnce(before);
    const fetchSnapshot = vi.fn().mockResolvedValue(publishedSnapshot);
    const runBuild = vi.fn().mockResolvedValue(undefined);
    const writeMarker = vi.fn().mockResolvedValue(undefined);

    await runStableRevisionBuild({ fetchRevision, fetchSnapshot, runBuild, writeMarker });

    expect(fetchSnapshot).toHaveBeenCalledOnce();
    expect(fetchRevision).toHaveBeenCalledOnce();
    expect(runBuild).toHaveBeenCalledWith(publishedSnapshot);
    expect(writeMarker).toHaveBeenCalledWith(before, undefined, publishedSnapshot);
  });

  it("refuses to mark a snapshot when content changes after it was captured", async () => {
    const fetchRevision = vi.fn().mockResolvedValue(after);
    const runBuild = vi.fn();
    await expect(runStableRevisionBuild({
      fetchRevision,
      fetchSnapshot: vi.fn().mockResolvedValue({ ...before, content: snapshotContent }),
      runBuild,
      writeMarker: vi.fn(),
    })).rejects.toThrow("Published content changed during the static build");
    expect(runBuild).toHaveBeenCalledOnce();
  });

  function emptyProxyResponse() {
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () => "",
    };
  }

  it("retries an empty proxy body because the API process did not answer", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(emptyProxyResponse());
    const wait = vi.fn().mockResolvedValue(undefined);

    await expect(fetchPublishedSnapshot({ baseUrl: "https://backend.example", fetchImpl, wait }))
      .rejects.toThrow("API process did not answer");

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(wait.mock.calls.map(([milliseconds]) => milliseconds)).toEqual([500, 1000]);
  });

  it("reuses the previous public snapshot only after the API process stays silent", async () => {
    const archived = { ...before, content: snapshotContent };
    const fetchSnapshot = vi.fn().mockRejectedValue(Object.assign(
      new Error("Published content snapshot API /v1/content/snapshot returned an empty HTTP 200 body. The API process did not answer."),
      { retryable: true },
    ));
    const fetchArchivedSnapshot = vi.fn().mockResolvedValue(archived);

    await expect(resolvePublishedBuildSnapshot({ fetchSnapshot, fetchArchivedSnapshot }))
      .resolves.toEqual({ snapshot: archived, confirmedByApi: false });

    const invalid = new Error("Published content snapshot API returned invalid data at content");
    const fetchArchivedAfterInvalid = vi.fn();
    await expect(resolvePublishedBuildSnapshot({
      fetchSnapshot: vi.fn().mockRejectedValue(invalid),
      fetchArchivedSnapshot: fetchArchivedAfterInvalid,
    })).rejects.toBe(invalid);
    expect(fetchArchivedAfterInvalid).not.toHaveBeenCalled();
  });

  it("does not ask the live API to confirm a snapshot reused from the previous release", async () => {
    const archived = { ...before, content: snapshotContent };
    const fetchRevision = vi.fn();
    const writeMarker = vi.fn().mockResolvedValue(undefined);

    await runStableRevisionBuild({
      fetchRevision,
      fetchSnapshot: vi.fn().mockResolvedValue(archived),
      skipLiveRevisionCheck: true,
      runBuild: vi.fn().mockResolvedValue(undefined),
      writeMarker,
    });

    expect(fetchRevision).not.toHaveBeenCalled();
    expect(writeMarker).toHaveBeenCalledWith(before, undefined, archived);
  });

  it("downloads a complete revisioned snapshot from the one-shot endpoint", async () => {
    const publishedSnapshot = { ...before, content: snapshotContent };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => publishedSnapshot });
    await expect(fetchPublishedSnapshot({ baseUrl: "https://backend.example/", fetchImpl })).resolves.toEqual(publishedSnapshot);
    expect(fetchImpl).toHaveBeenCalledWith(new URL("https://backend.example/v1/content/snapshot"), expect.objectContaining({
      cache: "no-store",
      redirect: "error",
    }));
  });

  it("reads a valid previous public release manifest and ignores an unsafe public-site URL", async () => {
    const manifest = { schema: 1, revision: before.revision, files: [] };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => manifest });
    await expect(fetchPreviousMediaManifest({ publicSiteUrl: "https://site.example/", fetchImpl }))
      .resolves.toEqual({ siteUrl: new URL("https://site.example/"), manifest });
    expect(fetchImpl).toHaveBeenCalledWith(new URL("https://site.example/media-manifest.json"), expect.any(Object));

    await expect(fetchPreviousMediaManifest({ publicSiteUrl: "http://site.example/", fetchImpl })).resolves.toBeNull();
    await expect(fetchPreviousMediaManifest({ publicSiteUrl: "https://site.example/prefix", fetchImpl })).resolves.toBeNull();
  });

  it("reads only a complete archived content snapshot from the previous public release", async () => {
    const archivedSnapshot = { ...before, content: snapshotContent };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => archivedSnapshot });
    await expect(fetchPreviousContentSnapshot({ publicSiteUrl: "https://site.example/", fetchImpl }))
      .resolves.toEqual(archivedSnapshot);
    expect(fetchImpl).toHaveBeenCalledWith(new URL("https://site.example/content-snapshot.json"), expect.any(Object));

    await expect(fetchPreviousContentSnapshot({
      publicSiteUrl: "https://site.example/",
      fetchImpl: vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ...archivedSnapshot, content: {} }) }),
    })).resolves.toBeNull();
  });

  it("downloads only safe same-origin media paths from the prior public release", async () => {
    const bytes = Buffer.from("previous media bytes");
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
    const siteUrl = new URL("https://site.example/");
    await expect(fetchPreviousMediaFile(`/snapshot-media/${"c".repeat(64)}.png`, siteUrl, fetchImpl)).resolves.toEqual(bytes);
    await expect(fetchPreviousMediaFile("/private/file", siteUrl, fetchImpl)).rejects.toThrow("Previous media path is invalid");
  });

  it("refuses to mark the export when published content changes during the build", async () => {
    const fetchRevision = vi.fn().mockResolvedValueOnce(before).mockResolvedValueOnce(after);
    const writeMarker = vi.fn().mockResolvedValue(undefined);

    await expect(runStableRevisionBuild({
      fetchRevision,
      runBuild: vi.fn().mockResolvedValue(undefined),
      runSnapshot: undefined,
      writeMarker,
    })).rejects.toThrow("Published content changed during the static build");

    expect(writeMarker).not.toHaveBeenCalled();
  });

  it("does not write a marker after the build fails", async () => {
    const writeMarker = vi.fn().mockResolvedValue(undefined);

    await expect(runStableRevisionBuild({
      fetchRevision: vi.fn().mockResolvedValue(before),
      runBuild: vi.fn().mockRejectedValue(new Error("build failed")),
      runSnapshot: undefined,
      writeMarker,
    })).rejects.toThrow("build failed");

    expect(writeMarker).not.toHaveBeenCalled();
  });
});
