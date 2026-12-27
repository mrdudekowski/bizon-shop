import {
  buildMainDualPaneMenuSections,
  buildShopDualPaneMenuSections,
} from "./buildDualPaneMenu";
import type { DualPaneMenuData } from "./dualPaneMenuTypes";
import { loadPublished } from "./loadPublished";
import {
  getTireModelsByTypeSlug,
  getTireTypes,
  getPublishedWheelModels,
  getShopCategories,
} from "./staticCatalog";

export type { DualPaneItem, DualPaneMenuData, DualPaneSection } from "./dualPaneMenuTypes";
export { buildMainDualPaneMenuSections, buildShopDualPaneMenuSections } from "./buildDualPaneMenu";

export async function getMainDualPaneMenu(): Promise<DualPaneMenuData> {
  const loaded = await loadPublished(getTireTypes);
  const tireTypes = loaded.kind === "ok" ? loaded.value.filter(type => type.showInMenu !== false) : [];
  const counts = await Promise.all(tireTypes.map(async ({ slug }) => {
    const models = await loadPublished(() => getTireModelsByTypeSlug(slug));
    return models.kind === "ok" ? [slug, models.value.length] as const : null;
  }));
  const modelCounts = Object.fromEntries(counts.filter(entry => entry !== null));

  return {
    defaultSectionId: "models",
    sections: buildMainDualPaneMenuSections({ tireTypes, modelCounts }),
  };
}

export async function getShopDualPaneMenu(): Promise<DualPaneMenuData> {
  const [models, groups] = await Promise.all([
    loadPublished(getPublishedWheelModels),
    loadPublished(getShopCategories),
  ]);
  const wheels = models.kind === "ok" ? models.value : [];
  const categories = groups.kind === "ok" ? groups.value : [];

  return {
    defaultSectionId: "wheels",
    sections: buildShopDualPaneMenuSections({ wheels, categories }),
  };
}
