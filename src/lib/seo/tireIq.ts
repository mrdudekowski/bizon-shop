import { resolveTireIqArticleCover } from "@/lib/content/tireIqVisuals";
import type { CmsArticle, CmsTireIqCategory } from "@/lib/content/types";
import { absolutePublicUrl, createPageMetadata, textOrFallback } from "./metadata";

type ArticleHead = Pick<CmsArticle,
  "slug" | "title" | "excerpt" | "categorySlug" | "seoTitle" | "seoDescription" | "imageUrl" | "imageConfigured"
>;
type CategoryHead = Pick<CmsTireIqCategory, "slug" | "name" | "seoTitle" | "seoDescription">;

export function articleMetadata(article: ArticleHead, parent = article.categorySlug) {
  return createPageMetadata({
    title: textOrFallback(article.seoTitle, textOrFallback(article.title, article.slug)),
    description: textOrFallback(article.seoDescription, textOrFallback(article.excerpt, article.title)),
    image: absolutePublicUrl(resolveTireIqArticleCover(article)),
    path: parent ? `/tire-iq/${parent}/${article.slug}` : `/tire-iq/${article.slug}`,
  });
}

export function categoryMetadata(category: CategoryHead) {
  return createPageMetadata({
    title: textOrFallback(category.seoTitle, category.name),
    description: textOrFallback(category.seoDescription, category.name),
    path: `/tire-iq/${category.slug}`,
  });
}
