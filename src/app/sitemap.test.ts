import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { responseForBuildApiPath } from "../../scripts/ciBuildApiFixture.js";
import { getPublishedStubOverlay } from "@/lib/content/getPageContent";
import { fetchPublishedJson } from "@/lib/content/publishedClient";
import robots from "./robots";
import sitemap from "./sitemap";

const site = "https://example.test";
// Independent of navigation constants so a missing, extra or duplicate URL fails the comparison.
const staticPaths = [
  "/", "/models/", "/shop/", "/contact/", "/warranty/", "/about/", "/bizon-center/",
  "/become-a-supplier/", "/recovery/", "/payment/", "/homologation/", "/privacy-policy/",
  "/personal-data-consent/", "/shop/categories/", "/shop/delivery/", "/shop/payment/",
  "/shop/warranty/", "/shop/become-a-supplier/",
];

describe("public sitemap", () => {
  beforeEach(() => {
    vi.stubEnv("CONTENT_API_URL", "http://127.0.0.1:4000");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", site);
    vi.stubEnv("CONTENT_SNAPSHOT_FILE", "");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("allows crawling the public site and advertises its own sitemap", () => {
    expect(robots()).toEqual({
      rules: { userAgent: "*", allow: "/" },
      sitemap: site + "/sitemap.xml",
    });
  });

  it("includes every public route exactly once from the published snapshot and agreed page fallbacks", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "bizon-sitemap-"));
    try {
      const snapshot = structuredClone(responseForBuildApiPath("/v1/content/snapshot").body);
      snapshot.content.articles.push({
        ...snapshot.content.articles[0], slug: "standalone", categorySlug: null, categoryName: null,
      });
      const file = path.join(root, "published.json");
      await writeFile(file, JSON.stringify(snapshot));
      vi.stubEnv("CONTENT_SNAPSHOT_FILE", file);

      await expect(fetchPublishedJson("/v1/pages/branding")).resolves.toBeNull();
      await expect(getPublishedStubOverlay("branding")).resolves.toMatchObject({ hero: { title: "Омологация" } });
      const urls = (await sitemap()).map((entry) => entry.url);
      const expected = [
        ...staticPaths,
        "/models/tbr/", "/models/tbr/regional/", "/models/tbr/regional/ci-fixture-tire/",
        "/shop/accessories/", "/shop/product/ci-fixture-product/", "/shop/wheels/forged/",
        "/shop/wheels/forged/ci-fixture-wheel/", "/shop/wheels/forged/ci-fixture-wheel-2/",
        "/tire-iq/", "/tire-iq/ci-fixture-category/", "/tire-iq/ci-fixture-category/ci-fixture-article/",
        "/tire-iq/standalone/",
      ];
      expect(urls.sort()).toEqual(expected.map((route) => site + route).sort());
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("returns static page URLs when the content API is unavailable", async () => {
    const entries = await sitemap();
    expect(entries.map((entry) => entry.url).sort()).toEqual(staticPaths.map((route) => site + route).sort());
    expect(entries.map((entry) => entry.url)).toContain("https://example.test/");
    expect(entries.map((entry) => entry.url)).toContain("https://example.test/recovery/");
    expect(entries.some((entry) => entry.url === "https://example.test/delivery/")).toBe(false);
    expect(entries.map((entry) => entry.url)).toContain("https://example.test/homologation/");
    expect(entries.map((entry) => entry.url)).toContain("https://example.test/bizon-center/");
    expect(entries.some((entry) => entry.url === "https://example.test/branding/")).toBe(false);
    expect(entries.some((entry) => entry.url.includes("/shop/product/"))).toBe(false);
    expect(entries.some((entry) => entry.url.includes("/cart/"))).toBe(false);
    expect(entries.every((entry) => entry.lastModified === undefined)).toBe(true);
  });
});
