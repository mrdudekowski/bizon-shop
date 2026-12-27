"use client";

import { useEffect, useState } from "react";
import { BrandModelName } from "@/components/BrandModelName/BrandModelName";
import { CatalogCard } from "@/components/catalog/CatalogCard";
import { responsiveFocalStyle } from "@/lib/content/responsiveFocalPosition";
import { MobileFilterSheet } from "@/components/catalog/MobileFilterSheet";
import { CatalogSelectionFeedback } from "@/components/catalog/CatalogSelectionFeedback";
import { CatalogCheckboxGroup } from "@/components/catalog/CatalogCheckboxGroup";
import type { CmsWheelModel, CmsWheelVariant } from "@/lib/content/types";
import {
  filterWheelModels,
  formatWheelModelCount,
  getWheelFilterOptions,
  parseWheelFilters,
  type WheelFilters,
} from "@/lib/catalog/wheelFilters";
import { patchFilterSearchParams } from "@/lib/catalog/filterUrlState";

import styles from "./TireCatalog.module.css";

type WheelModelGridProps = {
  models: CmsWheelModel[];
  variants: CmsWheelVariant[];
  typeBasePath: string;
};

const FILTER_FIELDS = [
  { key: "designStyle", label: "Стиль" },
  { key: "series", label: "Серия / исполнение" },
  { key: "diameter", label: "Диаметр" },
  { key: "width", label: "Ширина" },
  { key: "pcd", label: "PCD" },
  { key: "offsetET", label: "ET" },
  { key: "centerBore", label: "DIA" },
  { key: "color", label: "Цвет" },
] as const;

const WHEEL_FILTER_KEYS = [
  "designStyle", "series", "diameter", "width", "pcd", "offsetET", "centerBore", "color", "priceOnRequest",
] as const;

export function WheelModelGrid({
  models,
  variants,
  typeBasePath,
}: WheelModelGridProps) {
  const [filters, setFilters] = useState<WheelFilters>({});
  const options = getWheelFilterOptions(models, variants);
  const visibleModels = filterWheelModels(models, variants, filters);
  const hasFilters = FILTER_FIELDS.some(({ key }) => options[key].length > 0)
    || options.priceOnRequest.length > 0;
  const activeFilterCount = Object.values(filters).reduce((count, values) => count + (values?.length ?? 0), 0);

  useEffect(() => {
    const readFiltersFromUrl = () => {
      setFilters(parseWheelFilters(new URLSearchParams(window.location.search), models, variants));
    };
    readFiltersFromUrl();
    window.addEventListener("popstate", readFiltersFromUrl);
    return () => window.removeEventListener("popstate", readFiltersFromUrl);
  }, [models, variants]);

  function replaceFilterUrl(next: WheelFilters) {
    const values: Record<string, string | string[] | undefined> = { ...next };
    const query = patchFilterSearchParams(new URLSearchParams(window.location.search), WHEEL_FILTER_KEYS, values);
    const search = query ? `?${query}` : "";
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${search}${window.location.hash}`);
  }

  function resetFilters() {
    setFilters({});
    replaceFilterUrl({});
  }

  function renderFields() {
    return (
      <>
        {FILTER_FIELDS.map(({ key, label }) => options[key].length > 0 ? (
          <CatalogCheckboxGroup
            key={key}
            name={key}
            legend={label}
            options={options[key].map((value) => ({ value, label: value }))}
            selectedValues={filters[key] ?? []}
            onChange={(selected) => {
              const next = { ...filters, [key]: selected.length ? selected : undefined };
              setFilters(next);
              replaceFilterUrl(next);
            }}
            scrollable={options[key].length > 6}
          />
        ) : null)}
        {options.priceOnRequest.length > 0 ? (
          <CatalogCheckboxGroup
            name="priceOnRequest"
            legend="Цена"
            options={options.priceOnRequest.map((value) => ({
              value,
              label: value === "yes" ? "По запросу" : "Указана",
            }))}
            selectedValues={filters.priceOnRequest ?? []}
            onChange={(selected) => {
              const next = { ...filters, priceOnRequest: selected as Array<"yes" | "no"> };
              if (!selected.length) delete next.priceOnRequest;
              setFilters(next);
              replaceFilterUrl(next);
            }}
          />
        ) : null}
      </>
    );
  }

  return (
    <div className="w-full max-w-full min-w-0">
      <div className={styles.catalogLayout}>
        {hasFilters ? (
          <aside className={styles.filterSidebar} aria-label="Фильтры каталога дисков">
            <div className={styles.filters} role="group" aria-label="Фильтры каталога дисков">
              {renderFields()}
              <button className={styles.reset} type="button" onClick={resetFilters}>Сбросить фильтры</button>
            </div>
            <MobileFilterSheet
              title="Параметры диска"
              triggerLabel="Фильтры"
              activeCount={activeFilterCount}
              resultCount={formatWheelModelCount(visibleModels.length)}
              onReset={resetFilters}
              formLabel="Параметры диска"
            >
              {renderFields()}
            </MobileFilterSheet>
          </aside>
        ) : null}

        <section className={styles.catalogResults} aria-label="Модели дисков">
          <div className={styles.resultHeader} aria-live="polite">
            <p>{formatWheelModelCount(visibleModels.length)}</p>
            <p>Модели по параметрам диска</p>
          </div>

          {visibleModels.length > 0 ? (
            <div className={`${styles.modelGrid} w-full max-w-full min-w-0`}>
              {visibleModels.map((model) => (
                <CatalogCard
                  key={model.id}
                  href={`${typeBasePath}/${model.slug}`}
                  title={<BrandModelName name={model.name} />}
                  description={model.descriptionShort}
                  meta={[model.series?.trim(), model.designStyle?.trim()].filter(Boolean).join(" · ") || null}
                  imageUrl={model.imageUrl}
                  imageFocalStyle={responsiveFocalStyle(model.imageFocalByViewport, model.imageFocalX, model.imageFocalY)}
                  imageAlt={`${model.name} — диск BIZON`}
                  mediaKey={model.slug}
                  mediaFit="cover"
                  disableShopHoverRing
                  arrowPlacement="end"
                />
              ))}
            </div>
          ) : (
            <div className={styles.emptyState}>
              <p className={styles.eyebrow}>Результаты фильтрации</p>
              {activeFilterCount > 0 ? (
                <CatalogSelectionFeedback kind="wheel" filters={[
                  { label: "Стиль", value: filters.designStyle?.join(", ") },
                  { label: "Серия / исполнение", value: filters.series?.join(", ") },
                  { label: "Диаметр", value: filters.diameter?.join(", ") },
                  { label: "Ширина", value: filters.width?.join(", ") },
                  { label: "PCD", value: filters.pcd?.join(", ") },
                  { label: "ET", value: filters.offsetET?.join(", ") },
                  { label: "DIA", value: filters.centerBore?.join(", ") },
                  { label: "Цвет", value: filters.color?.join(", ") },
                  { label: "Цена", value: filters.priceOnRequest?.map((value) => value === "yes" ? "По запросу" : "Указана").join(", ") },
                ]} />
              ) : (
                <>
                  <h2>Модели дисков пока не опубликованы</h2>
                  <p>Каталог пополняется. Попробуйте вернуться позже или свяжитесь с BIZON.</p>
                </>
              )}
              <div className={styles.emptyActions}>
                <button className="btn-secondary" type="button" onClick={resetFilters}>Очистить фильтры</button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
