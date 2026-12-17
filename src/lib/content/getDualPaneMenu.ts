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
  const loaded = await loadPublished(async () => {
    const tireTypes = await getTireTypes();
    const modelGroups = await Promise.all(tireTypes.map((type) => getTireModelsByTypeSlug(type.slug)));
    const modelCounts = Object.fromEntries(tireTypes.map((type, index) => [type.slug, modelGroups[index]?.length ?? 0]));
    return { tireTypes, modelCounts };
  });
  const { tireTypes, modelCounts } = loaded.kind === "ok"
    ? loaded.value
    : { tireTypes: [], modelCounts: {} };

  return {
    defaultSectionId: "models",
    sections: buildMainDualPaneMenuSections({ tireTypes, modelCounts }),
  };
}

export async function getShopDualPaneMenu(): Promise<DualPaneMenuData> {
  const loaded = await loadPublished(() => Promise.all([
    getPublishedWheelModels(),
    getShopCategories(),
  ]));
  const [wheels, categories] = loaded.kind === "ok" ? loaded.value : [[], []];

  return {
    defaultSectionId: "wheels",
    sections: buildShopDualPaneMenuSections({ wheels, categories }),
  };
}
