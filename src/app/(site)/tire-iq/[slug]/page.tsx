import { notFound } from "next/navigation";

import { TireIqArticleRuntime } from "@/components/content/TireIqArticleRuntime";
import { PublishedContentUnavailable } from "@/components/content/PublishedContentUnavailable";
import { getAllTireIQSlugs, getTireIQArticleBySlug, getTireIqCategories, getTireIqArticlesByCategory } from "@/lib/content";
import { loadPublished } from "@/lib/content/loadPublished";
import { EMPTY_TIRE_IQ_SLUG, tireIqStaticParams } from "@/lib/content/tireIqStaticParams";
import { resolveTireIqArticleCover } from "@/lib/content/tireIqVisuals";
import { createPageMetadata, textOrFallback } from "@/lib/seo/metadata";
import {
  createArticleStructuredData,
  createBreadcrumbStructuredData,
  jsonLdScriptContent,
  tireIqBreadcrumbs,
} from "@/lib/seo/structuredData";
import { TireIqCategoryPage } from "@/components/content/TireIqCategoryPage";
import type { CmsTireIqCategory } from "@/lib/content/types";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  const [articles, categories] = await Promise.all([loadPublished(getAllTireIQSlugs), loadPublished(getTireIqCategories)]);
  const slugs = [...(articles.kind === "ok" ? articles.value : []), ...(categories.kind === "ok" ? categories.value.map((category) => category.slug) : [])];
  return tireIqStaticParams([...new Set(slugs)].map((slug) => ({ slug })), { slug: EMPTY_TIRE_IQ_SLUG });
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  if (slug === EMPTY_TIRE_IQ_SLUG) return {};
  const categorySet = await loadPublished(getTireIqCategories);
  const category = categorySet.kind === "ok" ? categorySet.value.find((item) => item.slug === slug) : undefined;
  if (category) return createPageMetadata({ title: category.name, description: category.name, path: `/tire-iq/${category.slug}` });
  const loaded = await loadPublished(() => getTireIQArticleBySlug(slug));
  if (loaded.kind === "unavailable") return {};
  const article = loaded.value;
  if (!article) return {};
  return createPageMetadata({
    title: textOrFallback(article.title, article.slug),
    description: textOrFallback(article.excerpt, article.title),
    path: article.categorySlug ? `/tire-iq/${article.categorySlug}/${article.slug}` : `/tire-iq/${article.slug}`,
  });
}

export default async function TireIQArticlePage({ params }: PageProps) {
  const { slug } = await params;
  if (slug === EMPTY_TIRE_IQ_SLUG) notFound();
  const categorySet = await loadPublished(getTireIqCategories);
  const category: CmsTireIqCategory | undefined = categorySet.kind === "ok" ? categorySet.value.find((item) => item.slug === slug) : undefined;
  if (category) {
    const listed = await loadPublished(() => getTireIqArticlesByCategory(slug));
    if (listed.kind === "unavailable") return <PublishedContentUnavailable title="Категория Tire IQ временно недоступна" message="Не получилось загрузить статьи. Попробуйте ещё раз через минуту." />;
    return <TireIqCategoryPage category={category} articles={listed.value} />;
  }
  const loaded = await loadPublished(() => getTireIQArticleBySlug(slug));
  if (loaded.kind === "unavailable") {
    return (
      <PublishedContentUnavailable
        title="Материал Tire IQ временно недоступен"
        message="Не получилось загрузить статью. Попробуйте ещё раз через минуту."
      />
    );
  }
  const article = loaded.value;
  if (!article) notFound();

  const canonicalPath = article.categorySlug ? `/tire-iq/${article.categorySlug}/${article.slug}` : `/tire-iq/${article.slug}`;
  const breadcrumbs = tireIqBreadcrumbs(article);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScriptContent(createArticleStructuredData({
            title: article.title,
            excerpt: article.excerpt,
            path: canonicalPath,
            publishedAt: article.publishedAt,
            image: resolveTireIqArticleCover(article),
          })),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScriptContent(createBreadcrumbStructuredData(breadcrumbs)) }}
      />
      <TireIqArticleRuntime article={article} />
    </>
  );
}
