import { notFound } from "next/navigation";
import { ServicePage } from "@/components/content/ServicePage";
import { ROUTES } from "@/constants/navigation";
import { getPublishedStubOverlay } from "@/lib/content/getPageContent";
import { getPageRegistryEntry } from "@/lib/content/pages/registry";
import { createPageMetadata, textOrFallback } from "@/lib/seo/metadata";

export async function generateMetadata() {
  const page = await getPublishedStubOverlay("privacy-policy");
  const entry = getPageRegistryEntry("privacy-policy");
  return createPageMetadata({
    title: textOrFallback(page?.seoTitle, entry.title),
    description: textOrFallback(page?.seoDescription, entry.description || entry.title),
    path: "/privacy-policy",
  });
}

export default async function PrivacyPolicyPage() {
  const page = await getPublishedStubOverlay("privacy-policy");
  if (!page) notFound();
  return (
    <ServicePage
      runtimePageKey="privacy-policy"
      kicker={page?.hero.eyebrow ?? ""}
      title={page?.hero.title ?? ""}
      description={page?.hero.lead ?? ""}
      documents={page?.documents}
      breadcrumbs={[
        { href: ROUTES.home, label: "Главная" },
        { href: ROUTES.privacyPolicy, label: "Политика конфиденциальности" },
      ]}
      featuresHeading={page?.featuresHeading ?? ""}
      features={page?.features ?? []}
      editorial={page}
      notice={undefined}
    />
  );
}
