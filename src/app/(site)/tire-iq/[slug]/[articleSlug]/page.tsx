import { notFound } from "next/navigation";
import { TireIqArticleRuntime } from "@/components/content/TireIqArticleRuntime";
import { PublishedContentUnavailable } from "@/components/content/PublishedContentUnavailable";
import { getTireIqCategories, getTireIqArticlesByCategory, getTireIqArticleInCategory } from "@/lib/content";
import { loadPublished } from "@/lib/content/loadPublished";
import { EMPTY_TIRE_IQ_SLUG, tireIqStaticParams } from "@/lib/content/tireIqStaticParams";
import { resolveTireIqArticleCover } from "@/lib/content/tireIqVisuals";
import { createPageMetadata, textOrFallback } from "@/lib/seo/metadata";
import { createArticleStructuredData, createBreadcrumbStructuredData, jsonLdScriptContent, tireIqBreadcrumbs } from "@/lib/seo/structuredData";

type PageProps = { params: Promise<{ slug: string; articleSlug: string }> };

export async function generateStaticParams() {
  const categories = await loadPublished(getTireIqCategories);
  if (categories.kind !== "ok") return [];
  const paths = await Promise.all(categories.value.map(async (category) => {
    const articles = await loadPublished(() => getTireIqArticlesByCategory(category.slug));
    return articles.kind === "ok" ? articles.value.map((article) => ({ slug: category.slug, articleSlug: article.slug })) : [];
  }));
  return tireIqStaticParams(paths.flat(), { slug: EMPTY_TIRE_IQ_SLUG, articleSlug: EMPTY_TIRE_IQ_SLUG });
}

export async function generateMetadata({ params }: PageProps) {
  const { slug, articleSlug } = await params;
  if (slug === EMPTY_TIRE_IQ_SLUG) return {};
  const loaded = await loadPublished(() => getTireIqArticleInCategory(slug, articleSlug));
  const article = loaded.kind === "ok" ? loaded.value : null;
  if (!article) return {};
  return createPageMetadata({ title: textOrFallback(article.title, article.slug), description: textOrFallback(article.excerpt, article.title), path: `/tire-iq/${slug}/${article.slug}` });
}

export default async function TireIqNestedArticlePage({ params }: PageProps) {
  const { slug, articleSlug } = await params;
  if (slug === EMPTY_TIRE_IQ_SLUG) notFound();
  const loaded = await loadPublished(() => getTireIqArticleInCategory(slug, articleSlug));
  if (loaded.kind === "unavailable") return <PublishedContentUnavailable title="Материал Tire IQ временно недоступен" message="Не получилось загрузить статью. Попробуйте ещё раз через минуту." />;
  const article = loaded.value;
  if (!article) notFound();
  const path = `/tire-iq/${slug}/${article.slug}`;
  const breadcrumbs = tireIqBreadcrumbs(article);
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScriptContent(createArticleStructuredData({ title: article.title, excerpt: article.excerpt, path, publishedAt: article.publishedAt, image: resolveTireIqArticleCover(article) })) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScriptContent(createBreadcrumbStructuredData(breadcrumbs)) }} />
    <TireIqArticleRuntime article={article} />
  </>;
}
