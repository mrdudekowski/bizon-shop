"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ROUTES } from "@/constants/navigation";
import { SiteArrow } from "@/components/SiteArrow/SiteArrow";
import { BrandModelName } from "@/components/BrandModelName/BrandModelName";
import { LoopedStrip } from "@/components/catalog/LoopedStrip";
import { ShopCategoryShowcase } from "@/components/shop/ShopCategoryShowcase";
import { ShopOrderSteps } from "./ShopOrderSteps";
import { ScrollRevealRuntime } from "@/components/main/ScrollRevealRuntime";
import type { CmsShopCategory, CmsWheelModel } from "@/lib/content/types";
import type { ShopHomePageContent } from "@/lib/content/pages/types";
import { getPageDefaults } from "@/lib/content/pages/defaults";
import { mergeShopHomeContent } from "@/lib/content/pages/merge";
import { fetchBrowserPublishedJson, fetchBrowserPublishedList } from "@/lib/content/browserPublishedClient";
import { readPublishedRevision } from "@/lib/content/readPublishedRevision";
import { shopHomeCarouselSlides, shopHomeCategoryCards } from "@/lib/content/shopCategoryPresentation";
import styles from "./ShopHome.module.css";
import { BackgroundVideo } from "@/components/content/BackgroundVideo";

