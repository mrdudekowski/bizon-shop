import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { CatalogImage } from "@/components/catalog/CatalogImage";
import { PageHero, type PageHeroBreadcrumb } from "@/components/content/PageHero";
import { SiteArrow } from "@/components/SiteArrow/SiteArrow";
import { getTireIqTaxonomyLabel, TIRE_IQ_TAXONOMY } from "@/lib/content/tireIqTaxonomy";
import { EditorialListingFilterController } from "@/components/content/EditorialListingFilterController";

import styles from "./EditorialListing.module.css";

export type EditorialListingItem = {
  key: string;
  href: string;
  title: string;
  description?: string;
  meta?: string | null;
  imageUrl?: string | null;
  showImage?: boolean;
  imageAlt?: string;
  fallbackKey?: string;
  taxonomy?: string[];
};

type EditorialListingProps = {
  kicker?: string;
  title: string;
  description?: string;
  breadcrumbs: PageHeroBreadcrumb[];
  items: EditorialListingItem[];
  emptyMessage?: string;
  beforeContent?: ReactNode;
  activeTopic?: string;
  showTaxonomy?: boolean;
  neutralEmptyState?: boolean;
  density?: "standard" | "compact";
};

export function EditorialListing({
  kicker,
  title,
  description,
  breadcrumbs,
  items,
  emptyMessage = "Опубликованных материалов пока нет.",
  beforeContent,
  activeTopic,
  showTaxonomy = true,
  neutralEmptyState = false,
  density = "standard",
}: EditorialListingProps) {
  const taxonomy = Array.from(new Set([
    ...TIRE_IQ_TAXONOMY.map(({ value }) => value),
    ...items.flatMap((item) => item.taxonomy ?? []),
  ]));
  const selectedTopic = activeTopic ?? "";

  return (
    <div data-main-chrome-tone="light" data-editorial-listing>
      <Suspense fallback={null}><EditorialListingFilterController activeTopic={activeTopic} /></Suspense>
      <PageHero
        kicker={kicker}
        title={title}
        description={description}
        breadcrumbs={breadcrumbs}
        density={density}
      />
      <div className={styles.body}>
        {beforeContent}
        {showTaxonomy && taxonomy.length > 0 ? (
          <nav className={styles.taxonomy} aria-label="Темы Tire IQ">
            <span className={styles.taxonomyLabel}>Темы</span>
            <Link
              data-topic-filter=""
              className={!selectedTopic ? styles.taxonomyLinkActive : styles.taxonomyLink}
              href="/tire-iq#knowledge"
              aria-current={!selectedTopic ? "page" : undefined}
            >
              Все темы
            </Link>
            {taxonomy.map((topic) => (
              <Link
                key={topic}
                data-topic-filter={topic}
                className={topic === selectedTopic ? styles.taxonomyLinkActive : styles.taxonomyLink}
                href={`/tire-iq?topic=${encodeURIComponent(topic)}#knowledge`}
                aria-current={topic === selectedTopic ? "page" : undefined}
              >
                {getTireIqTaxonomyLabel(topic)}
              </Link>
            ))}
          </nav>
        ) : null}
        <section id="knowledge" aria-labelledby="knowledge-heading">
          <h2 id="knowledge-heading" className={styles.sectionTitle}>
            База знаний
          </h2>
        {items.length > 0 ? (
          <div className={styles.grid}>
            {items.map((item, index) => (
              <article
                key={item.key}
                className={[
                  index === 0 ? styles.featured : styles.card,
                  item.showImage === false ? styles.coverless : "",
                ].filter(Boolean).join(" ")}
                hidden={selectedTopic !== "" && !(item.taxonomy ?? []).includes(selectedTopic)}
                data-editorial-card
                data-taxonomy={JSON.stringify(item.taxonomy ?? [])}
              >
                {item.showImage === false ? null : (
                  <Link href={item.href} className={styles.media}>
                    <CatalogImage
                      src={item.imageUrl}
                      fallbackKey={item.fallbackKey ?? item.key}
                      alt={item.imageAlt ?? item.title}
                      fill
                      sizes={
                        index === 0
                          ? "(max-width: 767px) 100vw, 66vw"
                          : "(max-width: 767px) 100vw, 33vw"
                      }
                    />
                  </Link>
                )}
                <div className={styles.copy}>
                  {item.meta ? <p className={styles.meta}>{item.meta}</p> : null}
                  <h2>
                    <Link href={item.href}>{item.title}</Link>
                  </h2>
                  {item.description ? <p>{item.description}</p> : null}
                  <Link href={item.href} className={`btn-accent ${styles.readMore}`}>
                    Читать <SiteArrow direction="ne" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className={styles.empty}>
            {neutralEmptyState ? <p>{emptyMessage}</p> : <>
              <p className={styles.meta}>База знаний готовится</p>
              <h2>{emptyMessage}</h2>
              <p>Пока опубликованных материалов нет. Передайте задачу специалисту, чтобы получить следующий практический шаг.</p>
              <Link className="btn-accent" href="/contact">Передать задачу специалисту</Link>
            </>}
          </div>
        )}
        {items.length > 0 ? (
          <p
            hidden={items.some((item) => selectedTopic === "" || (item.taxonomy ?? []).includes(selectedTopic))}
            data-editorial-no-results
          >
            По выбранной теме материалов пока нет.
          </p>
        ) : null}
        </section>
      </div>
    </div>
  );
}
