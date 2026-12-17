import { getModelApplicationValues, TIRE_CATEGORIES } from "@/lib/catalog/tireCategories";
import { AXLE_OPTIONS, type CatalogAxle } from "@/lib/selection/options";

export type TireFilters = {
  application?: string[];
  axle?: CatalogAxle[];
  size?: string;
};

export function formatTireModelCount(count: number): string {
  if (count % 10 === 1 && count % 100 !== 11) return `${count} модель`;
  if ([2, 3, 4].includes(count % 10) && ![12, 13, 14].includes(count % 100)) {
    return `${count} модели`;
  }
  return `${count} моделей`;
}

type SearchParamsInput =
  | URLSearchParams
  | Record<string, string | string[] | undefined>;

type FilterableTireModel = {
  name?: string;
  applicationTypes?: readonly string[];
  selectionAxles: readonly string[];
  sizes: readonly string[];
};

const NORMAL_APPLICATION_VALUES = new Set([
  "long_haul",
  "regional",
  "urban",
  "construction",
]);

function hasHybridNameMarker(name?: string): boolean {
  return Boolean(name?.toUpperCase().includes("X"));
}

const APPLICATION_VALUES = new Set(
  TIRE_CATEGORIES.map((category) => category.value),
);
const AXLE_VALUES = new Set<string>(AXLE_OPTIONS.map((option) => option.value));

function getValues(input: SearchParamsInput, key: string): string[] {
  const value = input instanceof URLSearchParams ? input.getAll(key) : input[key];
  return (Array.isArray(value) ? value : value ? [value] : [])
    .map((item) => item.trim())
    .filter(Boolean);
}

export function parseTireFilters(input: SearchParamsInput): TireFilters {
  const filters: TireFilters = {};
  const applications = [...new Set(getValues(input, "application"))]
    .filter((value) => APPLICATION_VALUES.has(value));
  const axles = [...new Set(getValues(input, "axle"))]
    .filter((value) => AXLE_VALUES.has(value));
  const size = getValues(input, "size")[0];

  if (applications.length) filters.application = applications;
  if (axles.length) filters.axle = axles as CatalogAxle[];
  if (size) filters.size = size;

  return filters;
}

export function filterTireModels<T extends FilterableTireModel>(
  models: readonly T[],
  filters: TireFilters,
): T[] {
  const normalizedSize = filters.size?.trim().toLocaleLowerCase("ru-RU");
  const selectedApplications = [...new Set(filters.application ?? [])];
  const selectedWinter = selectedApplications.includes("winter");
  const selectedOffRoad = selectedApplications.includes("off_road");
  const selectedNormal = selectedApplications.filter((application) =>
    NORMAL_APPLICATION_VALUES.has(application),
  );

  return models.filter((model) => {
    if (selectedApplications.length) {
      const modelApplications = getModelApplicationValues(model);

      if (selectedWinter && selectedOffRoad) {
        return false;
      }
      if (selectedWinter) {
        if (!modelApplications.includes("winter")) return false;
      } else if (selectedOffRoad) {
        if (!modelApplications.includes("off_road")) return false;
      } else {
        if (
          selectedNormal.length &&
          !selectedNormal.some((application) => modelApplications.includes(application))
        ) {
          return false;
        }
        if (selectedNormal.length >= 2 && !hasHybridNameMarker(model.name)) {
          return false;
        }
      }
    }
    if (filters.axle?.length && !filters.axle.some((axle) => model.selectionAxles.includes(axle))) {
      return false;
    }
    if (
      normalizedSize &&
      !model.sizes.some(
        (size) => size.trim().toLocaleLowerCase("ru-RU") === normalizedSize,
      )
    ) {
      return false;
    }
    return true;
  });
}
