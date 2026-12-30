import { PAGE_LABELS } from "@/admin/pages/pageLabels";
import type { FieldLocation, PageKey, StatusEntity } from "./types";

type CatalogNode = {
  tab?: string;
  field?: string;
  itemLabelKey?: string;
  children?: Record<string, CatalogNode>;
};

const IMAGE_CHILDREN: Record<string, CatalogNode> = {
  assetId: { field: "Файл" },
  alt: { field: "Подпись" },
  focalX: { field: "Фокус X" },
  focalY: { field: "Фокус Y" },
  crop: {
    field: "Кадр",
    children: {
      x: { field: "Кадр X" },
      y: { field: "Кадр Y" },
      width: { field: "Кадр, ширина" },
      height: { field: "Кадр, высота" },
    },
  },
};

const SECTION_COPY: Record<string, CatalogNode> = {
  eyebrow: { field: "Надзаголовок" },
  title: { field: "Заголовок" },
  lead: { field: "Лид" },
};

const CTA: Record<string, CatalogNode> = {
  label: { field: "Текст кнопки" },
  href: { field: "Ссылка кнопки" },
};

const DOCUMENT: Record<string, CatalogNode> = {
  assetId: { field: "Файл документа" },
  title: { field: "Название документа" },
};

const SIZE_FIELDS: Record<string, CatalogNode> = {
  size: { field: "Размер" },
  price: { field: "Цена" },
  priceOnRequest: { field: "Цена по запросу" },
  available: { field: "В наличии" },
  sku: { field: "Артикул" },
  rimDiameter: { field: "Диаметр обода" },
  loadIndex: { field: "Индекс нагрузки" },
  loadIndexDual: { field: "Индекс нагрузки dual" },
  speedIndex: { field: "Индекс скорости" },
  plyRating: { field: "Слойность" },
  overallDiameter: { field: "Внешний диаметр" },
  sectionWidth: { field: "Ширина профиля" },
  treadDepth: { field: "Глубина протектора" },
  pressureSingleKpa: { field: "Давление single, кПа" },
  pressureDualKpa: { field: "Давление dual, кПа" },
  maxLoadSingleKg: { field: "Нагрузка single, кг" },
  maxLoadDualKg: { field: "Нагрузка dual, кг" },
  recommendedRim: { field: "Рекомендуемый обод" },
};

