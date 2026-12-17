"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { TireCatalogFilters } from "@/components/catalog/TireCatalogFilters";
import { CatalogSelectionFeedback } from "@/components/catalog/CatalogSelectionFeedback";
import { TireModelCard } from "@/components/catalog/TireModelCard";
import { PageHeader } from "@/components/catalog/PageHeader";
import { getTireCategoryBySlug, getTireCategoryByValue } from "@/lib/catalog/tireCategories";
import { filterTireModels, formatTireModelCount, parseTireFilters, type TireFilters } from "@/lib/catalog/tireFilters";
import type { TireCatalogDirection } from "@/lib/catalog/tireReadModel";
import { fetchBrowserTireDirection } from "@/lib/catalog/browserTireCatalog";
import { patchFilterSearchParams } from "@/lib/catalog/filterUrlState";
import { AXLE_OPTIONS } from "@/lib/selection/options";

import styles from "./TireCatalog.module.css";

type TireDirectionPageProps = {
  direction: TireCatalogDirection;
  filters: TireFilters;
  categorySlug?: string;
};

export function TireDirectionPage({
  direction: initialDirection,
  filters,
  categorySlug,
}: TireDirectionPageProps) {
  const [direction, setDirection] = useState(initialDirection);
  const [activeFilters, setActiveFilters] = useState<TireFilters>(filters);
  const category = categorySlug ? getTireCategoryBySlug(categorySlug) : undefined;
  useEffect(() => {
    const readFiltersFromUrl = () => {
      const parsed = parseTireFilters(new URLSearchParams(window.location.search));
      setActiveFilters({ ...filters, ...parsed });
    };
    readFiltersFromUrl();
    window.addEventListener("popstate", readFiltersFromUrl);
    return () => window.removeEventListener("popstate", readFiltersFromUrl);
  }, [filters]);

  function updateFilters(next: TireFilters) {
    setActiveFilters(next);
    const query = patchFilterSearchParams(
      new URLSearchParams(window.location.search),
      ["application", "axle", "size"],
      next,
    );
    const search = query ? `?${query}` : "";
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${search}${window.location.hash}`);
  }

  useEffect(() => {
    const controller = new AbortController();
    void fetchBrowserTireDirection(initialDirection.slug, controller.signal)
      .then((published) => {
        if (controller.signal.aborted) return;
        const initialModels = new Map(initialDirection.models.map((model) => [model.id, model]));
        setDirection({
          ...published,
          models: published.models.map((model) => ({
            ...model,
            sizes: initialModels.get(model.id)?.sizes ?? [],
          })),
        });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) console.warn("Could not refresh published tire direction; showing generated content.", error);
      });
    return () => controller.abort();
  }, [initialDirection]);

  const effectiveFilters = activeFilters;
  const models = filterTireModels(direction.models, effectiveFilters);
  const typePath = `/models/${direction.slug}`;
  const sizes = Array.from(new Set(direction.models.flatMap((model) => model.sizes))).sort();

  return (
    <div className={styles.catalogPage} data-main-chrome-tone="light">
      <div className={styles.pageInner}>
        <PageHeader
          title={category ? `${category.name} — ${direction.name}` : direction.name}
          description={category?.description ?? direction.description}
          breadcrumbs={[
            { href: "/", label: "Главная" },
            { href: "/models", label: "Каталог" },
            { href: typePath, label: direction.name },
          ]}
        />

        {direction.models.length === 0 ? (
          <div className={styles.emptyState}>
            <p className={styles.eyebrow}>Категория готовится</p>
            <h2>Категория без моделей</h2>
            <p>Модели для этой категории пока не опубликованы. Свяжитесь с командой BIZON, чтобы уточнить доступные решения.</p>
            <div className={styles.emptyActions}>
              <Link className="btn-accent" href="/contact?subject=tire-selection">Связаться с BIZON</Link>
            </div>
          </div>
        ) : (
          <div className={styles.catalogLayout} data-tire-catalog-layout>
            <div className={styles.filterSidebar} data-filter-sidebar>
              <TireCatalogFilters
                filters={effectiveFilters}
                sizes={sizes}
                models={direction.models}
                onChange={updateFilters}
                onReset={() => updateFilters({})}
              />
            </div>

            <section className={styles.catalogResults} data-filter-results aria-label={`Модели ${direction.name}`}>
              <div className={styles.resultHeader} aria-live="polite">
                <p data-tire-result-count>{formatTireModelCount(models.length)}</p>
                <p>Отобраны по задаче, оси и типоразмеру</p>
              </div>
              {models.length ? (
                <div className={styles.modelGrid}>{models.map((model) => <TireModelCard key={model.id} model={model} />)}</div>
              ) : (
                <CatalogSelectionFeedback kind="tire" filters={[
                  { label: "Применение", value: effectiveFilters.application?.map((value) => getTireCategoryByValue(value)?.name).filter(Boolean).join(", ") },
                  { label: "Ось", value: AXLE_OPTIONS.filter((option) => effectiveFilters.axle?.includes(option.value)).map((option) => option.label).join(", ") || undefined },
                  { label: "Типоразмер", value: effectiveFilters.size },
                ]} />
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
