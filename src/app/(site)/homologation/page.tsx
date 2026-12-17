import { PageHero } from "@/components/content/PageHero";
import { ROUTES } from "@/constants/navigation";
import { getPageRegistryEntry } from "@/lib/content/pages/registry";
import { createPageMetadata } from "@/lib/seo/metadata";
import { getPublishedStubOverlay } from "@/lib/content/getPageContent";
import styles from "./Homologation.module.css";

const PAGE_KEY = "branding" as const;
const APPROVED_TAGLINE = "Адаптация под конкретные требования заказчика";
const LEGACY_BRANDING_COPY = /брендирован/i;

export function generateMetadata() {
  const entry = getPageRegistryEntry(PAGE_KEY);
  return createPageMetadata({
    title: entry.title,
    description: APPROVED_TAGLINE,
    path: ROUTES.homologation,
  });
}

export default async function HomologationPage() {
  const entry = getPageRegistryEntry(PAGE_KEY);
  const page = await getPublishedStubOverlay(PAGE_KEY);
  const cmsTitle = page?.hero.title?.trim();
  const title = cmsTitle && !LEGACY_BRANDING_COPY.test(cmsTitle) ? cmsTitle : entry.title;
  const cmsLead = page?.hero.lead?.trim();
  const description = cmsLead && !LEGACY_BRANDING_COPY.test(cmsLead) ? cmsLead : APPROVED_TAGLINE;
  const cmsBadge = page?.notice?.body?.trim();
  const badge = cmsBadge && !LEGACY_BRANDING_COPY.test(cmsBadge) ? cmsBadge : "coming soon";
  const media = page?.hero.imageUrl
    ? { src: page.hero.imageUrl, alt: page.hero.imageAlt ?? "" }
    : undefined;

  return (
    <main data-main-chrome-tone="light" data-homologation-page>
      <PageHero
        title={title}
        description={description}
        media={media}
        mediaLayout="banner-overlay"
        actions={<span className={styles.comingSoon} role="status">{badge}</span>}
        breadcrumbs={[
          { href: ROUTES.home, label: "Главная" },
          { href: ROUTES.homologation, label: title },
        ]}
      />
    </main>
  );
}
