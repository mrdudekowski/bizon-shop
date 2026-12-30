import { describe, expect, it } from "vitest";
import { publishedContentFailureDetails, readPublishedContentSnapshot } from "./contentRevision";
import type { ReadDatabase } from "./publishedRead";

describe("published content failure diagnostics", () => {
  it("keeps only a safe error class and SQLSTATE code", () => {
    const error = Object.assign(new Error("query leaked secret value"), { code: "42703" });
    expect(publishedContentFailureDetails(error)).toEqual({ errorClass: "Error", databaseCode: "42703" });
    expect(JSON.stringify(publishedContentFailureDetails(error))).not.toContain("secret");
  });

  it("bounds unexpected error metadata", () => {
    const error = Object.assign(new Error("sensitive details"), { name: "oops\nforged-log", code: "ECONNREFUSED" });
    expect(publishedContentFailureDetails(error)).toEqual({ errorClass: "unknown" });
  });
});

describe("readPublishedContentSnapshot", () => {
  it("returns the revision and all published content from one repeatable-read snapshot", async () => {
    let snapshotReads = 0;
    const database: ReadDatabase = {
      query: async () => [],
      withReadSnapshot: async (run) => {
        snapshotReads += 1;
        return run(database);
      },
    };

    const result = await readPublishedContentSnapshot(database);

    expect(snapshotReads).toBe(1);
    expect(result).toMatchObject({
      schema: 1,
      revision: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
      content: {
        home: null,
        shopHome: null,
        articles: [],
        tireIqCategories: [],
        tires: { types: [], models: [] },
        wheels: { types: [], byType: [] },
        shop: { categories: [], products: [] },
      },
    });
    expect(Object.keys(result.content.stubs)).toEqual([
      "about",
      "contact",
      "warranty",
      "branding",
      "become-a-supplier",
      "delivery-geography",
      "privacy-policy",
      "shop-delivery-returns",
      "delivery",
      "payment",
      "shop-delivery",
      "shop-payment",
      "shop-warranty",
      "shop-become-a-supplier",
      "bizon-center",
    ]);
  });

  it("changes the revision when a published Tire IQ category without articles changes", async () => {
    let name = "News";
    const database: ReadDatabase = {
      query: async (sql) => sql.includes("FROM tire_iq_categories categories")
        ? [{ id: 1, name, slug: "news", sort_order: 2, article_count: 0 }]
        : [],
      withReadSnapshot: (run) => run(database),
    };
    const before = await readPublishedContentSnapshot(database);
    expect(before.content).toMatchObject({
      tireIqCategories: [{ id: "1", name, slug: "news", sortOrder: 2, articleCount: 0 }],
    });
    name = "Industry news";
    expect((await readPublishedContentSnapshot(database)).revision).not.toBe(before.revision);
  });

  it.each([
    ["articles", "seo_seo_title", "seoTitle"],
    ["articles", "seo_seo_description", "seoDescription"],
    ["tireIqCategories", "seo_seo_title", "seoTitle"],
    ["tireIqCategories", "seo_seo_description", "seoDescription"],
  ])("changes the revision when only %s.%s changes", async (collection, column, field) => {
    const article = {
      id: 1, slug: "care", title: "Уход", excerpt: "Кратко", content: "Текст",
      published_at: null, image_url: null, featured_image_configured: false,
      show_in_menu: true, menu_order: 1,
    };
    const category = { id: 2, name: "Шины", slug: "tires", sort_order: 1, article_count: 0 };
    let seo = "Первая редакция";
    const database: ReadDatabase = {
      query: async (sql) => {
        if (/FROM\s+tire_iq_articles\b/.test(sql)) {
          return [collection === "articles" ? { ...article, [column]: seo } : article];
        }
        if (sql.includes("FROM tire_iq_categories categories")) {
          return [collection === "tireIqCategories" ? { ...category, [column]: seo } : category];
        }
        return [];
      },
      withReadSnapshot: (run) => run(database),
    };

    const before = await readPublishedContentSnapshot(database);
    expect(before.content).toMatchObject({ [collection]: [{ [field]: seo }] });
    seo = "Новая редакция";
    const after = await readPublishedContentSnapshot(database);
    expect(after.content).toMatchObject({ [collection]: [{ [field]: seo }] });
    expect(after.revision).not.toBe(before.revision);
  });

  it("requires repeatable-read support", async () => {
    await expect(readPublishedContentSnapshot({ query: async () => [] }))
      .rejects.toThrow("A repeatable-read database snapshot is required");
  });
});
