import { getPublishedStubOverlay } from "@/lib/content/getPageContent";
import { getPageRegistryEntry } from "@/lib/content/pages/registry";
import { createPageMetadata } from "@/lib/seo/metadata";
import { ROUTES } from "@/constants/navigation";
import { RecoveryCarousel } from "./RecoveryCarousel";

import styles from "./RecoveryPage.module.css";

const PAGE_KEY = "delivery" as const;
const RECOVERY_TITLE = "Восстановление и утилизация шин";
const RECOVERY_DESCRIPTION = "Направление восстановления и утилизации шин BIZON. Скоро.";
const RECOVERY_LEAD = "BIZON работает над развитием направления восстановления и утилизации шин. В настоящее время услуга находится на этапе разработки и пока недоступна. Информация о запуске появится на нашем сайте.";
const RECOVERY_NOTICE = "Скоро / Coming soon";
const LEGACY_DELIVERY_COPY = /доставк/iu;

function recoveryCopy(value: string | null | undefined, fallback: string): string {
  const clean = value?.trim();
  return clean && !LEGACY_DELIVERY_COPY.test(clean) ? clean : fallback;
}

export async function generateMetadata() {
  const page = await getPublishedStubOverlay(PAGE_KEY);
  const entry = getPageRegistryEntry(PAGE_KEY);
  return createPageMetadata({
    title: recoveryCopy(page?.seoTitle, entry.title),
    description: recoveryCopy(page?.seoDescription, entry.description ?? RECOVERY_DESCRIPTION),
    path: ROUTES.recovery,
  });
}

export default async function RecoveryPage() {
  // Keep the existing CMS key to preserve the page record; legacy delivery copy is ignored until edited.
  const page = await getPublishedStubOverlay(PAGE_KEY);
  const title = recoveryCopy(page?.hero.title, RECOVERY_TITLE);
  const lead = recoveryCopy(page?.hero.lead, RECOVERY_LEAD);
  const notice = recoveryCopy(page?.notice?.body, RECOVERY_NOTICE);
  const slides = (page?.recoveryCarousel ?? []).flatMap((slide) =>
    slide.imageUrl?.trim()
      ? [{ id: slide.id, title: slide.title, imageUrl: slide.imageUrl, imageAlt: slide.imageAlt ?? slide.title }]
      : [],
  );

  return (
    <main className={styles.page} data-main-chrome-tone="light" data-recovery-page>
      <div className={styles.inner}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.lead}>{lead}</p>
        <p className={styles.status} role="status">{notice}</p>
        <RecoveryCarousel slides={slides} />
      </div>
    </main>
  );
}