type Props = {
  initialPage: ShopHomePageContent;
  initialModels: CmsWheelModel[];
  initialCategories: CmsShopCategory[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function ShopHomeClient({ initialPage, initialModels, initialCategories }: Props) {
  const [page, setPage] = useState(initialPage);
  const [models, setModels] = useState(initialModels);
  const [categories, setCategories] = useState(initialCategories);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const refreshNeeded = await readPublishedRevision(controller.signal);
        if (!refreshNeeded || controller.signal.aborted) return;
        const [pagePatch, nextCategories, nextModels] = await Promise.all([
          fetchBrowserPublishedJson<unknown>("/v1/pages/shop-home", controller.signal),
          fetchBrowserPublishedList<CmsShopCategory>("/v1/shop/categories", controller.signal),
          fetchBrowserPublishedList<CmsWheelModel>("/v1/wheels/types/forged/models", controller.signal),
        ]);
        if (!isRecord(pagePatch)) {
          throw new Error("Published Shop content has an invalid shape");
        }
        if (controller.signal.aborted) return;
        setPage(mergeShopHomeContent(
          getPageDefaults("shop-home"),
          pagePatch as Parameters<typeof mergeShopHomeContent>[1],
        ));
        setCategories(nextCategories as CmsShopCategory[]);
        setModels(nextModels as CmsWheelModel[]);
      } catch (error) {
        if (!controller.signal.aborted) {
          console.warn("Could not refresh published Shop content; showing the generated page.", error);
        }
      }
    };

    void refresh();
    return () => controller.abort();
  }, []);

  const homeModels = [...new Map(models.map((model) => [model.slug, model])).values()]
    .filter((model) => model.showInMenu && model.imageUrl)
    .sort((a, b) => a.menuOrder - b.menuOrder)
    .slice(0, 3);
  const categorySlides = shopHomeCarouselSlides(categories, page.catalog.tiles);
  const categoryCards = shopHomeCategoryCards(categories, page.catalog.tiles);

  return (
    <div className={styles.page} data-canvas-page="" data-shop-home-canvas="">
      <ScrollRevealRuntime />
      <section className={styles.hero} data-shop-chrome-tone="dark" data-canvas-tone="dark">
        <div className={styles.heroMedia}>
          {page.hero.video ? <BackgroundVideo video={page.hero.video} /> : page.hero.imageUrl ? <Image src={page.hero.imageUrl} alt={page.hero.imageAlt} fill priority sizes="100vw" /> : null}
        </div>
        <div className={styles.heroOverlay} />
        <div className={styles.heroContent}>
          <p className={styles.eyebrow}>{page.hero.eyebrow}</p>
          <h1>{page.hero.title}</h1>
          <p className={styles.heroLead}>{page.hero.lead}</p>
          {page.hero.cta.label.trim() && page.hero.cta.href.trim() ? (
            <Link className={styles.heroAction} href={ROUTES.shopForgedWheels}>{page.hero.cta.label}</Link>
          ) : null}
        </div>
      </section>

      <section className={styles.modelsSection} id="wheels" data-scroll-reveal-group="" data-shop-chrome-tone="dark" data-canvas-tone="dark" aria-labelledby="shop-title">
        <div className={styles.content}>
          <div className={styles.modelsIntro} data-scroll-reveal="">
            <p className={styles.collectionKicker}>{page.wheelsIntro.kicker}</p>
            <h2 id="shop-title">{page.wheelsIntro.title}</h2>
          </div>
          {homeModels.length > 0 ? (
            <LoopedStrip count={homeModels.length} label="Кованые диски" tone="dark" className={styles.modelStrip}>
              {(index) => {
                const model = homeModels[index];
                return (
                  <Link className={styles.modelCard} href={`/shop/wheels/forged/${model.slug}`} data-scroll-reveal="">
                    <span className={styles.modelMedia}><Image src={model.imageUrl!} alt={model.name} fill sizes="(max-width: 767px) 100vw, 28rem" /></span>
                    <span className={styles.modelContent}>
                      <span className={styles.modelStatus}>Изготавливается под заказ</span>
                      <strong className={styles.modelTitle}>
                        <BrandModelName name={model.name} />
                      </strong>
                      <span>{[model.designStyle, model.series].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className={styles.modelArrow} aria-hidden="true"><SiteArrow direction="ne" /></span>
                  </Link>
                );
              }}
            </LoopedStrip>
          ) : null}
          <div data-scroll-reveal-group=""><ShopOrderSteps steps={page.orderSteps} /></div>
          <div className={styles.orderStepsCta} data-scroll-reveal="">
            <Link className="btn-accent" href="/shop/wheels/forged">Диски BIZON</Link>
          </div>
        </div>
      </section>

      <section className={styles.categoriesSection} id="categories" data-scroll-reveal-group="" data-shop-chrome-tone="dark" data-canvas-tone="dark" aria-labelledby="categories-title">
        {categorySlides.length || categoryCards.length ? (
          <ShopCategoryShowcase slides={categorySlides} cards={categoryCards} />
        ) : (
          <div className={styles.content}><div className={styles.categoriesEmpty} data-scroll-reveal="">
            <p>Категории появятся здесь после публикации в каталоге.</p>
            <Link href="/shop/wheels/forged">Посмотреть кованые диски <SiteArrow direction="ne" /></Link>
          </div></div>
        )}
      </section>

      <section className={styles.vehiclesSection} data-scroll-reveal-group="" data-shop-section="vehicles" data-shop-chrome-tone="light" data-canvas-tone="light" aria-labelledby="vehicles-title">
        <div className={styles.vehiclesInner}>
          <div className={styles.vehiclesHead} data-scroll-reveal="">
            <div>
              <p className={styles.darkKicker}>{page.vehicles.eyebrow}</p>
              <h2 id="vehicles-title">{page.vehicles.title}</h2>
              <p>{page.vehicles.lead}</p>
            </div>
            {page.vehicles.cta.label.trim() && page.vehicles.cta.href.trim() ? (
              <Link className={styles.selectionAction} href={page.vehicles.cta.href}>{page.vehicles.cta.label}</Link>
            ) : null}
          </div>
          <div className={styles.vehicleGrid}>
            {page.vehicles.slides.map((story, index) => (
              <figure className={index < 2 ? styles.vehicleFeature : styles.vehicleCard} key={`${story.image}-${index}`} data-scroll-reveal="">
                <Image src={story.image} alt={story.alt} fill sizes={index < 2 ? "(max-width: 767px) 100vw, 50vw" : "(max-width: 767px) 100vw, 33vw"} />
                <figcaption>{story.title}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
