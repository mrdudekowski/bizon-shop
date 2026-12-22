import type { CmsArticle, CmsTireIqCategory } from "@/lib/content/types";
import { EditorialListing } from "@/components/content/EditorialListing";
import { resolveTireIqArticleCover } from "@/lib/content/tireIqVisuals";

function formatDate(value: string): string | null {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date) : null;
}

export function TireIqCategoryPage({ category, articles }: { category: CmsTireIqCategory; articles: CmsArticle[] }) {
  return <EditorialListing
    density="compact"
    title={category.name}
    breadcrumbs={[
      { href: "/", label: "Главная" },
      { href: "/tire-iq", label: "Tire IQ" },
      { href: `/tire-iq/${category.slug}`, label: category.name },
    ]}
    showTaxonomy={false}
    neutralEmptyState
    items={articles.map((article) => {
      const cover = resolveTireIqArticleCover(article);
      return {
        key: article.slug,
        href: `/tire-iq/${category.slug}/${article.slug}`,
        title: article.title,
        description: article.excerpt,
        meta: formatDate(article.publishedAt),
        imageUrl: cover,
        showImage: cover !== null,
        imageAlt: article.imageAlt ?? "",
        fallbackKey: article.slug,
      };
    })}
    emptyMessage="В этой категории пока нет опубликованных статей."
  />;
}