const CATALOGS: Record<StatusEntity, { section: string; root: Record<string, CatalogNode> }> = {
  "tire-model": {
    section: "Шины",
    root: {
      name: { tab: "Карточка", field: "Название" },
      slug: { tab: "Карточка", field: "Адрес" },
      modelCode: { tab: "Карточка", field: "Код модели" },
      directionId: { tab: "Карточка", field: "Направление" },
      brand: { tab: "Характеристики", field: "Бренд" },
      descriptionShort: { tab: "Карточка", field: "Короткое описание" },
      descriptionLong: { tab: "Карточка", field: "Полное описание" },
      treadType: { tab: "Характеристики", field: "Тип протектора" },
      applicationTypes: { tab: "Характеристики", field: "Применение шины" },
      documents: { tab: "Карточка", children: DOCUMENT },
      selectionVehicleTypes: { tab: "Характеристики", field: "Техника" },
      selectionConditions: { tab: "Характеристики", field: "Условия" },
      selectionAxles: { tab: "Характеристики", field: "Оси" },
      sizes: { tab: "Характеристики", itemLabelKey: "size", children: SIZE_FIELDS },
      mainImage: { tab: "Фото", field: "Главное фото", children: IMAGE_CHILDREN },
      gallery: { tab: "Фото", field: "Фото галереи", children: IMAGE_CHILDREN },
      advantages: {
        tab: "Преимущества",
        itemLabelKey: "title",
        children: { title: { field: "Заголовок" }, description: { field: "Текст" } },
      },
      features: {
        tab: "Преимущества",
        itemLabelKey: "title",
        children: { key: { field: "Ключ" }, title: { field: "Заголовок" }, description: { field: "Текст" } },
      },
      showInMenu: { tab: "Меню", field: "Показывать в меню" },
      menuOrder: { tab: "Меню", field: "Порядок в меню" },
      available: { tab: "Карточка", field: "В наличии" },
      seoTitle: { tab: "Для поиска", field: "Заголовок в поиске" },
      seoDescription: { tab: "Для поиска", field: "Описание в поиске" },
    },
  },
  "tire-direction": {
    section: "Шины",
    root: {
      name: { tab: "Карточка", field: "Название" },
      slug: { tab: "Карточка", field: "Адрес" },
      description: { tab: "Карточка", field: "Описание" },
      shortDescription: { tab: "Карточка", field: "Короткое описание" },
      sortOrder: { tab: "Карточка", field: "Порядок" },
      showInMenu: { tab: "Карточка", field: "Показывать в меню" },
      selectionVehicleTypes: { tab: "Карточка", field: "Техника" },
      selectionConditions: { tab: "Карточка", field: "Условия" },
      mainImage: { tab: "Фото", field: "Главное фото", children: IMAGE_CHILDREN },
      seoTitle: { tab: "Для поиска", field: "Заголовок в поиске" },
      seoDescription: { tab: "Для поиска", field: "Описание в поиске" },
    },
  },
  "wheel-type": {
    section: "Диски",
    root: {
      name: { tab: "Карточка", field: "Название" },
      slug: { tab: "Карточка", field: "Адрес" },
      description: { tab: "Карточка", field: "Описание" },
      shortDescription: { tab: "Карточка", field: "Короткое описание" },
      sortOrder: { tab: "Карточка", field: "Порядок" },
      showInMenu: { tab: "Карточка", field: "Показывать в меню" },
      mainImage: { tab: "Фото", field: "Главное фото", children: IMAGE_CHILDREN },
      seoTitle: { tab: "Для поиска", field: "Заголовок в поиске" },
      seoDescription: { tab: "Для поиска", field: "Описание в поиске" },
    },
  },
  "wheel-model": {
    section: "Диски",
    root: {
      name: { tab: "Карточка", field: "Название" },
      slug: { tab: "Карточка", field: "Адрес" },
      wheelTypeId: { tab: "Карточка", field: "Тип диска" },
      series: { tab: "Характеристики", field: "Серия" },
      designStyle: { tab: "Характеристики", field: "Стиль" },
      material: { tab: "Характеристики", field: "Материал" },
      constructionMethod: { tab: "Характеристики", field: "Конструкция" },
      fitmentNotes: { tab: "Характеристики", field: "Посадка" },
      descriptionShort: { tab: "Карточка", field: "Короткое описание" },
      descriptionLong: { tab: "Карточка", field: "Полное описание" },
      showInMenu: { tab: "Карточка", field: "Показывать в меню" },
      menuOrder: { tab: "Карточка", field: "Порядок в меню" },
      available: { tab: "Карточка", field: "В наличии" },
      documents: { tab: "Карточка", children: DOCUMENT },
      variants: {
        tab: "Характеристики",
        itemLabelKey: "sizeLabel",
        children: {
          sizeLabel: { field: "Размер" },
          sku: { field: "SKU" },
          diameter: { field: "Диаметр" },
          width: { field: "Ширина" },
          boltHoles: { field: "Количество отверстий" },
          pcd: { field: "PCD" },
          pcdMm: { field: "PCD, мм" },
          offsetET: { field: "Вылет ET" },
          centerBore: { field: "Центральное отверстие" },
          loadRating: { field: "Допустимая нагрузка" },
          weight: { field: "Вес, кг" },
          color: { field: "Цвет" },
          finish: { field: "Покрытие" },
          fastenerType: { field: "Тип крепежа" },
          fastenerMaterial: { field: "Материал крепежа" },
          sourceSpecification: { field: "Источник спецификации" },
          compatibleTireSizes: { field: "Совместимые размеры шин" },
          price: { field: "Цена" },
          priceOnRequest: { field: "Цена по запросу" },
          available: { field: "В наличии" },
        },
      },
      mainImage: { tab: "Фото", field: "Главное фото", children: IMAGE_CHILDREN },
      gallery: { tab: "Фото", field: "Фото галереи", children: IMAGE_CHILDREN },
      seoTitle: { tab: "Для поиска", field: "Заголовок в поиске" },
      seoDescription: { tab: "Для поиска", field: "Описание в поиске" },
    },
  },
  "shop-category": {
    section: "Shop",
    root: {
      name: { tab: "Карточка категории", field: "Название" },
      slug: { tab: "Карточка категории", field: "Адрес" },
      description: { tab: "Карточка категории", field: "Описание" },
      sortOrder: { tab: "Карточка категории", field: "Порядок" },
      showInMenu: { tab: "Карточка категории", field: "Показывать в меню" },
      mainImage: { tab: "Настройки категории", field: "Иконка", children: IMAGE_CHILDREN },
      carousel: {
        tab: "Настройки категории",
        itemLabelKey: "id",
        children: {
          image: { field: "Фото галереи", children: IMAGE_CHILDREN },
        },
      },
      seoTitle: { tab: "Для поиска", field: "Заголовок в поиске" },
      seoDescription: { tab: "Для поиска", field: "Описание в поиске" },
    },
  },
  "shop-product": {
    section: "Shop",
    root: {
      name: { tab: "Карточка", field: "Название" },
      slug: { tab: "Карточка", field: "Адрес" },
      categoryId: { tab: "Карточка", field: "Категория" },
      subcategoryId: { tab: "Карточка", field: "Подкатегория" },
      sku: { tab: "Карточка", field: "Артикул (SKU)" },
      sortOrder: { tab: "Карточка", field: "Порядок отображения" },
      brand: { tab: "Характеристики", field: "Бренд" },
      material: { tab: "Характеристики", field: "Материал" },
      specifications: {
        tab: "Характеристики",
        itemLabelKey: "label",
        children: {
          label: { field: "Название характеристики" },
          value: { field: "Значение" },
        },
      },
      descriptionShort: { tab: "Карточка", field: "Короткое описание" },
      descriptionLong: { tab: "Карточка", field: "Полное описание" },
      price: { tab: "Карточка", field: "Цена" },
      oldPrice: { tab: "Карточка", field: "Цена до скидки" },
      priceOnRequest: { tab: "Карточка", field: "Цена по запросу" },
      available: { tab: "Карточка", field: "В наличии" },
      seoTitle: { tab: "Для поиска", field: "Заголовок в поиске" },
      seoDescription: { tab: "Для поиска", field: "Описание в поиске" },
      variants: {
        tab: "Варианты",
        itemLabelKey: "size",
        children: {
          color: { field: "Цвет" },
          size: { field: "Размер" },
          configuration: { field: "Комплектация" },
          sku: { field: "SKU" },
          price: { field: "Цена" },
          oldPrice: { field: "Цена до скидки" },
          priceOnRequest: { field: "Цена по запросу" },
          available: { field: "В наличии" },
          image: { field: "Фото варианта", children: IMAGE_CHILDREN },
        },
      },
      mainImage: { tab: "Фото", field: "Главное фото", children: IMAGE_CHILDREN },
      gallery: { tab: "Фото", field: "Фото галереи", children: IMAGE_CHILDREN },
    },
  },
  page: {
    section: "Страницы",
    root: {
      seoTitle: { tab: "Для поиска", field: "Заголовок страницы в поиске" },
      seoDescription: { tab: "Для поиска", field: "Описание страницы в поиске" },
      hero: { tab: "Шапка", children: { ...SECTION_COPY, image: { field: "Фон шапки", children: IMAGE_CHILDREN }, primaryCta: { field: "Основная кнопка", children: CTA }, secondaryCta: { field: "Вторая кнопка", children: CTA }, cta: { field: "Кнопка", children: CTA }, metricLabel: { field: "Подпись метрики" }, metricText: { field: "Текст метрики" } } },
      directions: { tab: "Направления", children: SECTION_COPY },
      expertise: { tab: "Экспертиза", children: { ...SECTION_COPY, image: { field: "Изображение экспертизы", children: IMAGE_CHILDREN }, cta: { field: "Кнопка экспертизы", children: CTA } } },
      branding: { tab: "Брендинг", children: { ...SECTION_COPY, cta: { field: "Кнопка брендирования", children: CTA }, beforeCaption: { field: "Подпись сравнения до" }, afterCaption: { field: "Подпись сравнения после" }, beforeImage: { field: "Фото до брендирования", children: IMAGE_CHILDREN }, afterImage: { field: "Фото после брендирования", children: IMAGE_CHILDREN } } },
      shopCampaign: {
        tab: "Кампания магазина",
        children: { ...SECTION_COPY, image: { field: "Картинка кампании", children: IMAGE_CHILDREN }, frames: { field: "Кадры кампании", children: IMAGE_CHILDREN }, cta: { field: "Кнопка кампании", children: CTA } },
      },
      wheelsIntro: { tab: "Ввод дисков", children: { ...SECTION_COPY, kicker: { field: "Kicker" } } },
      orderSteps: {
        tab: "Шаги заказа",
        itemLabelKey: "title",
        children: { title: { field: "Заголовок" }, description: { field: "Текст" } },
      },
      categoryCarousel: {
        tab: "Карусель категорий",
        itemLabelKey: "title",
        children: {
          kicker: { field: "Надзаголовок" },
          title: { field: "Заголовок" },
          action: { field: "Действие" },
          href: { field: "Ссылка" },
          alt: { field: "Подпись" },
          desktopImage: { field: "Фото десктоп", children: IMAGE_CHILDREN },
          mobileImage: { field: "Фото мобильное", children: IMAGE_CHILDREN },
        },
      },
      vehicles: {
        tab: "Слайды техники",
        children: {
          ...SECTION_COPY,
          cta: { field: "Кнопка", children: CTA },
          slides: {
            itemLabelKey: "title",
            children: { title: { field: "Заголовок" }, alt: { field: "Подпись" }, image: { field: "Фото", children: IMAGE_CHILDREN } },
          },
        },
      },
      documents: { tab: "Документы", children: DOCUMENT },
      siteProfile: {
        tab: "Подвал сайта и мессенджеры",
        children: {
          phone: { field: "Телефон" },
          email: { field: "Email" },
          contactSurface: { field: "Заявки на сайте" },
          address: { field: "Адрес" },
          legalSummary: { field: "Краткое описание реквизитов" },
          priceNotice: { field: "Цены и наличие" },
          madeToOrderNotice: { field: "Товар под заказ" },
          requisites: {
            itemLabelKey: "label",
            children: {
              label: { field: "Подпись" },
              value: { field: "Значение" },
            },
          },
          channels: {
            itemLabelKey: "label",
            children: {
              label: { field: "Название" },
              href: { field: "Ссылка" },
              enabled: { field: "Показывать" },
            },
          },
        },
      },
    },
  },
  material: {
    section: "Материалы",
    root: {
      kind: { tab: "Карточка", field: "Тип" },
      title: { tab: "Карточка", field: "Заголовок" },
      slug: { tab: "Карточка", field: "Адрес" },
      excerpt: { tab: "Карточка", field: "Анонс" },
      seoTitle: { tab: "Для поиска", field: "Заголовок в поиске" },
      seoDescription: { tab: "Для поиска", field: "Описание в поиске" },
      body: { tab: "Карточка", field: "Текст" },
      imageConfigured: { tab: "Фото", field: "Системная обложка" },
      showInMenu: { tab: "Карточка", field: "Показывать в меню" },
      menuOrder: { tab: "Карточка", field: "Порядок в меню" },
      image: { tab: "Фото", field: "Главное фото", children: IMAGE_CHILDREN },
      gallery: { tab: "Фото", field: "Фото галереи", children: IMAGE_CHILDREN },
    },
  },
};

