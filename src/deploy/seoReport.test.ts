import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchAdminCall } from "../adminDispatch";
import { readSeoBuildReport } from "./seoReport";
import { isSiteAffectingPublicationMethod } from "./timewebApps";

const origin = "https://site.test";
const marker = {
  schema: 1, revision: `sha256:${"a".repeat(64)}`, builtAt: "2026-12-29T10:00:00.000Z",
};
const row = {
  path: "/tires/", title: "Шины", description: "Каталог", canonical: `${origin}/tires/`,
  robots: "", ogImage: null,
};
const report = {
  ...marker, confirmedByApi: true, rows: [
    row,
    { ...row, path: "/", canonical: `${origin}/`, robots: "index, follow", ogImage: `${origin}/logo%2Btext.png` },
  ],
};
const fetchMock = vi.fn<typeof fetch>();
const unavailable = { status: "unavailable" };
const method = "getSeoBuildReport";

beforeEach(() => {
  vi.stubEnv("PUBLIC_SITE_URL", origin);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("admin SEO build report", () => {
  it.each(["editor", "viewer", "sales_manager"] as const)("refuses %s before any fetch", async role => {
    const account = { id: "1", login: role, role, capabilities: ["edit_site_pages" as const] };
    expect(await dispatchAdminCall({ method, args: [] }, account, "denied")).toEqual({
      status: 403, body: { ok: false, code: "forbidden" },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads only the configured files regardless of client arguments and never triggers a deploy", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ ...marker, mediaSnapshot: {} }))
      .mockResolvedValueOnce(Response.json(report));
    const account = { id: "1", login: "admin", role: "admin" as const, capabilities: [] };
    expect(await dispatchAdminCall({ method, args: ["https://other.test/"] }, account, "read")).toEqual({
      status: 200, body: { ok: true, result: { status: "matches", report } },
    });
    expect(isSiteAffectingPublicationMethod(method)).toBe(false);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      `${origin}/content-revision.json`, `${origin}/seo-report.json`,
    ]);
    for (const [, options] of fetchMock.mock.calls) {
      expect(options).toMatchObject({ redirect: "error", cache: "no-store", signal: expect.any(AbortSignal) });
    }
  });

  it("retains the archived snapshot flag and accepts UTC timestamps without milliseconds", async () => {
    const stamp = { ...marker, builtAt: "2026-12-29T10:00:00Z" };
    const archived = { ...report, ...stamp, confirmedByApi: false };
    fetchMock.mockResolvedValueOnce(Response.json(stamp)).mockResolvedValueOnce(Response.json(archived));
    expect(await readSeoBuildReport()).toEqual({ status: "matches", report: archived });
  });

  it("accepts an HTTPS CDN image as metadata without contacting its origin or trusting it for page links", async () => {
    const product = { ...row, ogImage: "https://other.test/image.png" };
    const withCdn = { ...report, rows: [product, report.rows[1]] };
    fetchMock.mockResolvedValueOnce(Response.json(marker)).mockResolvedValueOnce(Response.json(withCdn));
    expect(await readSeoBuildReport()).toEqual({ status: "matches", report: withCdn });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      `${origin}/content-revision.json`, `${origin}/seo-report.json`,
    ]);

    fetchMock.mockResolvedValueOnce(Response.json(marker)).mockResolvedValueOnce(Response.json({
      ...withCdn, rows: [{ ...product, canonical: "https://other.test/tires/" }],
    }));
    expect(await readSeoBuildReport()).toEqual(unavailable);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it.each([{ builtAt: "2026-12-29T11:00:00.000Z" }, { revision: `sha256:${"b".repeat(64)}` }])(
    "hides the rows if either release field changed (%j)", async changes => {
      fetchMock.mockResolvedValueOnce(Response.json(marker)).mockResolvedValueOnce(Response.json({ ...report, ...changes }));
      expect(await readSeoBuildReport()).toEqual({ status: "mismatch" });
    },
  );

  it.each([undefined, "", "http://site.test", "not a URL", "https://id@site.test", `${origin}/dir`,
    `${origin}/?a=1`, `${origin}/#hash`])("never fetches an unconfigured or invalid site (%s)", async value => {
    vi.stubEnv("PUBLIC_SITE_URL", value);
    expect(await readSeoBuildReport()).toEqual(unavailable);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { schema: 2 }, { revision: "" }, { revision: "old" }, { builtAt: "" }, { builtAt: "2026-02-30T10:00:00Z" },
  ])("rejects an invalid release marker (%j)", async changes => {
    fetchMock.mockResolvedValueOnce(Response.json({ ...marker, ...changes })).mockResolvedValueOnce(Response.json(report));
    expect(await readSeoBuildReport()).toEqual(unavailable);
  });

  it.each([
    { schema: 2 }, { revision: "" }, { builtAt: " " }, { confirmedByApi: "true" }, { rows: [] }, { rows: [null] },
    { rows: {} }, { secret: "not in schema" }, { rows: [row, row] },
  ])("rejects malformed report fields (%j)", async changes => {
    fetchMock.mockResolvedValueOnce(Response.json(marker)).mockResolvedValueOnce(Response.json({ ...report, ...changes }));
    expect(await readSeoBuildReport()).toEqual(unavailable);
  });

  it.each([
    { title: "" }, { description: 3 }, { robots: null }, { ogImage: undefined }, { draft: "private" },
    { path: "//other.test/", canonical: `${origin}//other.test/` }, { path: "/shop/" },
    { path: "/tires/?sku=3", canonical: "https://site.test/tires/?sku=3" },
    { canonical: "https://other.test/tires/" }, { canonical: "https://user@site.test/tires/" },
    { canonical: "https://site.test/tires/?sku=3" }, { ogImage: "http://other.test/image.png" },
    { ogImage: "//other.test/image.png" }, { ogImage: "https://other.test/folder/../image.png" },
    { ogImage: "https://user:pass@other.test/image.png" }, { ogImage: "https://bad url/image.png" },
    { ogImage: "javascript:alert(1)" }, { ogImage: "https://user@site.test/image.png" },
  ])("refuses a malformed or unsafe row (%j)", async changes => {
    fetchMock.mockResolvedValueOnce(Response.json(marker))
      .mockResolvedValueOnce(Response.json({ ...report, rows: [{ ...row, ...changes }] }));
    expect(await readSeoBuildReport()).toEqual(unavailable);
  });

  it("rejects oversized CDN image URLs", async () => {
    const ogImage = "https://other.test/" + "a".repeat(8192);
    fetchMock.mockResolvedValueOnce(Response.json(marker))
      .mockResolvedValueOnce(Response.json({ ...report, rows: [{ ...row, ogImage }] }));
    expect(await readSeoBuildReport()).toEqual(unavailable);
  });

  it.each([
    ["missing report", () => new Response(null, { status: 404 })],
    ["old site HTML fallback", () => new Response("<html/>", { headers: { "content-type": "text/html" } })],
    ["valid JSON under an HTML MIME type", () => new Response(JSON.stringify(report), { headers: { "content-type": "text/html" } })],
    ["invalid JSON", () => new Response("<html/>", { headers: { "content-type": "application/json" } })],
    ["excessive declared size", () => Response.json(report, { headers: { "content-length": "1000000000" } })],
    ["oversized body without a length header", () => new Response(
      JSON.stringify(report) + " ".repeat(5 * 1024 * 1024), { headers: { "content-type": "application/json" } })],
  ] as const)("reports %s as unavailable without retries", async (_, response) => {
    fetchMock.mockResolvedValueOnce(Response.json(marker)).mockResolvedValueOnce(response());
    expect(await readSeoBuildReport()).toEqual(unavailable);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("bounds streamed marker bytes before reading the report", async () => {
    const body = JSON.stringify(marker) + " ".repeat(64 * 1024);
    fetchMock.mockResolvedValueOnce(new Response(body, { headers: { "content-type": "application/json" } }));
    expect(await readSeoBuildReport()).toEqual(unavailable);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("handles a timeout without another request", async () => {
    fetchMock.mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"));
    expect(await readSeoBuildReport()).toEqual(unavailable);
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
