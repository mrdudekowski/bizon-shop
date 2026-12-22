import { shopCampaignFrames } from "./shopCampaignFrames";
import type {
  HomePageContent,
  HomeExpertiseContent,
  HomeBrandingContent,
  PageCta,
  PageShell,
  ShopCategorySlide,
  ShopCatalogCopy,
  ShopHomePageContent,
  ShopCatalogTile,
  ShopOrderStep,
  ShopVehicleSlide,
  StubMarketingPageContent,
  VideoBackground,
} from "./types";

export function pickText(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function retireSelectionHref(href: string): string {
  if (href === "/selection" || href.startsWith("/selection?") || href === "/#solutions" || href.endsWith("#solutions")) {
    return "/models";
  }
  return href;
}

export function pickCta(
  value: { label?: string | null; href?: string | null } | null | undefined,
  fallback: PageCta,
): PageCta {
  const requestedHref = pickText(value?.href, fallback.href);
  const href = retireSelectionHref(requestedHref);
  const requestedLabel = pickText(value?.label, fallback.label);
  const label = href !== requestedHref && /подбор|подобр/i.test(requestedLabel)
    ? fallback.label
    : requestedLabel;
  return {
    label,
    href,
  };
}

export function pickShell(
  value:
    | { eyebrow?: string | null; title?: string | null; lead?: string | null }
    | null
    | undefined,
  fallback: PageShell,
): PageShell {
  return {
    eyebrow: pickText(value?.eyebrow, fallback.eyebrow),
    title: pickText(value?.title, fallback.title),
    lead: pickText(value?.lead, fallback.lead),
  };
}

export function pickImageUrl(value: string | null | undefined, fallback: string): string | null {
  if (value === undefined) return fallback;
  if (value === null) return null;
  return value.trim() || null;
}

function focalField<Key extends string>(key: Key, value: number | undefined): Partial<Record<Key, number>> {
  const result: Partial<Record<Key, number>> = {};
  if (typeof value === "number") result[key] = value;
  return result;
}

type CtaPatch = Partial<PageCta> | undefined;

function safeVideo(value: VideoBackground | null | undefined): VideoBackground | undefined {
  if (!value || ![value.desktopUrl, value.compactUrl, value.posterUrl].every((url) => typeof url === "string" && url.trim())) return undefined;
  return value;
}

export function mergeHomeContent(
  defaults: HomePageContent,
  patch: {
    seoTitle?: string;
    seoDescription?: string;
    hero?: Partial<Omit<HomePageContent["hero"], "primaryCta" | "secondaryCta">> & {
      primaryCta?: CtaPatch;
      secondaryCta?: CtaPatch;
    };
    directions?: Partial<PageShell>;
    expertise?: Partial<Omit<HomeExpertiseContent, "cta">> & { cta?: CtaPatch };
    branding?: Partial<Omit<HomeBrandingContent, "cta">> & { cta?: CtaPatch };
    shopCampaign?: Partial<Omit<HomePageContent["shopCampaign"], "cta" | "frames">> & {
      cta?: CtaPatch;
      frames?: unknown;
    };
  },
): HomePageContent {
  return {
    key: "home",
    seoTitle: patch.seoTitle ?? defaults.seoTitle,
    seoDescription: patch.seoDescription ?? defaults.seoDescription,
    hero: {
      ...pickShell(patch.hero, defaults.hero),
      imageUrl: pickImageUrl(patch.hero?.imageUrl, defaults.hero.imageUrl),
      imageAlt: pickText(patch.hero?.imageAlt, defaults.hero.imageAlt),
      ...focalField("imageFocalX", patch.hero?.imageFocalX ?? defaults.hero.imageFocalX),
      ...focalField("imageFocalY", patch.hero?.imageFocalY ?? defaults.hero.imageFocalY),
      ...(patch.hero?.imageFocalByViewport ? { imageFocalByViewport: patch.hero.imageFocalByViewport } : {}),
      ...(safeVideo(patch.hero?.video) ? { video: safeVideo(patch.hero?.video) } : {}),
      primaryCta: pickCta(patch.hero?.primaryCta, defaults.hero.primaryCta),
      secondaryCta: pickCta(patch.hero?.secondaryCta, defaults.hero.secondaryCta),
      metricLabel: pickText(patch.hero?.metricLabel, defaults.hero.metricLabel),
      metricText: pickText(patch.hero?.metricText, defaults.hero.metricText),
    },
    directions: pickShell(patch.directions, defaults.directions),
    expertise: {
      ...pickShell(patch.expertise, defaults.expertise),
      imageUrl: pickImageUrl(patch.expertise?.imageUrl, defaults.expertise.imageUrl),
      imageAlt: pickText(patch.expertise?.imageAlt, defaults.expertise.imageAlt),
      ...focalField("imageFocalX", patch.expertise?.imageFocalX ?? defaults.expertise.imageFocalX),
      ...focalField("imageFocalY", patch.expertise?.imageFocalY ?? defaults.expertise.imageFocalY),
      ...(patch.expertise?.imageFocalByViewport ? { imageFocalByViewport: patch.expertise.imageFocalByViewport } : {}),
      ...(safeVideo(patch.expertise?.video) ? { video: safeVideo(patch.expertise.video) } : {}),
      cta: pickCta(patch.expertise?.cta, defaults.expertise.cta),
    },
    branding: {
      ...pickShell(patch.branding, defaults.branding),
      ...(safeVideo(patch.branding?.video) ? { video: safeVideo(patch.branding.video) } : {}),
      cta: pickCta(patch.branding?.cta, defaults.branding.cta),
      beforeCaption: pickText(patch.branding?.beforeCaption, defaults.branding.beforeCaption),
      afterCaption: pickText(patch.branding?.afterCaption, defaults.branding.afterCaption),
      beforeImageUrl: pickImageUrl(patch.branding?.beforeImageUrl, defaults.branding.beforeImageUrl),
      beforeImageAlt: pickText(patch.branding?.beforeImageAlt, defaults.branding.beforeImageAlt),
      ...focalField("beforeImageFocalX", patch.branding?.beforeImageFocalX ?? defaults.branding.beforeImageFocalX),
      ...focalField("beforeImageFocalY", patch.branding?.beforeImageFocalY ?? defaults.branding.beforeImageFocalY),
      ...(patch.branding?.beforeImageFocalByViewport ? { beforeImageFocalByViewport: patch.branding.beforeImageFocalByViewport } : {}),
      afterImageUrl: pickImageUrl(patch.branding?.afterImageUrl, defaults.branding.afterImageUrl),
      afterImageAlt: pickText(patch.branding?.afterImageAlt, defaults.branding.afterImageAlt),
      ...focalField("afterImageFocalX", patch.branding?.afterImageFocalX ?? defaults.branding.afterImageFocalX),
      ...focalField("afterImageFocalY", patch.branding?.afterImageFocalY ?? defaults.branding.afterImageFocalY),
      ...(patch.branding?.afterImageFocalByViewport ? { afterImageFocalByViewport: patch.branding.afterImageFocalByViewport } : {}),
    },
    shopCampaign: {
      ...pickShell(patch.shopCampaign, defaults.shopCampaign),
      imageUrl: pickImageUrl(patch.shopCampaign?.imageUrl, defaults.shopCampaign.imageUrl),
      imageAlt: pickText(patch.shopCampaign?.imageAlt, defaults.shopCampaign.imageAlt),
      ...focalField("imageFocalX", patch.shopCampaign?.imageFocalX ?? defaults.shopCampaign.imageFocalX),
      ...focalField("imageFocalY", patch.shopCampaign?.imageFocalY ?? defaults.shopCampaign.imageFocalY),
      ...(patch.shopCampaign?.imageFocalByViewport ? { imageFocalByViewport: patch.shopCampaign.imageFocalByViewport } : {}),
      ...(safeVideo(patch.shopCampaign?.video) ? { video: safeVideo(patch.shopCampaign.video) } : {}),
      frames: shopCampaignFrames({ frames: patch.shopCampaign?.frames ?? defaults.shopCampaign.frames }),
      cta: pickCta(patch.shopCampaign?.cta, defaults.shopCampaign.cta),
    },
  };
}

export function mergeShopHomeContent(
  defaults: ShopHomePageContent,
  patch: {
    seoTitle?: string;
    seoDescription?: string;
    hero?: Partial<Omit<ShopHomePageContent["hero"], "cta">> & { cta?: CtaPatch };
    wheelsIntro?: Partial<ShopHomePageContent["wheelsIntro"]>;
    homeCarousel?: Partial<ShopHomePageContent["homeCarousel"]>;
    orderSteps?: ShopOrderStep[];
    categoryCarousel?: ShopCategorySlide[];
    catalog?: {
      copy?: Partial<ShopCatalogCopy>;
      tiles?: ShopCatalogTile[];
    };
    vehicles?: Partial<Omit<ShopHomePageContent["vehicles"], "cta" | "slides">> & {
      cta?: CtaPatch;
      slides?: ShopVehicleSlide[];
    };
  },
): ShopHomePageContent {
  return {
    key: "shop-home",
    seoTitle: patch.seoTitle ?? defaults.seoTitle,
    seoDescription: patch.seoDescription ?? defaults.seoDescription,
    hero: {
      ...pickShell(patch.hero, defaults.hero),
      imageUrl: pickImageUrl(patch.hero?.imageUrl, defaults.hero.imageUrl),
      imageAlt: pickText(patch.hero?.imageAlt, defaults.hero.imageAlt),
      ...(safeVideo(patch.hero?.video) ? { video: safeVideo(patch.hero.video) } : {}),
      cta: pickCta(patch.hero?.cta, defaults.hero.cta),
    },
    wheelsIntro: {
      ...pickShell(patch.wheelsIntro, defaults.wheelsIntro),
      kicker: pickText(patch.wheelsIntro?.kicker, defaults.wheelsIntro.kicker),
    },
    homeCarousel: {
      diskCaption: pickText(patch.homeCarousel?.diskCaption, defaults.homeCarousel.diskCaption),
    },
    orderSteps: patch.orderSteps ?? defaults.orderSteps,
    categoryCarousel: patch.categoryCarousel ?? defaults.categoryCarousel,
    catalog: {
      copy: {
        eyebrow: pickText(patch.catalog?.copy?.eyebrow, defaults.catalog.copy.eyebrow),
        title: pickText(patch.catalog?.copy?.title, defaults.catalog.copy.title),
        lead: pickText(patch.catalog?.copy?.lead, defaults.catalog.copy.lead),
        sectionTitle: pickText(patch.catalog?.copy?.sectionTitle, defaults.catalog.copy.sectionTitle),
      },
      tiles: patch.catalog?.tiles ?? defaults.catalog.tiles,
    },
    vehicles: {
      ...pickShell(patch.vehicles, defaults.vehicles),
      cta: pickCta(patch.vehicles?.cta, defaults.vehicles.cta),
      slides: patch.vehicles?.slides ?? defaults.vehicles.slides,
    },
    preferredWheelSlugs: defaults.preferredWheelSlugs,
  };
}

export function mergeStubContent(
  defaults: StubMarketingPageContent,
  patch: Partial<{
    seoTitle: string;
    seoDescription: string;
    hero: Partial<StubMarketingPageContent["hero"]>;
  }>,
): StubMarketingPageContent {
  return {
    key: defaults.key,
    seoTitle: patch.seoTitle ?? defaults.seoTitle,
    seoDescription: patch.seoDescription ?? defaults.seoDescription,
    hero: {
      ...pickShell(patch.hero, defaults.hero),
      imageUrl: pickImageUrl(patch.hero?.imageUrl, defaults.hero.imageUrl),
      imageAlt: pickText(patch.hero?.imageAlt, defaults.hero.imageAlt),
    },
  };
}
