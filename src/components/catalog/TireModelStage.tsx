"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { AdvantageIcons } from "@/components/catalog/AdvantageIcons";
import { SiteArrow } from "@/components/SiteArrow/SiteArrow";
import { BrandModelName } from "@/components/BrandModelName/BrandModelName";
import { LexicalContent } from "@/components/content/LexicalContent";
import { ResponsiveDisclosure } from "@/components/content/ResponsiveDisclosure";
import { CatalogProductGallery } from "@/components/catalog/CatalogProductGallery";
import { ModelAdvantagesCarousel } from "@/components/catalog/ModelAdvantagesCarousel";
import { PageHeader } from "@/components/catalog/PageHeader";
import { TireVariantsTable } from "@/components/catalog/TireVariantsTable";
import { TireApplicationIcons } from "@/components/catalog/TireApplicationIcons";
import { getModelApplicationCategories } from "@/lib/catalog/tireCategories";
import { buildTireInquiryHref } from "@/lib/requests/contactIntent";
import type { TireCatalogModel } from "@/lib/catalog/tireReadModel";
import type { CmsTireModel, CmsTireVariant } from "@/lib/content/types";
import { fetchBrowserPublishedJson, fetchBrowserPublishedList } from "@/lib/content/browserPublishedClient";
import { AXLE_OPTIONS } from "@/lib/selection/options";

import styles from "./TireCatalog.module.css";

type Breadcrumb = { href: string; label: string };

type TireModelStageProps = {
  model: TireCatalogModel;
  variants: CmsTireVariant[];
  modelPath: string;
  breadcrumbs: Breadcrumb[];
  refreshOnMount?: boolean;
};

export function TireModelStage({
  model: initialModel,
  variants: initialVariants,
  modelPath,
  breadcrumbs,
  refreshOnMount = true,
}: TireModelStageProps) {
  const [model, setModel] = useState(initialModel);
  const [variants, setVariants] = useState(initialVariants);

  useEffect(() => {
    if (!refreshOnMount) return;
    const controller = new AbortController();
    void fetchBrowserPublishedJson<CmsTireModel>(
      `/v1/tires/models/${encodeURIComponent(initialModel.tireTypeSlug)}/${encodeURIComponent(initialModel.slug)}`,
      controller.signal,
    ).then((publishedModel) => {
      if (!controller.signal.aborted) {
        setModel({ ...publishedModel, href: initialModel.href, sizes: initialModel.sizes });
        return fetchBrowserPublishedList<CmsTireVariant>(
          `/v1/tires/models/${encodeURIComponent(publishedModel.id)}/variants`,
          controller.signal,
        ).then((publishedVariants) => {
          if (!controller.signal.aborted) setVariants(publishedVariants);
        });
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        console.warn("Could not refresh published tire model; showing the generated page.", error);
      }
    });
    return () => controller.abort();
  }, [refreshOnMount, initialModel.id, initialModel.slug, initialModel.tireTypeSlug, initialModel.href, initialModel.sizes]);

  const applications = getModelApplicationCategories(model);
  const axleLabels = model.selectionAxles
    .map((value) => AXLE_OPTIONS.find((option) => option.value === value)?.label)
    .filter(Boolean);
  const contactHref = buildTireInquiryHref({
    id: model.id,
    slug: model.slug,
    typeSlug: model.tireTypeSlug,
    name: model.name,
    modelPath,
  });
  const gallery: string[] = [];
  const galleryFocals: (NonNullable<typeof model.galleryFocals>[number])[] = [];
  const addGalleryImage = (url: string | null | undefined, focal: NonNullable<typeof model.galleryFocals>[number]) => {
    if (!url || gallery.includes(url)) return;
    gallery.push(url);
    galleryFocals.push(focal);
  };
  addGalleryImage(model.imageUrl, model.imageUrl ? {
    focalX: model.imageFocalX,
    focalY: model.imageFocalY,
    focalByViewport: model.imageFocalByViewport,
  } : null);
  model.gallery.forEach((url, index) => addGalleryImage(url, model.galleryFocals?.[index] ?? null));
  const evidenceDocuments = model.documents.filter(
    (document) => Boolean(document.url?.trim() && document.title?.trim()),
  );
  const title = <BrandModelName name={model.name} />;

  return (
    <div className={styles.modelPage} data-main-chrome-tone="light">
      <div className={`${styles.pageInner} ${styles.pageInnerBeforeAdvantages}`}>
        <PageHeader
          title={title}
          description={model.descriptionShort}
          breadcrumbs={breadcrumbs}
        />

        <section className={styles.productStage} aria-label={model.name}>
          <CatalogProductGallery
            images={gallery}
            imageFocals={galleryFocals}
            fallbackKey={model.slug}
            alt={`${model.name} — грузовая шина`}
            applications={applications}
          />

          <div className={styles.productPanel}>
            <p className={styles.eyebrow}>{model.brand || "BIZON TBR"}</p>
            <ResponsiveDisclosure summary="Подробнее о модели" className={styles.productNarrative}>
              <LexicalContent data={model.descriptionLong || model.descriptionShort} />
            </ResponsiveDisclosure>
            <p className={styles.productDirections}>
              Подтвердите применение, ось и типоразмер перед заказом — эти параметры
              определяют пригодность модели для вашей техники.
            </p>
            <dl className={styles.productFacts}>
              <div>
                <dt>Применение</dt>
                <dd>
                  {applications.length > 0 ? (
                    <TireApplicationIcons applications={applications} variant="labels" />
                  ) : "Уточняется"}
                </dd>
              </div>
              <div>
                <dt>Позиция</dt>
                <dd>{axleLabels.join(" · ") || model.axlePosition || "Уточняется"}</dd>
              </div>
              <div>
                <dt>Протектор</dt>
                <dd>{model.treadType || "По спецификации"}</dd>
              </div>
            </dl>

            <AdvantageIcons
              advantages={model.advantages}
              showCaptions
              className={styles.productAdvantages}
            />
            <Link className="btn-accent" href={contactHref}>Уточнить по модели</Link>
          </div>
        </section>
      </div>

      {model.advantages.length > 0 && (
        <section className={styles.advantagesBlock}>
          <ModelAdvantagesCarousel advantages={model.advantages} />
        </section>
      )}

      <div className={styles.pageInner}>
        <TireVariantsTable model={model} variants={variants} modelPath={modelPath} />

        {evidenceDocuments.length > 0 && (
          <section className={styles.documents} aria-labelledby="documents-title" data-evidence-source="technical-documents">
            <h2 id="documents-title">Технические подтверждения</h2>
            <div>
              {evidenceDocuments.map((document) => (
                <a key={document.url} href={document.url} target="_blank" rel="noreferrer">
                  <span>{document.title}</span>
                  <span>PDF <SiteArrow direction="ne" /></span>
                </a>
              ))}
            </div>
          </section>
        )}

        <section className={styles.finalCta}>
          <div>
            <p className={styles.eyebrow}>Нужна консультация?</p>
            <h2>Проверим модель под вашу технику и маршрут</h2>
          </div>
          <Link className="btn-secondary" href={contactHref}>
            Запросить наличие и предложение
          </Link>
        </section>
      </div>
    </div>
  );
}
