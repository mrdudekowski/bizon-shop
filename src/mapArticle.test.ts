import { describe, expect, it } from "vitest";
import { mapArticle } from "./mapArticle";

describe("mapArticle", () => {
  it("converts Lexical content and maps article fields", () => {
    expect(
      mapArticle({
        title: "Как выбрать шины",
        slug: "how-to-choose-tires",
        excerpt: "Кратко",
        content: {
          root: {
            children: [{ children: [{ text: "Полный текст" }] }],
          },
        },
        published_at: new Date("2026-09-25T06:52:00.000Z"),
        image_url: "/media/article.jpg",
        featured_image_configured: true,
        show_in_menu: true,
        menu_order: 3,
      }),
    ).toEqual({
      title: "Как выбрать шины",
      slug: "how-to-choose-tires",
      excerpt: "Кратко",
      publishedAt: "2026-09-25T06:52:00.000Z",
      content: "<p>Полный текст</p>",
      imageUrl: "/media/article.jpg",
      imageConfigured: true,
      showInMenu: true,
      menuOrder: 3,
      taxonomy: [],
    });
  });

  it("trims published SEO fields and omits blank values without changing the article title", () => {
    const article = mapArticle({
      title: "Уход за шинами",
      slug: "care",
      excerpt: "Кратко",
      content: "Текст",
      published_at: null,
      image_url: null,
      featured_image_configured: false,
      show_in_menu: true,
      menu_order: 1,
      seo_seo_title: " Как ухаживать за шинами ",
      seo_seo_description: "  ",
    });

    expect(article).toMatchObject({ title: "Уход за шинами", seoTitle: "Как ухаживать за шинами" });
    expect(article).not.toHaveProperty("seoDescription");
  });

  it("uses an empty publication date and drops data image urls", () => {
    expect(
      mapArticle({
        title: "Без даты",
        slug: "without-date",
        excerpt: "",
        content: "Текст",
        published_at: null,
        image_url: "data:image/png;base64,AAAA",
      featured_image_configured: false,
        show_in_menu: false,
        menu_order: 0,
      }),
    ).toMatchObject({
      publishedAt: "",
      content: "<p>Текст</p>",
      imageUrl: null,
      imageConfigured: false,
    });
  });

  it("normalizes a numeric database string for menu order", () => {
    const article = mapArticle({
      title: "Статья",
      slug: "article",
      excerpt: "",
      content: "Текст",
      published_at: null,
      image_url: null,
        featured_image_configured: false,
      show_in_menu: true,
      menu_order: "4" as unknown as number,
    });

    expect(article.menuOrder).toBe(4);
  });
});
