import { getModelApplicationCategories } from "@/lib/catalog/tireCategories";
import type { CmsTireModel, CmsTireType } from "@/lib/content/types";

export type TireCatalogModel = CmsTireModel & {
  href: string;
  sizes: string[];
};

export type TireCatalogDirection = CmsTireType & {
  models: TireCatalogModel[];
};

export type TireCatalogReadModel = {
  directions: TireCatalogDirection[];
};

export function formatTireModelCount(count: number): string {
  const lastTwoDigits = Math.abs(count) % 100;
  const lastDigit = Math.abs(count) % 10;
  const noun = lastDigit === 1 && lastTwoDigits !== 11
    ? "модель"
    : lastDigit >= 2 && lastDigit <= 4 && (lastTwoDigits < 12 || lastTwoDigits > 14)
      ? "модели"
      : "моделей";
  return `${count} ${noun}`;
}

/** Direction slugs keep the display code first, followed by the descriptive route suffix. */
export function getTireDirectionAbbreviation(slug: string): string {
  const code = slug.trim().split("-")[0]?.toUpperCase();
  return code || slug.toUpperCase();
}

export function getModelHref(model: CmsTireModel): string {
  const category = getModelApplicationCategories(model)[0];
  const categoryPath = category ? `/${category.slug}` : "";
  return `/models/${model.tireTypeSlug}${categoryPath}/${model.slug}`;
}

export function getRuntimeModelHref(
  model: Pick<CmsTireModel, "tireTypeSlug" | "slug">,
): string {
  const query = new URLSearchParams({ type: model.tireTypeSlug, model: model.slug });
  return `/models/view/?${query.toString()}`;
}

export async function buildTireCatalogReadModel(
  types: CmsTireType[],
  loadModels: (slug: string) => Promise<CmsTireModel[]>,
  loadSizes: (modelId: string) => Promise<string[]>,
): Promise<TireCatalogReadModel> {
  const directions = await Promise.all(
    types.map(async (type) => {
      const models = await loadModels(type.slug);
      const hydratedModels = await Promise.all(
        models.map(async (model) => ({
          ...model,
          href: getModelHref(model),
          sizes: await loadSizes(model.id),
        })),
      );

      return { ...type, models: hydratedModels };
    }),
  );

  return { directions };
}
