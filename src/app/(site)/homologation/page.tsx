import { PageHero } from "@/components/content/PageHero";
import { ROUTES } from "@/constants/navigation";
import { getPageRegistryEntry } from "@/lib/content/pages/registry";
import { createPageMetadata } from "@/lib/seo/metadata";
import { getPublishedStubOverlay } from "@/lib/content/getPageContent";
import styles from "./Homologation.module.css";

const PAGE_KEY = "branding" as const;
const APPROVED_TAGLINE = "Адаптация под конкретные требования заказчика";
const LEGACY_BRANDING_COPY = /брендирован/i;

function homologationCopy(text: string | undefined, fallback: string): string {
  const value = text?.trim();
  return value && !LEGACY_BRANDING_COPY.test(value) ? value : fallback;
}

export async function generateMetadata() {
  const entry = getPageRegistryEntry(PAGE_KEY);
  const page = await getPublishedStubOverlay(PAGE_KEY);
  return createPageMetadata({
    title: homologationCopy(page?.seoTitle, entry.title),
    description: homologationCopy(page?.seoDescription, APPROVED_TAGLINE),
    path: ROUTES.homologation,
  });
}

export default async function HomologationPage() {
  const entry = getPageRegistryEntry(PAGE_KEY);
  const page = await getPublishedStubOverlay(PAGE_KEY);
  const title = homologationCopy(page?.hero.title, entry.title);
  const description = homologationCopy(page?.hero.lead, APPROVED_TAGLINE);
  const badge = homologationCopy(page?.notice?.body, "coming soon");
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
