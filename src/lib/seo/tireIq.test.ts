import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { generateMetadata as flatMetadata } from "@/app/(site)/tire-iq/[slug]/page";
import { generateMetadata as nestedMetadata } from "@/app/(site)/tire-iq/[slug]/[articleSlug]/page";
import { getTireIQArticleBySlug, getTireIQArticles, getTireIqArticleInCategory, getTireIqArticlesByCategory, getTireIqCategories } from "@/lib/content";
import { EMPTY_TIRE_IQ_SLUG } from "@/lib/content/tireIqStaticParams";
import { articleMetadata, categoryMetadata } from "./tireIq";

vi.mock("@/components/content/TireIqArticleRuntime", () => ({ TireIqArticleRuntime: () => null }));
vi.mock("@/components/content/TireIqCategoryPage", () => ({ TireIqCategoryPage: () => null }));

const category = { id: "1", slug: "care", name: "Уход", sortOrder: 0, articleCount: 1 };
const article = {
  slug: "check", categorySlug: category.slug, title: "Проверка шин", excerpt: "Анонс",
  content: "<p>Статья</p>", publishedAt: "2026-01-01", showInMenu: false, menuOrder: 0,
};

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.test/");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("uses the nested canonical and keeps the excerpt when only the article title is overridden", () => {
  const story = { ...article, seoTitle: "  ТО  ", seoDescription: "  " };
  const metadata = articleMetadata(story);
  expect(metadata).toEqual(articleMetadata(story, category.slug));
  expect(metadata).toMatchObject({
    title: "ТО | Bizon Tires", description: "Анонс",
    alternates: { canonical: "https://site.test/tire-iq/care/check/" },
  });
});

it("keeps the old address for an uncategorized article unless the route supplies a category", () => {
  const story = { ...article, categorySlug: undefined, seoTitle: " ", seoDescription: "  Текст  " };
  expect(articleMetadata(story)).toMatchObject({
    title: "Проверка шин | Bizon Tires", description: "Текст",
    alternates: { canonical: "https://site.test/tire-iq/check/" },
  });
  expect(articleMetadata(story, category.slug).alternates?.canonical).toBe("https://site.test/tire-iq/care/check/");
});

it("keeps the original title and excerpt fallbacks for older articles", () => {
  expect(articleMetadata({ ...article, excerpt: " " }).description).toBe(article.title);
  expect(articleMetadata({ ...article, title: " " }).title).toBe("check | Bizon Tires");
});

it.each([
  [{ imageUrl: "/media/cover+new.webp", imageConfigured: true }, "/media/cover%2Bnew.webp"],
  [{ imageUrl: null, imageConfigured: false }, "/images/tire-iq/production/VIS-21-contact-optimal-web.webp"],
  [{ imageUrl: null, imageConfigured: true }, "/brand/logo%2Btext.png"],
] as const)("uses the displayed cover or the site image for both cards with %j", (cover, path) => {
  const meta = articleMetadata({ ...article, slug: "cold-inflation-pressure-check", ...cover });
  const url = `https://site.test${path}`;
  expect(meta).toMatchObject({ openGraph: { images: [{ url }] }, twitter: { images: [url] } });
});

it("falls back to the category name independently for each search field", () => {
  expect(categoryMetadata({ ...category, seoTitle: " ", seoDescription: "  Обслуживание  " }))
    .toMatchObject({ title: "Уход | Bizon Tires", description: "Обслуживание" });
  expect(categoryMetadata({ ...category, seoTitle: "  Сервис  " }))
    .toMatchObject({ title: "Сервис | Bizon Tires", description: "Уход" });
});

describe("published Tire IQ routes", () => {
  beforeEach(() => {
    vi.stubEnv("CONTENT_API_URL", "https://content.test");
    vi.stubEnv("CONTENT_SNAPSHOT_FILE", "");
    vi.stubGlobal("fetch", vi.fn());
  });

  it.each([
    ["categories", getTireIqCategories, [{ ...category, seoDescription: 42 }]],
    ["articles", getTireIQArticles, [{ ...article, seoTitle: null }]],
    ["category articles", () => getTireIqArticlesByCategory("care"), [{ ...article, seoDescription: [] }]],
    ["legacy article", () => getTireIQArticleBySlug("check"), { ...article, seoTitle: false }],
    ["nested article", () => getTireIqArticleInCategory("care", "check"), { ...article, seoDescription: 42 }],
  ] as const)("rejects non-string SEO on the %s endpoint", async (_, read, payload) => {
    vi.mocked(fetch).mockResolvedValue(Response.json(payload));
    await expect(read()).rejects.toMatchObject({ kind: "invalid_payload" });
  });

  it("uses the published search text in page and social metadata on both article routes", async () => {
    const story = { ...article, seoTitle: "ТО", seoDescription: "Обслуживание шин" };
    vi.mocked(fetch).mockImplementation(async (url) => {
      switch (new URL(String(url)).pathname) {
        case "/v1/tire-iq/categories": return Response.json([{ ...category, seoTitle: "Сервис", seoDescription: "Услуги" }]);
        case "/v1/articles/check":
        case "/v1/tire-iq/categories/care/articles/check": return Response.json(story);
        default: return new Response(null, { status: 404 });
      }
    });

    expect(await flatMetadata({ params: Promise.resolve({ slug: "care" }) })).toMatchObject({
      title: "Сервис | Bizon Tires", description: "Услуги",
      alternates: { canonical: "https://site.test/tire-iq/care/" },
    });
    const legacy = await flatMetadata({ params: Promise.resolve({ slug: "check" }) });
    const nested = await nestedMetadata({ params: Promise.resolve({ slug: "care", articleSlug: "check" }) });
    const text = { title: "ТО | Bizon Tires", description: "Обслуживание шин" };
    const canonical = "https://site.test/tire-iq/care/check/";
    expect(legacy).toEqual(nested);
    expect(nested).toMatchObject({ ...text, alternates: { canonical }, openGraph: { ...text, url: canonical }, twitter: text });
  });

  it("leaves reserved and missing routes without page metadata", async () => {
    const slug = EMPTY_TIRE_IQ_SLUG;
    expect(await flatMetadata({ params: Promise.resolve({ slug }) })).toEqual({});
    expect(await nestedMetadata({ params: Promise.resolve({ slug, articleSlug: slug }) })).toEqual({});
    expect(fetch).not.toHaveBeenCalled();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json([]))
      .mockImplementation(async () => new Response(null, { status: 404 }));
    expect(await flatMetadata({ params: Promise.resolve({ slug: "missing" }) })).toEqual({});
    expect(await nestedMetadata({ params: Promise.resolve({ slug: "care", articleSlug: "missing" }) })).toEqual({});
  });
});
