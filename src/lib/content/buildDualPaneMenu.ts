import { ROUTES } from "@/constants/navigation";
import { curateMenuItems } from "./curateMenuItems";
import type { DualPaneSection } from "./dualPaneMenuTypes";
import { shopCategoryIconUrl } from "./shopCategoryPresentation";
import type { CmsShopCategory, CmsTireType, CmsWheelModel } from "./types";

function wheelModelPills(model: CmsWheelModel): string[] {
  const pills: string[] = [];
  if (model.wheelTypeName) pills.push(model.wheelTypeName);
  const second = model.constructionMethod || model.material || model.series;
  if (second) pills.push(second);
  return pills.slice(0, 2);
}

export function buildMainDualPaneMenuSections(input: {
  tireTypes: CmsTireType[];
  modelCounts?: Readonly<Record<string, number>>;
}): DualPaneSection[] {
  const tireTypes = input.tireTypes
    .filter((type) => type.showInMenu !== false)
    .map((type) => ({
      id: type.slug,
      title: type.slug.toUpperCase(),
      href: `${ROUTES.models}/${type.slug}`,
      imageUrl: type.imageUrl,
      imageFocalX: type.imageFocalX,
      imageFocalY: type.imageFocalY,
      imageFocalByViewport: type.imageFocalByViewport,
      ...(input.modelCounts && type.slug in input.modelCounts
        ? {
          description: type.shortDescription || type.description,
          modelCount: input.modelCounts[type.slug],
        }
        : {}),
      cardStyle: "tire-direction" as const,
    }));

  return [
    {
      id: "models",
      label: "Каталог моделей",
      pane: "gallery",
      items: tireTypes,
    },
    {
      id: "cooperation",
      label: "Сотрудничество",
      pane: "list",
      items: [
        { id: "find-dealer", title: "Найти дилера", href: ROUTES.bizonCenter },
        { id: "homologation", title: "Омологация", href: ROUTES.homologation },
        { id: "recovery", title: "Восстановление и утилизация", href: ROUTES.recovery },
      ],
    },
    {
      id: "shop",
      label: "BIZON Shop",
      href: ROUTES.shop,
      pane: "list",
      items: [],
    },
    {
      id: "tire-iq",
      label: "Tire IQ",
      href: ROUTES.tireIq,
      pane: "list",
      items: [],
    },
    {
      id: "bizon-center",
      label: "BIZON Center",
      href: ROUTES.bizonCenter,
      pane: "list",
      items: [],
    },
    {
      id: "bizon",
      label: "BIZON",
      pane: "list",
      items: [
        { id: "about-page", title: "История бренда", href: ROUTES.about },
        { id: "contact", title: "Контакты", href: ROUTES.contact },
        { id: "supplier", title: "Стать поставщиком", href: ROUTES.supplier },
      ],
    },
  ];
}

export function buildShopDualPaneMenuSections(input: {
  wheels: CmsWheelModel[];
  categories: CmsShopCategory[];
  categoryIcons?: Readonly<Record<string, string>>;
}): DualPaneSection[] {
  const wheels = curateMenuItems(input.wheels).map((model) => ({
    id: model.id,
    title: model.name,
    href: `${ROUTES.shop}/wheels/${model.wheelTypeSlug}/${model.slug}`,
    imageUrl: model.imageUrl,
    pills: wheelModelPills(model),
  }));

  const categories = input.categories
    .filter((category) => category.showInMenu)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((category) => ({
      id: category.slug,
      title: category.name,
      href: `${ROUTES.shop}/${category.slug}`,
      imageUrl: category.imageUrl,
      iconUrl: input.categoryIcons?.[category.slug] || shopCategoryIconUrl(category.slug),
      description: category.description,
    }));

  return [
    {
      id: "wheels",
      label: "Диски",
      pane: "gallery",
      items: wheels,
      footerLink: { label: "Все диски", href: `${ROUTES.shop}/wheels/forged` },
    },
    {
      id: "categories",
      label: "Категории",
      pane: "list",
      items: [
        { id: "all-categories", title: "Все категории", href: ROUTES.shopCategories },
        ...categories,
      ],
    },
    {
      id: "buyers",
      label: "О компании",
      pane: "list",
      items: [
        { id: "shop-delivery", title: "Доставка", href: ROUTES.shopDelivery },
        { id: "shop-payment", title: "Оплата", href: ROUTES.shopPayment },
        { id: "shop-warranty", title: "Гарантия и возврат", href: ROUTES.shopWarranty },
        { id: "shop-supplier", title: "Стать поставщиком", href: ROUTES.shopSupplier },
        { id: "contact", title: "Связаться с BIZON", href: ROUTES.contact },
      ],
    },
    {
      id: "bizon-tires",
      label: "BIZON Tires",
      href: ROUTES.home,
      pane: "list",
      items: [],
    },
  ];
}
