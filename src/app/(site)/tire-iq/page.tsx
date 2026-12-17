import { TireIqCategoryDirectory } from "@/components/content/TireIqCategoryDirectory";
import { PublishedContentUnavailable } from "@/components/content/PublishedContentUnavailable";
import { TireIqPrimaryActions } from "@/components/content/TireIqPrimaryActions";
import { getTireIqCategories } from "@/lib/content";
import { loadPublished } from "@/lib/content/loadPublished";
import { createPageMetadata } from "@/lib/seo/metadata";

export const metadata = createPageMetadata({
  title: "Tire IQ",
  description: "Экспертные материалы о подборе и эксплуатации большегрузной резины.",
  path: "/tire-iq",
});

export default async function TireIQPage() {
  const loaded = await loadPublished(() => getTireIqCategories());
  if (loaded.kind === "unavailable") {
    return (
      <PublishedContentUnavailable
        title="Материалы Tire IQ временно недоступны"
        message="Не получилось загрузить статьи. Попробуйте ещё раз через минуту."
      />
    );
  }
  const categories = loaded.value;
  return <>
    <TireIqPrimaryActions hasKnowledge={categories.length > 0} />
    <TireIqCategoryDirectory categories={categories} />
  </>;
}
