"use client";

import { TIRE_CATEGORIES } from "@/lib/catalog/tireCategories";
import { filterTireModels, formatTireModelCount, type TireFilters } from "@/lib/catalog/tireFilters";
import type { TireCatalogModel } from "@/lib/catalog/tireReadModel";
import { AXLE_OPTIONS } from "@/lib/selection/options";
import { MobileFilterSheet } from "@/components/catalog/MobileFilterSheet";
import { CatalogCheckboxGroup } from "@/components/catalog/CatalogCheckboxGroup";

import styles from "./TireCatalog.module.css";

type TireCatalogFiltersProps = {
  filters: TireFilters;
  sizes: string[];
  models: TireCatalogModel[];
  onChange: (next: TireFilters) => void;
  onReset: () => void;
};

export function TireCatalogFilters({
  filters,
  sizes,
  models,
  onChange,
  onReset,
}: TireCatalogFiltersProps) {
  const appliedModels = filterTireModels(models, filters);
  const activeCount = [filters.application?.length, filters.axle?.length, filters.size]
    .filter(Boolean).length;

  function patchFilters(patch: Partial<TireFilters>) {
    const next = { ...filters, ...patch };
    onChange(next);
  }

  function renderFields(formKey: string) {
    return (
      <>
        <CatalogCheckboxGroup
          name="application"
          legend="Применение"
          options={TIRE_CATEGORIES.map((category) => ({ value: category.value, label: category.name }))}
          selectedValues={filters.application ?? []}
          onChange={(application) => patchFilters({ application: application.length ? application : undefined })}
        />

        <CatalogCheckboxGroup
          name="axle"
          legend="Ось"
          options={AXLE_OPTIONS}
          selectedValues={filters.axle ?? []}
          onChange={(axle) => patchFilters({ axle: axle.length ? axle as NonNullable<TireFilters["axle"]> : undefined })}
        />

        <label className={styles.field}>
          <span>Типоразмер</span>
          <input
            name="size"
            type="text"
            list={`tire-size-options-${formKey}`}
            value={filters.size ?? ""}
            placeholder="Например, 315/80R22.5"
            autoComplete="off"
            onChange={(event) => patchFilters({ size: event.target.value || undefined })}
          />
          <datalist id={`tire-size-options-${formKey}`}>
            {sizes.map((size) => <option key={size} value={size} />)}
          </datalist>
        </label>
      </>
    );
  }

  return (
    <>
      <div className={styles.filters} role="group" aria-label="Фильтры каталога">
        {renderFields("desktop")}
        <button className={styles.reset} type="button" onClick={onReset}>Сбросить фильтры</button>
      </div>
      <MobileFilterSheet
        title="Фильтры каталога шин"
        triggerLabel="Фильтры"
        activeCount={activeCount}
        resultCount={formatTireModelCount(appliedModels.length)}
        onReset={onReset}
        formLabel="Фильтры каталога шин"
      >
        {renderFields("mobile")}
      </MobileFilterSheet>
    </>
  );
}
