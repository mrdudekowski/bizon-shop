import { PublishedContentUnavailable } from "@/components/content/PublishedContentUnavailable";
import { getPageContent, getShopCategories, getWheelModelsByTypeSlug } from "@/lib/content";
import { loadPublished } from "@/lib/content/loadPublished";
import { createPageMetadata, textOrFallback } from "@/lib/seo/metadata";
import { ShopHomeClient } from "./ShopHomeClient";

export async function generateMetadata() {
  const loaded = await loadPublished(() => getPageContent("shop-home"));
  const page = loaded.kind === "ok" ? loaded.value : null;
  return createPageMetadata({
    title: textOrFallback(page?.seoTitle, "Кованые диски BIZON Shop"),
    description: textOrFallback(page?.seoDescription, "Кованые диски BIZON под заказ, аксессуары и outdoor-товары."),
    path: "/shop",
  });
}

export default async function ShopPage() {
  const loaded = await loadPublished(() => Promise.all([
    getPageContent("shop-home"),
    getWheelModelsByTypeSlug("forged"),
    getShopCategories(),
  ]));
  if (loaded.kind === "unavailable") return <PublishedContentUnavailable />;

  const [initialPage, initialModels, initialCategories] = loaded.value;
  return (
    <ShopHomeClient
      initialPage={initialPage}
      initialModels={initialModels}
      initialCategories={initialCategories}
    />
  );
}
