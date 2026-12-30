import { describe, expect, it } from "vitest";
import { isPublishedContentSnapshot, resolvePublishedSnapshotResponse } from "./publishedSnapshot";
import { publishedSnapshotProblem } from "./snapshotContract.js";

const snapshot = {
  schema: 1 as const,
  revision: `sha256:${"a".repeat(64)}`,
  content: {
    home: { hero: { title: "Home" } },
    shopHome: { hero: { title: "Shop" } },
    stubs: { about: { hero: { title: "About" } } },
    articles: [{ slug: "story", title: "Story", excerpt: "Excerpt", content: "<p>Story</p>" }],
    tires: {
      types: [{ slug: "tbr", name: "TBR" }],
      models: [[{
        model: { id: "t1", slug: "road", tireTypeSlug: "tbr" },
        variants: [{ id: "tv1" }],
      }]],
    },
    wheels: {
      types: [{ slug: "steel", name: "Steel" }],
      byType: [{
        models: [{ id: "w1", slug: "forged" }],
        variants: [{ id: "wv1", modelId: "w1" }],
      }],
    },
    shop: {
      categories: [{ slug: "oils", name: "Oils", carousel: [] }],
      products: [
        { slug: "a", name: "Oil A", categorySlug: "oils", gallery: [], variants: [] },
        { slug: "b", name: "Wheel B", categorySlug: "wheels", gallery: [], variants: [] },
      ],
    },
  },
};

describe("published snapshot route resolution", () => {
  it("accepts only a revisioned snapshot envelope", () => {
    expect(isPublishedContentSnapshot(snapshot)).toBe(true);
    expect(isPublishedContentSnapshot({ ...snapshot, revision: "latest" })).toBe(false);
  });

  it.each([
    ["/v1/pages/home", { hero: { title: "Home" } }],
    ["/v1/pages/about", { hero: { title: "About" } }],
    ["/v1/articles/story", { slug: "story", title: "Story", excerpt: "Excerpt", content: "<p>Story</p>" }],
    ["/v1/tires/types/tbr/models", [{ id: "t1", slug: "road", tireTypeSlug: "tbr" }]],
    ["/v1/tires/models/tbr/road", { id: "t1", slug: "road", tireTypeSlug: "tbr" }],
    ["/v1/tires/models/t1/variants", [{ id: "tv1" }]],
    ["/v1/wheels/types/steel/models", [{ id: "w1", slug: "forged" }]],
    ["/v1/wheels/models/w1/variants", [{ id: "wv1", modelId: "w1" }]],
    ["/v1/shop/products?category=oils", [{ slug: "a", name: "Oil A", categorySlug: "oils", gallery: [], variants: [] }]],
  ])("resolves %s from the same published snapshot", (path, body) => {
    expect(resolvePublishedSnapshotResponse(snapshot, path)).toEqual({ status: 200, body });
  });

  it("only lists articles in the requested published category and keeps legacy articles accessible", () => {
    const category = { id: "1", name: "News", slug: "news", articleCount: 1, sortOrder: 0, seoDescription: "Updates" };
    const story = { ...snapshot.content.articles[0], categorySlug: "news", seoTitle: "Story title" };
    const data = { ...snapshot, content: {
      ...snapshot.content,
      tireIqCategories: [category],
      articles: [story, { ...story, slug: "other", categorySlug: "hidden" }, ...snapshot.content.articles],
    } };
    const root = "/v1/tire-iq/categories";
    expect(isPublishedContentSnapshot(data)).toBe(true);
    expect(resolvePublishedSnapshotResponse(data, root)).toEqual({ status: 200, body: [category] });
    expect(resolvePublishedSnapshotResponse(data, root + "/news").body).toEqual([story]);
    expect(resolvePublishedSnapshotResponse(data, root + "/news/articles/story").body).toEqual(story);
    expect(resolvePublishedSnapshotResponse(data, "/v1/articles/story").body).toEqual(story);
    expect(resolvePublishedSnapshotResponse(data, root + "/hidden").body).toEqual([]);
    expect(resolvePublishedSnapshotResponse(data, root + "/hidden/articles/other").status).toBe(404);
    expect(resolvePublishedSnapshotResponse(data, root + "/news/articles/other").status).toBe(404);
    expect(resolvePublishedSnapshotResponse(snapshot, "/v1/articles/story").status).toBe(200);
    expect(resolvePublishedSnapshotResponse(snapshot, root)).toEqual({ status: 200, body: [] });
    expect(isPublishedContentSnapshot({ ...snapshot, content: { ...snapshot.content, tireIqCategories: [{}] } })).toBe(false);
  });

  it.each([
    ["articles", "seoTitle", null],
    ["articles", "seoDescription", 42],
    ["tireIqCategories", "seoTitle", []],
    ["tireIqCategories", "seoDescription", false],
  ] as const)("pinpoints an invalid %s SEO field %s", (group, field, value) => {
    const record = group === "articles" ? snapshot.content.articles[0]
      : { id: "1", name: "News", slug: "news", articleCount: 1, sortOrder: 0 };
    const content = { ...snapshot.content, [group]: [record, { ...record, [field]: value }] };
    expect(publishedSnapshotProblem({ ...snapshot, content })).toBe(`content.${group}[1].${field}`);
  });

  it("preserves 404 behavior for unpublished or missing records", () => {
    expect(resolvePublishedSnapshotResponse(snapshot, "/v1/articles/draft").status).toBe(404);
    expect(resolvePublishedSnapshotResponse(snapshot, "/v1/pages/unknown").status).toBe(404);
  });
});