export function parseFieldPath(path: string): (string | number)[] {
  const parts: (string | number)[] = [];
  for (const match of path.matchAll(/([^[.\]]+)|\[(\d+)\]/g)) {
    if (match[1]) parts.push(match[1]);
    else parts.push(Number(match[2]));
  }
  return parts;
}

function documentTitle(entityType: StatusEntity, draft: unknown): string {
  if (draft == null || typeof draft !== "object") return "Документ";
  const record = draft as { id?: string; name?: string; title?: string };
  if (entityType === "page" && typeof record.id === "string") {
    return PAGE_LABELS[record.id as PageKey] ?? record.id;
  }
  if (typeof record.name === "string" && record.name.trim()) return record.name;
  if (typeof record.title === "string" && record.title.trim()) return record.title;
  return "Документ";
}

function readPath(draft: unknown, parts: (string | number)[]): unknown {
  let current = draft;
  for (const part of parts) {
    if (current == null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[String(part)];
  }
  return current;
}

export function isCataloguedField(entityType: StatusEntity, path: string): boolean {
  if (entityType === "page" && /^(hero|shopCampaign|expertise|branding)\.video(?:\.(?:assetId|focalByViewport|scaleByViewport))?$/.test(path)) return true;
  const catalog = CATALOGS[entityType];
  if (catalog == null) return false;
  let node: CatalogNode | undefined = { children: catalog.root };
  for (const part of parseFieldPath(path)) {
    if (typeof part === "number") continue;
    node = node?.children?.[part];
    if (node == null) return false;
  }
  return node.field != null || node.children != null;
}

export function locateField(entityType: StatusEntity, path: string, draft: unknown): FieldLocation {
  const catalog = CATALOGS[entityType];
  const fallback: FieldLocation = {
    section: catalog?.section ?? "Каталог",
    document: documentTitle(entityType, draft),
    tab: "Карточка",
    field: path,
  };
  if (catalog == null) return fallback;

  let node: CatalogNode | undefined = { children: catalog.root };
  let tab = "Карточка";
  let field = path;
  let itemLabel: string | undefined;
  const parts = parseFieldPath(path);
  const walked: (string | number)[] = [];

  for (const part of parts) {
    walked.push(part);
    if (typeof part === "number") {
      const parent = readPath(draft, walked.slice(0, -1));
      const item = Array.isArray(parent) ? parent[part] : undefined;
      if (item != null && typeof item === "object" && node?.itemLabelKey) {
        const label = (item as Record<string, unknown>)[node.itemLabelKey];
        if (typeof label === "string" && label.trim()) itemLabel = label;
      }
      continue;
    }
    node = node?.children?.[part];
    if (node == null) return fallback;
    if (node.tab) tab = node.tab;
    if (node.field) field = node.field;
  }

  return {
    section: catalog.section,
    document: documentTitle(entityType, draft),
    tab,
    field,
    itemLabel,
  };
}
