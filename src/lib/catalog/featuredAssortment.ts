import type { TireCatalogModel, TireCatalogReadModel } from "@/lib/catalog/tireReadModel";
import { AXLE_OPTIONS } from "@/lib/selection/options";
import { getModelApplicationValues, getTireCategoryByValue } from "@/lib/catalog/tireCategories";

export const ASSORTMENT_PREVIEW_COUNT = 3;

const APPLICATION_SHORT: Record<string, string> = {
  long_haul: "Магистральные",
  regional: "Региональные",
  off_road: "Сложные покрытия",
  construction: "Строительство",
  urban: "Городские",
};

export function pickAssortmentModels(catalog: TireCatalogReadModel): TireCatalogModel[] {
  return catalog.directions
    .flatMap((direction) => direction.models)
    .sort((left, right) =>
      left.menuOrder - right.menuOrder ||
      left.name.localeCompare(right.name, "ru") ||
      left.id.localeCompare(right.id),
    )
    .slice(0, ASSORTMENT_PREVIEW_COUNT);
}

export function formatCatalogModelName(
  model: Pick<TireCatalogModel, "brand" | "name">,
): string {
  const rawWords = model.name.trim().split(/\s+/).filter(Boolean);
  const brand = model.brand.trim().split(/\s+/).filter(Boolean);
  if (!brand.length) return rawWords.join(" ");

  const normalizedBrand = brand.map((word) => word.toLocaleLowerCase("ru-RU"));
  let brandStart = -1;
  for (let start = 0; start <= rawWords.length - brand.length; start += 1) {
    if (normalizedBrand.every((word, offset) =>
      rawWords[start + offset]?.toLocaleLowerCase("ru-RU") === word,
    )) {
      brandStart = start;
      break;
    }
  }
  const modelWords = brandStart < 0
    ? rawWords
    : rawWords.filter((_, index) => index < brandStart || index >= brandStart + brand.length);

  return [...brand, ...modelWords].join(" ");
}

export function formatAxleLabels(model: Pick<TireCatalogModel, "selectionAxles" | "axlePosition">): string {
  const labels = model.selectionAxles
    .flatMap((value) => {
      const option = AXLE_OPTIONS.find((item) => item.value === value);
      return option ? [option.label] : [];
    });
  if (labels.length >= 3) return "Все оси";
  if (labels.length > 0) return labels.join(" / ");
  return model.axlePosition?.trim() || "Уточняется";
}

export function cardSubtitle(model: Pick<TireCatalogModel, "selectionAxles" | "applicationTypes" | "tireTypeName">): string {
  if (model.selectionAxles.length === 1) {
    const axle = AXLE_OPTIONS.find((option) => option.value === model.selectionAxles[0]);
    if (axle) return axle.label;
  }
  const applications = getModelApplicationValues(model)
    .map((value) => APPLICATION_SHORT[value] ?? getTireCategoryByValue(value)?.name ?? value);
  return applications.join(" · ") || (model.selectionAxles.length > 1 ? "Универсальные" : model.tireTypeName);
}
