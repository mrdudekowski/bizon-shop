import { normalizeImageUrl, toFiniteNumber } from "./mapTire";
import { articleBodyToHtml } from "./articleBody";

type ArticleRow = {
  title: string;
  slug: string;
  excerpt: string;
  content: unknown;
  published_at: Date | null;
  image_url: string | null;
  image_alt?: string | null;
  body_media?: Record<string, string> | null;
  image_focal_x?: number | null;
  image_focal_y?: number | null;
  image_focal_by_viewport?: Partial<Record<"desktop" | "tablet" | "mobile", { x: number; y: number }>> | null;
  featured_image_configured: boolean;
  show_in_menu: boolean;
  menu_order: number;
  taxonomy?: string[];
  category_slug?: string | null;
  category_name?: string | null;
  seo_seo_title?: string | null;
  seo_seo_description?: string | null;
};

export type CmsArticle = {
  slug: string;
  title: string;
  excerpt: string;
  publishedAt: string;
  content: string;
  imageUrl: string | null;
  imageAlt?: string;
  imageFocalX?: number;
  imageFocalY?: number;
  imageFocalByViewport?: Partial<Record<"desktop" | "tablet" | "mobile", { x: number; y: number }>>;
  imageConfigured: boolean;
  showInMenu: boolean;
  menuOrder: number;
  taxonomy: string[];
  categorySlug?: string;
  categoryName?: string;
  seoTitle?: string;
  seoDescription?: string;
};

export type CmsTireIqCategory = {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  articleCount: number;
  seoTitle?: string;
  seoDescription?: string;
};

export function publishedSeo(row: { seo_seo_title?: unknown; seo_seo_description?: unknown }) {
  const title = typeof row.seo_seo_title === "string" ? row.seo_seo_title.trim() : "";
  const description = typeof row.seo_seo_description === "string" ? row.seo_seo_description.trim() : "";
  return {
    ...(title ? { seoTitle: title } : {}),
    ...(description ? { seoDescription: description } : {}),
  };
}

export function mapArticle(row: ArticleRow): CmsArticle {
  return {
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    publishedAt: row.published_at?.toISOString() ?? "",
    content: articleBodyToHtml(row.content, row.body_media ?? {}),
    imageUrl: normalizeImageUrl(row.image_url),
    ...(row.image_alt != null ? { imageAlt: row.image_alt } : {}),
    ...(typeof row.image_focal_x === "number" ? { imageFocalX: row.image_focal_x } : {}),
    ...(typeof row.image_focal_y === "number" ? { imageFocalY: row.image_focal_y } : {}),
    ...(row.image_focal_by_viewport ? { imageFocalByViewport: row.image_focal_by_viewport } : {}),
    imageConfigured: row.featured_image_configured === true,
    showInMenu: row.show_in_menu,
    menuOrder: toFiniteNumber(row.menu_order) ?? 0,
    taxonomy: row.taxonomy ?? [],
    ...(row.category_slug ? { categorySlug: row.category_slug } : {}),
    ...(row.category_name ? { categoryName: row.category_name } : {}),
    ...publishedSeo(row),
  };
}
