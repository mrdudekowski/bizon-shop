import { ServicePage } from "@/components/content/ServicePage";
import { ROUTES } from "@/constants/navigation";
import { getPublishedStubOverlay } from "@/lib/content/getPageContent";
import { getPageRegistryEntry } from "@/lib/content/pages/registry";
import { createPageMetadata, textOrFallback } from "@/lib/seo/metadata";

const PAGE_KEY = "bizon-center" as const;

export async function generateMetadata() {
  const entry = getPageRegistryEntry(PAGE_KEY);
  const page = await getPublishedStubOverlay(PAGE_KEY);
  return createPageMetadata({
    title: textOrFallback(page?.seoTitle, entry.title),
    description: textOrFallback(page?.seoDescription, entry.description ?? entry.title),
    path: ROUTES.bizonCenter,
  });
}

export default async function BizonCenterPage() {
  const page = await getPublishedStubOverlay(PAGE_KEY);
  const entry = getPageRegistryEntry(PAGE_KEY);

  return (
    <ServicePage
      runtimePageKey={PAGE_KEY}
      kicker={page?.hero.eyebrow ?? "BIZON"}
      title={page?.hero.title ?? entry.title}
      description={page?.hero.lead ?? ""}
      breadcrumbs={[
        { href: ROUTES.home, label: "Главная" },
        { href: ROUTES.bizonCenter, label: "BIZON Center" },
      ]}
      cta={{ href: `${ROUTES.contact}?subject=bizon-center`, label: "Связаться с BIZON" }}
      features={[]}
      editorial={page ?? undefined}
    />
  );
}
