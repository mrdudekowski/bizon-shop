import {
  articlePublishBlockers,
  shopProductPublishBlockers,
  tireDirectionPublishBlockers,
  tireModelPublishBlockers,
  wheelModelPublishBlockers,
  wheelTypePublishBlockers,
} from "@/admin/domain/publishRules";
import { isValidSlug, slugifyTitle } from "@/admin/domain/slug";
import { emptyArticleBody } from "@/admin/domain/articleBody";
import { canEditorPerform } from "@/admin/domain/editorPermissions";
import { PAGE_LABELS } from "@/admin/pages/pageLabels";
import { FOCAL_VIEWPORTS, isPageEntryDecisionTarget, PAGE_KEYS } from "@/admin/domain/types";
import type {
  AdminSession,
  AdminUser,
  ChangeSet,
  ChangeEntry,
  DocumentStatus,
  FocalViewport,
  ImagePlacement,
  MediaAsset,
  ShopCategoryDraft,
  ShopProductDraft,
  ShopSubcategoryDraft,
  TireDirection,
  TireDirectionDraft,
  TireModelDraft,
  TireModelListItem,
  TireModelRecord,
  WheelModelDraft,
  WheelTypeDraft,
  ArticleDraft,
  SeoCollection,
  SeoRow,
  SeoValues,
  TireIqCategoryDraft,
  PageCta,
  PageDraft,
  PageKey,
  PageSectionCopy,
  MediaListItem,
  MediaUsageRecord,
  OrderableCatalogEntity,
  EntityRecord,
  EditorCapability,
  StatusEntity,
  PublicationDraftRef,
} from "@/admin/domain/types";

import type { AdminClient, SiteDeployLookup, SiteDeployResult } from "./adminClient";
import { AdminClientError } from "./errors";
import { uploadSignedVideoParts } from "@/admin/media/videoUpload";
import { withPublishedSnapshotFallback } from "./publishedSnapshotAdmin";
import { ERROR_TEXT } from "./errorText";
import { actorSession, cancelOverlappingPacks, currentUser, recordEditorMutation, requirePermission } from "./applyChangeSet";
import {
  assertCanCancelChangeSet,
  assertCanPublishChangeSet,
  assertCanReturnChangeSet,
  assertCanSubmitChangeSet,
} from "@/admin/domain/changeSetTransitions";

export const LOCAL_STORAGE_KEY = "bizon.frontend-cms";

export type AdminStorage = {
  read(): string | null;
  write(value: string): void;
};

type StoreState = {
  session: AdminSession;
  directions: EntityRecord<TireDirectionDraft>[];
  assets: MediaAsset[];
  models: TireModelRecord[];
  wheelTypes: EntityRecord<WheelTypeDraft>[];
  wheelModels: EntityRecord<WheelModelDraft>[];
  shopCategories: EntityRecord<ShopCategoryDraft>[];
  shopSubcategories: ShopSubcategoryDraft[];
  shopProducts: EntityRecord<ShopProductDraft>[];
  pages: EntityRecord<PageDraft>[];
  materials: EntityRecord<ArticleDraft>[];
  tireIqCategories: EntityRecord<TireIqCategoryDraft>[];
  users: AdminUser[];
  changeSets: ChangeSet[];
};

function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function clampPlacement(placement: ImagePlacement): ImagePlacement {
  const focalByViewport = placement.focalByViewport === undefined
    ? undefined
    : Object.fromEntries(FOCAL_VIEWPORTS.flatMap((viewport) => {
      const point = placement.focalByViewport?.[viewport];
      return point == null ? [] : [[viewport, { x: clamp01(point.x), y: clamp01(point.y) }]];
    })) as NonNullable<ImagePlacement["focalByViewport"]>;
  const scaleByViewport = placement.scaleByViewport === undefined
    ? undefined
    : Object.fromEntries(FOCAL_VIEWPORTS.flatMap((viewport) => {
      const scale = placement.scaleByViewport?.[viewport];
      return scale == null ? [] : [[viewport, Number.isFinite(scale) ? Math.min(3, Math.max(1, scale)) : 1]];
    })) as NonNullable<ImagePlacement["scaleByViewport"]>;
  return {
    ...placement,
    focalX: clamp01(placement.focalX),
    focalY: clamp01(placement.focalY),
    ...(focalByViewport === undefined ? {} : { focalByViewport }),
    ...(scaleByViewport === undefined ? {} : { scaleByViewport }),
    crop: {
      x: clamp01(placement.crop.x),
      y: clamp01(placement.crop.y),
      width: clamp01(placement.crop.width),
      height: clamp01(placement.crop.height),
    },
  };
}

function looksLikePlacement(value: unknown): value is ImagePlacement {
  return (
    value != null &&
    typeof value === "object" &&
    "assetId" in value &&
    "focalX" in value &&
    "focalY" in value &&
    "crop" in value
  );
}

/** Clamp every ImagePlacement nested in a draft. */
function clampDeep<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => clampDeep(item)) as T;
  if (value != null && typeof value === "object") {
    if (looksLikePlacement(value)) return clampPlacement(value) as T;
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      out[key] = clampDeep(child);
    }
    return out as T;
  }
  return value;
}

function emptySection(): PageSectionCopy {
  return { eyebrow: "", title: "", lead: "" };
}

function emptyCta(): PageCta {
  return { label: "", href: "" };
}

function emptyPageDraft(key: PageKey): PageDraft {
  if (key === "home") {
    return {
      id: "home",
      seoTitle: "",
      seoDescription: "",
      hero: {
        ...emptySection(),
        primaryCta: emptyCta(),
        secondaryCta: emptyCta(),
        metricLabel: "",
        metricText: "",
      },
      directions: emptySection(),
      expertise: { ...emptySection(), image: null, cta: emptyCta() },
      branding: { ...emptySection(), cta: emptyCta(), beforeCaption: "", afterCaption: "", beforeImage: null, afterImage: null },
      shopCampaign: { ...emptySection(), cta: emptyCta() },
    };
  }
  if (key === "shop-home") {
    return {
      id: "shop-home",
      seoTitle: "",
      seoDescription: "",
      hero: { ...emptySection(), cta: emptyCta() },
      wheelsIntro: { ...emptySection(), kicker: "" },
      homeCarousel: { diskCaption: "Кованые диски, созданные под ваш автомобиль" },
      orderSteps: [],
      categoryCarousel: [],
      catalog: {
        copy: {
          eyebrow: "BIZON Shop",
          title: "Движение продолжается вне автомобиля",
          lead: "Категории BIZON Shop — диски отдельно, товары по направлениям.",
          sectionTitle: "Выберите направление",
        },
        tiles: [],
      },
      vehicles: { ...emptySection(), cta: emptyCta(), slides: [] },
    };
  }
  return {
    id: key,
    seoTitle: "",
    seoDescription: "",
    hero: emptySection(),
    documents: [],
    ...(key === "delivery" ? { recoveryCarousel: [] } : {}),
  };
}

function emptyDraft(id: string, name: string, slug: string, directionId: string): TireModelDraft {
  return {
    id,
    name,
    slug,
    directionId,
    gallery: [],
    advantages: [],
    documents: [],
    sizes: [],
    brand: "",
    descriptionShort: "",
    descriptionLong: "",
    treadType: "",
    selectionAxles: [],
    showInMenu: false,
    menuOrder: 0,
  };
}

function emptyDirectionDraft(id: string, name: string, slug: string): TireDirectionDraft {
  return {
    id,
    name,
    slug,
    description: "",
    shortDescription: "",
    sortOrder: 0,
    showInMenu: true,
  };
}

function wrapDirection(flat: { id: string; name: string; slug: string }): EntityRecord<TireDirectionDraft> {
  const draft = emptyDirectionDraft(flat.id, flat.name, flat.slug);
  return {
    id: flat.id,
    draft,
    savedDraft: draft,
    publishedSnapshot: null,
    hidden: false,
    slugLocked: false,
    lastSavedBy: null,
    lastPublishedBy: null,
  };
}

function emptyPage(key: PageKey): EntityRecord<PageDraft> {
  const draft = emptyPageDraft(key);
  return {
    id: key,
    draft,
    savedDraft: draft,
    publishedSnapshot: null,
    hidden: false,
    slugLocked: true,
    lastSavedBy: null,
    lastPublishedBy: null,
  };
}

function seed(): StoreState {
  return {
    session: { login: "admin", role: "admin", capabilities: [] },
    directions: [wrapDirection({ id: "dir-long-haul", name: "Магистральные", slug: "long-haul" })],
    assets: [],
    models: [],
    wheelTypes: [],
    wheelModels: [],
    shopCategories: [],
    shopSubcategories: [],
    shopProducts: [],
    pages: PAGE_KEYS.map(emptyPage),
    materials: [],
    tireIqCategories: [],
    users: [{ id: "user-admin", login: "admin", role: "admin", disabled: false, capabilities: [] }],
    changeSets: [],
  };
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function listStatus(record: { hidden: boolean; publishedSnapshot: unknown }): DocumentStatus {
  if (record.hidden) return "hidden";
  if (record.publishedSnapshot == null) return "draft";
  return "on_site";
}

function hasUnpublishedDraft(record: {
  publishedSnapshot: unknown;
  savedDraft: unknown;
}): boolean {
  return (
    record.publishedSnapshot != null &&
    record.savedDraft != null &&
    !sameJson(record.savedDraft, record.publishedSnapshot)
  );
}

function localSeoOverview(state: StoreState): SeoRow[] {
  const session = actorSession(state);
  const pages = canEditorPerform(session, "edit_site_pages");
  const catalog = canEditorPerform(session, "edit_catalog");
  if (!pages && !catalog) throw new AdminClientError("forbidden");

  const rows: SeoRow[] = [];
  function append(collection: SeoCollection, records: EntityRecord<SeoValues & { name?: string; title?: string }>[]) {
    for (const record of records) {
      const status = listStatus(record);
      const snapshot = record.publishedSnapshot;
      const stored = record.savedDraft ?? snapshot ?? record.draft;
      const name = collection === "pages" ? PAGE_LABELS[record.id as PageKey] : stored.name ?? stored.title;
      // Pages and Tire IQ can have legacy partial overlays. Catalog drafts replace the document.
      const base = collection === "pages" || collection === "materials" || collection === "tire-iq-categories" ? snapshot : null;
      const saved = {
        seoTitle: stored.seoTitle ?? base?.seoTitle ?? "",
        seoDescription: stored.seoDescription ?? base?.seoDescription ?? "",
      };
      const published = status === "on_site" && snapshot
        ? { seoTitle: snapshot.seoTitle ?? "", seoDescription: snapshot.seoDescription ?? "" }
        : null;
      rows.push({
        collection, id: record.id, name: name ?? record.id, status, saved, published,
        hasUnpublishedSeo: published !== null &&
          (saved.seoTitle !== published.seoTitle || saved.seoDescription !== published.seoDescription),
      });
    }
  }
  if (pages) {
    append("pages", state.pages);
    append("materials", state.materials);
    append("tire-iq-categories", state.tireIqCategories);
  }
  if (catalog) {
    append("tire-directions", state.directions);
    append("tire-models", state.models);
    append("wheel-types", state.wheelTypes);
    append("wheel-models", state.wheelModels);
    append("shop-categories", state.shopCategories);
    append("shop-products", state.shopProducts);
  }
  return rows;
}

function requireNamed<T extends { id: string }>(records: EntityRecord<T>[], id: string): EntityRecord<T> {
  const record = records.find((item) => item.id === id);
  if (record == null) throw new Error("not_found");
  return record;
}

function createNamed<T extends { id: string; slug: string; name?: string; title?: string }>(
  load: () => StoreState,
  save: (state: StoreState) => void,
  pick: (state: StoreState) => EntityRecord<T>[],
  name: string,
  build: (id: string, slug: string) => T,
  entityType: StatusEntity,
  permission: "create_catalog_structure" | "create_catalog_items" | "edit_site_pages",
): EntityRecord<T> {
  const state = load();
  requirePermission(state, permission);
  const slug = slugifyTitle(name);
  if (!isValidSlug(slug)) throw new AdminClientError("invalid_slug");
  const records = pick(state);
  if (records.some((item) => item.draft.slug === slug)) throw new AdminClientError("slug_taken");
  const id = crypto.randomUUID();
  const draft = build(id, slug);
  const record: EntityRecord<T> = {
    id,
    draft,
    savedDraft: null,
    publishedSnapshot: null,
    hidden: false,
    slugLocked: false,
    lastSavedBy: null,
    lastPublishedBy: null,
  };
  records.push(record);
  recordEditorMutation(state, {
    entityType,
    entityId: id,
    entityTitle: name.trim(),
    operation: "create",
    before: null,
    after: draft,
  });
  save(state);
  return record;
}

// Match the API for older Tire IQ editors that omit either field. An explicit "" clears it.
function tireIqSeo(input: SeoValues, previous: SeoValues = {}): SeoValues {
  return {
    seoTitle: input.seoTitle ?? previous.seoTitle,
    seoDescription: input.seoDescription ?? previous.seoDescription,
  };
}

function saveNamed<T extends { id: string; slug: string; name?: string; title?: string } & SeoValues>(
  load: () => StoreState,
  save: (state: StoreState) => void,
  pick: (state: StoreState) => EntityRecord<T>[],
  id: string,
  draft: T,
  entityType: StatusEntity,
  permission: "edit_catalog" | "edit_site_pages" = "edit_catalog",
): EntityRecord<T> {
  const state = load();
  requirePermission(state, permission);
  const records = pick(state);
  const record = requireNamed(records, id);
  if (record.slugLocked && draft.slug !== record.draft.slug) throw new AdminClientError("invalid_slug");
  if (!isValidSlug(draft.slug)) throw new AdminClientError("invalid_slug");
  const taken = records.some(
    (item) => item.id !== id && (item.draft.slug === draft.slug || item.savedDraft?.slug === draft.slug),
  );
  if (taken) throw new AdminClientError("slug_taken");
  const before = record.savedDraft ?? record.publishedSnapshot;
  const next = clampDeep({ ...draft, id, ...(entityType === "material" && tireIqSeo(draft, record.draft)) });
  record.draft = next;
  record.savedDraft = next;
  record.lastSavedBy = state.session.login;
  recordEditorMutation(state, {
    entityType,
    entityId: id,
    entityTitle: (typeof next.name === "string" && next.name) || (typeof next.title === "string" && next.title) || id,
    operation: record.publishedSnapshot == null && before == null ? "create" : "update",
    before,
    after: next,
  });
  save(state);
  return record;
}

function hideNamed<T extends { id: string }>(
  load: () => StoreState,
  save: (state: StoreState) => void,
  pick: (state: StoreState) => EntityRecord<T>[],
  id: string,
): EntityRecord<T> {
  const state = load();
  requirePermission(state, "hide");
  const record = requireNamed(pick(state), id);
  if (record.publishedSnapshot == null) throw new AdminClientError("publish_blocked");
  record.hidden = true;
  save(state);
  return record;
}

function unpublishNamed<T extends { id: string }>(
  load: () => StoreState,
  save: (state: StoreState) => void,
  pick: (state: StoreState) => EntityRecord<T>[],
  id: string,
): EntityRecord<T> {
  const state = load();
  requirePermission(state, "publish");
  const record = requireNamed(pick(state), id);
  record.savedDraft = record.draft;
  record.publishedSnapshot = null;
  record.hidden = false;
  record.slugLocked = false;
  record.lastSavedBy = state.session.login;
  save(state);
  return record;
}

function deleteNamed<T extends { id: string }>(
  load: () => StoreState,
  save: (state: StoreState) => void,
  pick: (state: StoreState) => EntityRecord<T>[],
  remove: (state: StoreState, id: string) => void,
  id: string,
  allowHiddenPublished = false,
): void {
  const state = load();
  requirePermission(state, "delete");
  const record = requireNamed(pick(state), id);
  if (record.publishedSnapshot != null && !(allowHiddenPublished && record.hidden)) {
    throw new AdminClientError("publish_blocked");
  }
  remove(state, id);
  save(state);
}

function recordUsesParent<T>(
  records: EntityRecord<T>[],
  parentId: string,
  readParentId: (draft: T) => string,
): boolean {
  return records.some((record) =>
    [record.draft, record.savedDraft, record.publishedSnapshot].some(
      (draft) => draft != null && readParentId(draft) === parentId,
    ),
  );
}

function publishNamed<T extends { id: string; slug: string }>(
  load: () => StoreState,
  save: (state: StoreState) => void,
  pick: (state: StoreState) => EntityRecord<T>[],
  id: string,
  blockers: (draft: T, state: StoreState) => unknown[],
  entityType: StatusEntity,
): EntityRecord<T> {
  const state = load();
  requirePermission(state, "publish");
  const record = requireNamed(pick(state), id);
  if (record.savedDraft == null || !sameJson(record.draft, record.savedDraft)) {
    throw new AdminClientError("unsaved");
  }
  if (blockers(record.savedDraft, state).length > 0) throw new AdminClientError("publish_blocked");
  record.publishedSnapshot = record.savedDraft;
  record.slugLocked = true;
  record.hidden = false;
  record.lastPublishedBy = state.session.login;
  cancelOverlappingPacks(state, entityType, id, new Date(), state.session.login);
  save(state);
  return record;
}

function recordsFor(state: StoreState, entityType: StatusEntity): EntityRecord<unknown>[] {
  switch (entityType) {
    case "tire-direction":
      return state.directions;
    case "tire-model":
      return state.models;
    case "wheel-type":
      return state.wheelTypes;
    case "wheel-model":
      return state.wheelModels;
    case "shop-category":
      return state.shopCategories;
    case "shop-product":
      return state.shopProducts;
    case "page":
      return state.pages;
    case "material":
      return state.materials;
  }
}

function changeSetBlockers(state: StoreState, entityType: StatusEntity, entityId: string): string[] {
  const record = recordsFor(state, entityType).find((item) => item.id === entityId);
  if (record?.savedDraft == null) return ["unsaved"];
  const draft = record.savedDraft;
  switch (entityType) {
    case "tire-model":
      return tireModelPublishBlockers(
        draft as TireModelDraft,
        state.directions.some((direction) => direction.id === (draft as TireModelDraft).directionId),
      );
    case "tire-direction":
      return tireDirectionPublishBlockers(draft as TireDirectionDraft);
    case "wheel-type":
      return wheelTypePublishBlockers(draft as WheelTypeDraft);
    case "wheel-model":
      return wheelModelPublishBlockers(
        draft as WheelModelDraft,
        state.wheelTypes.some((type) => type.id === (draft as WheelModelDraft).wheelTypeId),
      );
    case "shop-category":
      return wheelTypePublishBlockers(draft as ShopCategoryDraft);
    case "shop-product": {
      const product = draft as ShopProductDraft;
      const category = state.shopCategories.find((item) => item.id === product.categoryId);
      if (category?.publishedSnapshot == null || category.hidden) return ["direction"];
      return shopProductPublishBlockers(product, category != null);
    }
    case "material":
      return articlePublishBlockers(draft as ArticleDraft);
    case "page":
      return [];
  }
}

function publishRecord(state: StoreState, entityType: StatusEntity, entityId: string): void {
  const record = recordsFor(state, entityType).find((item) => item.id === entityId);
  if (record?.savedDraft == null) throw new AdminClientError("unsaved");
  record.publishedSnapshot = record.savedDraft;
  record.slugLocked = entityType !== "page";
  record.hidden = false;
  record.lastPublishedBy = state.session.login;
}

function restoreChangeEntry(state: StoreState, entry: ChangeEntry): void {
  const records = recordsFor(state, entry.entityType);
  const record = records.find((item) => item.id === entry.entityId);
  if (entry.operation === "create" && (record == null || record.publishedSnapshot == null)) {
    const filtered = records.filter((item) => item.id !== entry.entityId);
    switch (entry.entityType) {
      case "tire-direction":
        state.directions = filtered as StoreState["directions"];
        break;
      case "tire-model":
        state.models = filtered as StoreState["models"];
        break;
      case "wheel-type":
        state.wheelTypes = filtered as StoreState["wheelTypes"];
        break;
      case "wheel-model":
        state.wheelModels = filtered as StoreState["wheelModels"];
        break;
      case "shop-category":
        state.shopCategories = filtered as StoreState["shopCategories"];
        break;
      case "shop-product":
        state.shopProducts = filtered as StoreState["shopProducts"];
        break;
      case "material":
        state.materials = filtered as StoreState["materials"];
        break;
      case "page":
        break;
    }
    return;
  }
  if (record == null) return;
  const restored = entry.rollbackDraft ?? record.publishedSnapshot;
  if (restored == null) return;
  record.draft = clampDeep(restored) as typeof record.draft;
  record.savedDraft = clampDeep(restored) as typeof record.savedDraft;
}

type LocalMediaSource = { collection: string; entityId: string; snapshot: string; path: (string | number)[] };

function collectAssetUsage(state: StoreState): Map<string, MediaUsageRecord[]> {
  const byAsset = new Map<string, MediaUsageRecord[]>();
  const collectPaths = (value: unknown, path: (string | number)[] = []): { assetId: string; path: (string | number)[] }[] => {
    if (Array.isArray(value)) return value.flatMap((item, index) => collectPaths(item, [...path, index]));
    if (value == null || typeof value !== "object") return [];
    return Object.entries(value).flatMap(([key, child]) => {
      const nextPath = [...path, key];
      if (key === "assetId" && (typeof child === "string" || typeof child === "number") && String(child)) {
        return [{ assetId: String(child), path: nextPath }];
      }
      return collectPaths(child, nextPath);
    });
  };
  const collectionLabels: Record<string, { key: string; label: string }> = {
    directions: { key: "tires", label: "Шины" }, models: { key: "tires", label: "Шины" },
    wheelTypes: { key: "wheels", label: "Диски" }, wheelModels: { key: "wheels", label: "Диски" },
    shopCategories: { key: "shop", label: "Bizon Shop" }, shopProducts: { key: "shop", label: "Bizon Shop" },
    pages: { key: "site", label: "Сайт" }, materials: { key: "tire-iq", label: "Tire IQ" },
  };
  const pageLabels: Record<string, string> = { home: "Главная", "shop-home": "Главная Bizon Shop" };
  const add = (collection: string, entity: { id: string; hidden?: boolean; draft?: unknown }, snapshot: string, value: unknown, isPublished = false) => {
    const group = collectionLabels[collection] ?? { key: collection, label: collection };
    const recordValue = value as { name?: string; title?: string } | null;
    const pageKey = entity.id;
    const pageLabel = collection === "pages" ? pageLabels[pageKey] ?? pageKey : recordValue?.name ?? recordValue?.title ?? pageKey;
    for (const reference of collectPaths(value)) {
      const pathParts = reference.path.filter((part) => typeof part === "string") as string[];
      const normalized = pathParts.filter((part) => part !== "assetId");
      const placementKey = normalized.join(".") || "image";
      const placementLabel = normalized.length === 0
        ? "Изображение"
        : normalized.map((part) => ({ hero: "Hero", mainImage: "Основное фото", image: "Изображение", gallery: "Галерея", documents: "Документы", categoryCarousel: "Карусель", vehicles: "Транспорт", slides: "Слайды", shopCampaign: "Кампания Shop", beforeImage: "Фото до", afterImage: "Фото после" } as Record<string, string>)[part] ?? part).join(" → ");
      const source: LocalMediaSource = { collection, entityId: entity.id, snapshot, path: reference.path };
      const usage: MediaUsageRecord = {
        id: `local:${encodeURIComponent(JSON.stringify(source))}`,
        mediaId: reference.assetId,
        topLevelKey: group.key,
        topLevelLabel: group.label,
        pageKey,
        pageLabel,
        placementKey,
        placementLabel,
        state: isPublished ? (entity.hidden ? "hidden-not-rendered" : "published-visible") : "draft-unpublished",
        reviewRecommended: false,
        detachable: true,
        sourceKey: encodeURIComponent(JSON.stringify(source)),
      };
      byAsset.set(reference.assetId, [...(byAsset.get(reference.assetId) ?? []), usage]);
    }
  };
  const collections = ["directions", "models", "wheelTypes", "wheelModels", "shopCategories", "shopProducts", "pages", "materials"] as const;
  for (const collection of collections) {
    const records = state[collection] as unknown as { id: string; hidden?: boolean; draft: unknown; savedDraft?: unknown; publishedSnapshot?: unknown }[];
    for (const record of records) {
      add(collection, record, "draft", record.draft);
      if (record.savedDraft != null) add(collection, record, "savedDraft", record.savedDraft);
      if (record.publishedSnapshot != null) add(collection, record, "publishedSnapshot", record.publishedSnapshot, true);
    }
  }
  for (const pack of state.changeSets) {
    for (const reference of collectPaths(pack)) {
      const source: LocalMediaSource = { collection: "changeSets", entityId: pack.id, snapshot: "pack", path: reference.path };
      const usage: MediaUsageRecord = {
        id: `local:${encodeURIComponent(JSON.stringify(source))}`,
        mediaId: reference.assetId,
        topLevelKey: "change-sets",
        topLevelLabel: "Пакеты изменений",
        pageKey: pack.id,
        pageLabel: `Пакет изменений ${pack.id}`,
        placementKey: reference.path.map(String).filter((part) => part !== "assetId").join("."),
        placementLabel: "Несохранённое изменение",
        state: "draft-unpublished",
        reviewRecommended: false,
        detachable: true,
        sourceKey: encodeURIComponent(JSON.stringify(source)),
      };
      byAsset.set(reference.assetId, [...(byAsset.get(reference.assetId) ?? []), usage]);
    }
  }
  return byAsset;
}

const MEDIA_REFERENCE_FIELDS = new Set(["assetId", "replacementAssetId", "imageAssetId", "mediaId", "media_id", "featuredImageId"]);

function unlinkMediaReferences(value: unknown, id: string): unknown {
  if (Array.isArray(value)) return value.map((item) => unlinkMediaReferences(item, id));
  if (value == null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [
    key,
    MEDIA_REFERENCE_FIELDS.has(key) && child != null && String(child) === id
      ? null
      : unlinkMediaReferences(child, id),
  ]));
}

function isDirectionRecord(value: unknown): value is EntityRecord<TireDirectionDraft> {
  return value != null && typeof value === "object" && "draft" in value;
}

function withStubDocuments(page: EntityRecord<PageDraft>): EntityRecord<PageDraft> {
  const fill = (draft: PageDraft | null): PageDraft | null => {
    if (draft == null) return draft;
    if (draft.id === "home") {
      const sanitized = { ...draft } as PageDraft & { selectionEntry?: unknown; resume?: unknown };
      delete sanitized.selectionEntry;
      delete sanitized.resume;
      return sanitized;
    }
    if (draft.id === "shop-home") return draft;
    return { ...draft, documents: Array.isArray(draft.documents) ? draft.documents : [] };
  };
  return {
    ...page,
    draft: fill(page.draft) ?? page.draft,
    savedDraft: fill(page.savedDraft),
    publishedSnapshot: fill(page.publishedSnapshot),
  };
}

function isPageWithHero(value: unknown): value is EntityRecord<PageDraft> {
  if (value == null || typeof value !== "object" || !("draft" in value)) return false;
  const draft = (value as { draft: unknown }).draft;
  return draft != null && typeof draft === "object" && "hero" in draft;
}

function withCapabilities(session: AdminSession): AdminSession {
  return { ...session, capabilities: session.capabilities ?? [] };
}

function withUserCapabilities(user: AdminUser): AdminUser {
  return { ...user, capabilities: user.capabilities ?? [] };
}

function normalizeLoaded(parsed: Partial<StoreState>): StoreState {
  const initial = seed();
  const merged: StoreState = {
    ...initial,
    ...parsed,
    session: withCapabilities(parsed.session ?? initial.session),
    directions: initial.directions,
    pages: initial.pages,
    users: Array.isArray(parsed.users) ? parsed.users.map(withUserCapabilities) : initial.users,
    changeSets: Array.isArray(parsed.changeSets) ? parsed.changeSets : [],
  };

  if (Array.isArray(parsed.directions)) {
    merged.directions = parsed.directions.map((item) =>
      isDirectionRecord(item) ? item : wrapDirection(item as TireDirection),
    );
  }

  if (Array.isArray(parsed.pages)) {
    const byKey = new Map(
      parsed.pages
        .filter((page): page is EntityRecord<PageDraft> => page != null && typeof page === "object" && "id" in page)
        .map((page) => [page.id as PageKey, page]),
    );
    merged.pages = PAGE_KEYS.map((key) => {
      const existing = byKey.get(key);
      if (existing != null && isPageWithHero(existing)) return withStubDocuments(existing);
      return emptyPage(key);
    });
  }

  return merged;
}

export function createLocalAdminClient(storage: AdminStorage): AdminClient {
  let repairedNoticePending = false;

  function load(): StoreState {
    const raw = storage.read();
    if (raw == null) {
      const initial = seed();
      storage.write(JSON.stringify(initial));
      return initial;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<StoreState>;
      return normalizeLoaded(parsed);
    } catch {
      repairedNoticePending = true;
      const initial = seed();
      storage.write(JSON.stringify(initial));
      return initial;
    }
  }

  function save(state: StoreState): void {
    storage.write(JSON.stringify(state));
  }

  function requireModel(state: StoreState, id: string): TireModelRecord {
    const record = state.models.find((item) => item.id === id);
    if (record == null) throw new Error("not_found");
    return record;
  }

  function enabledAdmins(state: StoreState): AdminUser[] {
    return state.users.filter((user) => user.role === "admin" && !user.disabled);
  }

  return {
    async retrySiteDeploy(): Promise<SiteDeployResult> {
      throw new AdminClientError("site_deploy_not_configured");
    },
    async getSiteDeployStatus() {
      return { status: "not_configured" };
    },
    async changeDocumentStatus(entity, id, status) {
      if (entity === "page") {
        if (status === "on_site") return this.publishPage(id as PageKey);
        const state = load();
        requirePermission(state, status === "hidden" ? "hide" : "publish");
        const record = requireNamed(state.pages, id);
        if (status === "hidden") {
          record.savedDraft = record.draft;
          record.hidden = true;
        } else {
          record.savedDraft = record.draft;
          record.publishedSnapshot = null;
          record.hidden = false;
          record.slugLocked = false;
        }
        record.lastSavedBy = state.session.login;
        save(state);
        return record;
      }

      if (entity === "tire-direction") {
        if (status === "on_site") return this.publishTireDirection(id);
        if (status === "hidden") {
          const current = await this.getTireDirection(id);
          await this.saveTireDirection(id, current.draft);
          return this.hideTireDirection(id);
        }
        return unpublishNamed(load, save, (state) => state.directions, id);
      }
      if (entity === "tire-model") {
        if (status === "on_site") return this.publishTireModel(id);
        if (status === "hidden") {
          const current = await this.getTireModel(id);
          await this.saveTireModel(id, current.draft);
          return this.hideTireModel(id);
        }
        return unpublishNamed(load, save, (state) => state.models, id);
      }
      if (entity === "wheel-type") {
        if (status === "on_site") return this.publishWheelType(id);
        if (status === "hidden") {
          const current = await this.getWheelType(id);
          await this.saveWheelType(id, current.draft);
          return this.hideWheelType(id);
        }
        return unpublishNamed(load, save, (state) => state.wheelTypes, id);
      }
      if (entity === "wheel-model") {
        if (status === "on_site") return this.publishWheelModel(id);
        if (status === "hidden") {
          const current = await this.getWheelModel(id);
          await this.saveWheelModel(id, current.draft);
          return this.hideWheelModel(id);
        }
        return unpublishNamed(load, save, (state) => state.wheelModels, id);
      }
      if (entity === "shop-category") {
        const state = load();
        if (status !== "on_site" && state.shopProducts.some((product) => product.publishedSnapshot?.categoryId === id && !product.hidden)) {
          throw new AdminClientError("category_has_published_products");
        }
        if (status === "on_site") return this.publishShopCategory(id);
        if (status === "hidden") {
          const current = await this.getShopCategory(id);
          await this.saveShopCategory(id, current.draft);
          return this.hideShopCategory(id);
        }
        return unpublishNamed(load, save, (state) => state.shopCategories, id);
      }
      if (entity === "shop-product") {
        if (status === "on_site") return this.publishShopProduct(id);
        if (status === "hidden") {
          const current = await this.getShopProduct(id);
          await this.saveShopProduct(id, current.draft);
          return this.hideShopProduct(id);
        }
        return unpublishNamed(load, save, (state) => state.shopProducts, id);
      }
      if (entity === "material") {
        if (status === "on_site") return this.publishMaterial(id);
        if (status === "hidden") {
          const current = await this.getMaterial(id);
          await this.saveMaterial(id, current.draft);
          return this.hideMaterial(id);
        }
        return unpublishNamed(load, save, (state) => state.materials, id);
      }
      throw new AdminClientError("publish_blocked");
    },

    async getSession() {
      return actorSession(load());
    },

    async getSeoOverview() {
      return localSeoOverview(load());
    },

    async getSeoBuildReport() {
      if (actorSession(load()).role !== "admin") throw new AdminClientError("forbidden");
      return { status: "unavailable" };
    },

    async login() {
      throw new AdminClientError("unauthorized");
    },

    async logout() {
      return;
    },

    async listTireDirections() {
      return load().directions
        .slice()
        .sort((a, b) => (a.draft.sortOrder ?? 0) - (b.draft.sortOrder ?? 0) || a.draft.name.localeCompare(b.draft.name, "ru"))
        .map((record) => ({
          id: record.id,
          name: record.draft.name,
          slug: record.draft.slug,
          status: listStatus(record),
          hasUnpublishedDraft: hasUnpublishedDraft(record),
          imageAssetId: record.draft.mainImage?.assetId ?? null,
        }));
    },

    async createTireDirection(input) {
      return createNamed(
        load,
        save,
        (state) => state.directions,
        input.name,
        (id, slug) => emptyDirectionDraft(id, input.name.trim(), slug),
        "tire-direction",
        "create_catalog_structure",
      );
    },

    async getTireDirection(id) {
      return requireNamed(load().directions, id);
    },

    async saveTireDirection(id, draft) {
      return saveNamed(load, save, (state) => state.directions, id, draft, "tire-direction");
    },

    async publishTireDirection(id) {
      return publishNamed(load, save, (state) => state.directions, id, tireDirectionPublishBlockers, "tire-direction");
    },

    async hideTireDirection(id) {
      return hideNamed(load, save, (state) => state.directions, id);
    },

    async deleteTireDirection(id) {
      const state = load();
      if (recordUsesParent(state.models, id, (model) => model.directionId)) {
        throw new AdminClientError("publish_blocked");
      }
      deleteNamed(
        load,
        save,
        (state) => state.directions,
        (state, directionId) => {
          state.directions = state.directions.filter((item) => item.id !== directionId);
        },
        id,
      );
    },

    async createAsset(file) {
      const state = load();
      const id = crypto.randomUUID();
      state.assets.push({
        id,
        name: file.name,
        mimeType: file.mimeType,
        dataUrl: file.dataUrl ?? "",
      });
      save(state);
      return { id };
    },

    async uploadVideo(file, onProgress, onStatus, signal) {
      if (signal?.aborted) throw new DOMException("Upload cancelled", "AbortError");
      onProgress(file.size, file.size);
      const asset = await this.createAsset({ name: file.name, mimeType: "video/mp4", dataUrl: "" });
      onStatus("ready");
      return asset;
    },

    async replaceAsset(id, file) {
      const state = load();
      const current = state.assets.find((asset) => asset.id === id);
      if (!current) throw new AdminClientError("publish_blocked");
      const replacementAssetId = crypto.randomUUID();
      state.assets.push({
        id: replacementAssetId,
        name: file.name,
        mimeType: file.mimeType,
        dataUrl: file.dataUrl ?? "",
      });
      save(state);
      return { id, replacementAssetId };
    },

    async cancelAssetReplacement() {},

    async listTireModels() {
      const state = load();
      return state.models
        .map((record): TireModelListItem => {
          const direction = state.directions.find((item) => item.id === record.draft.directionId);
          return {
            id: record.id,
            name: record.draft.name,
            directionId: record.draft.directionId,
            directionName: direction?.draft.name ?? "",
            sizeCount: record.draft.sizes.length,
            status: listStatus(record),
            hasUnpublishedDraft: hasUnpublishedDraft(record),
            imageAssetId: record.draft.mainImage?.assetId ?? null,
            menuOrder: record.draft.menuOrder ?? 0,
          };
        })
        .sort((a, b) => (a.menuOrder ?? 0) - (b.menuOrder ?? 0) || a.name.localeCompare(b.name, "ru"));
    },

    async getTireModel(id) {
      return requireModel(load(), id);
    },

    async createTireModel(input) {
      const state = load();
      requirePermission(state, "create_catalog_items");
      const slug = slugifyTitle(input.name);
      if (!isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      if (state.models.some((item) => item.draft.slug === slug || item.savedDraft?.slug === slug)) {
        throw new AdminClientError("slug_taken");
      }
      const id = crypto.randomUUID();
      const draft = emptyDraft(id, input.name.trim(), slug, input.directionId);
      const record: TireModelRecord = {
        id,
        draft,
        savedDraft: null,
        publishedSnapshot: null,
        hidden: false,
        slugLocked: false,
        lastSavedBy: null,
        lastPublishedBy: null,
      };
      state.models.push(record);
      recordEditorMutation(state, {
        entityType: "tire-model",
        entityId: id,
        entityTitle: draft.name,
        operation: "create",
        before: null,
        after: draft,
      });
      save(state);
      return record;
    },

    async saveTireModel(id, draft) {
      const state = load();
      requirePermission(state, "edit_catalog");
      const record = requireModel(state, id);
      if (record.slugLocked && draft.slug !== record.draft.slug) {
        throw new AdminClientError("invalid_slug");
      }
      if (!isValidSlug(draft.slug)) throw new AdminClientError("invalid_slug");
      const taken = state.models.some(
        (item) => item.id !== id && (item.savedDraft?.slug === draft.slug || item.draft.slug === draft.slug),
      );
      if (taken) throw new AdminClientError("slug_taken");
      const before = record.savedDraft ?? record.publishedSnapshot;
      const next = clampDeep({ ...draft, id });
      record.draft = next;
      record.savedDraft = next;
      record.lastSavedBy = state.session.login;
      recordEditorMutation(state, {
        entityType: "tire-model",
        entityId: id,
        entityTitle: next.name,
        operation: "update",
        before,
        after: next,
      });
      save(state);
      return record;
    },

    async publishTireModel(id) {
      const state = load();
      requirePermission(state, "publish");
      const record = requireModel(state, id);
      if (record.savedDraft == null || !sameJson(record.draft, record.savedDraft)) {
        throw new AdminClientError("unsaved");
      }
      const parentExists = state.directions.some((direction) => direction.id === record.savedDraft?.directionId);
      if (tireModelPublishBlockers(record.savedDraft, parentExists).length > 0) {
        throw new AdminClientError("publish_blocked");
      }
      record.publishedSnapshot = record.savedDraft;
      record.slugLocked = true;
      record.hidden = false;
      record.lastPublishedBy = state.session.login;
      cancelOverlappingPacks(state, "tire-model", id, new Date(), state.session.login);
      save(state);
      return record;
    },

    async hideTireModel(id) {
      const state = load();
      requirePermission(state, "hide");
      const record = requireModel(state, id);
      if (record.publishedSnapshot == null) throw new AdminClientError("publish_blocked");
      record.hidden = true;
      save(state);
      return record;
    },

    async deleteTireModel(id) {
      const state = load();
      requirePermission(state, "delete");
      const record = requireModel(state, id);
      if (record.publishedSnapshot != null && !record.hidden) throw new AdminClientError("publish_blocked");
      state.models = state.models.filter((item) => item.id !== id);
      save(state);
    },

    async listWheelTypes() {
      return load().wheelTypes;
    },

    async getWheelType(id: string) {
      return requireNamed(load().wheelTypes, id);
    },

    async createWheelType(input: { name: string }) {
      return createNamed(load, save, (state) => state.wheelTypes, input.name, (id, slug) => ({
        id,
        name: input.name.trim(),
        slug,
        description: "",
        shortDescription: "",
        sortOrder: 0,
        showInMenu: false,
      }), "wheel-type", "create_catalog_structure");
    },

    async saveWheelType(id: string, draft: WheelTypeDraft) {
      return saveNamed(load, save, (state) => state.wheelTypes, id, draft, "wheel-type");
    },

    async publishWheelType(id: string) {
      return publishNamed(load, save, (state) => state.wheelTypes, id, wheelTypePublishBlockers, "wheel-type");
    },

    async hideWheelType(id: string) {
      return hideNamed(load, save, (state) => state.wheelTypes, id);
    },

    async deleteWheelType(id: string) {
      const state = load();
      if (recordUsesParent(state.wheelModels, id, (model) => model.wheelTypeId)) {
        throw new AdminClientError("publish_blocked");
      }
      deleteNamed(
        load,
        save,
        (state) => state.wheelTypes,
        (state, typeId) => {
          state.wheelTypes = state.wheelTypes.filter((item) => item.id !== typeId);
        },
        id,
      );
    },

    async listWheelModels() {
      const state = load();
      return state.wheelModels
        .map((record) => ({
          id: record.id,
          name: record.draft.name,
          wheelTypeId: record.draft.wheelTypeId,
          imageAssetId: record.draft.mainImage?.assetId ?? null,
          typeName: state.wheelTypes.find((item) => item.id === record.draft.wheelTypeId)?.draft.name ?? "",
          status: listStatus(record),
          hasUnpublishedDraft: hasUnpublishedDraft(record),
          menuOrder: record.draft.menuOrder ?? 0,
        }))
        .sort((a, b) => (a.menuOrder ?? 0) - (b.menuOrder ?? 0) || a.name.localeCompare(b.name, "ru"));
    },

    async createWheelModel(input: { name: string; wheelTypeId: string }) {
      return createNamed(load, save, (state) => state.wheelModels, input.name, (id, slug) => ({
        id,
        name: input.name.trim(),
        slug,
        wheelTypeId: input.wheelTypeId,
        series: "",
        material: "",
        constructionMethod: "",
        fitmentNotes: "",
        descriptionShort: "",
        descriptionLong: "",
        gallery: [],
        documents: [],
        showInMenu: false,
        menuOrder: 0,
        variants: [],
      }), "wheel-model", "create_catalog_items");
    },

    async getWheelModel(id: string) {
      return requireNamed(load().wheelModels, id);
    },

    async saveWheelModel(id: string, draft: WheelModelDraft) {
      return saveNamed(load, save, (state) => state.wheelModels, id, draft, "wheel-model");
    },

    async publishWheelModel(id: string) {
      return publishNamed(load, save, (state) => state.wheelModels, id, (draft, state) =>
        wheelModelPublishBlockers(draft, state.wheelTypes.some((type) => type.id === draft.wheelTypeId)),
      "wheel-model");
    },

    async hideWheelModel(id: string) {
      return hideNamed(load, save, (state) => state.wheelModels, id);
    },

    async deleteWheelModel(id: string) {
      deleteNamed(
        load,
        save,
        (state) => state.wheelModels,
        (state, modelId) => {
          state.wheelModels = state.wheelModels.filter((item) => item.id !== modelId);
        },
        id,
        true,
      );
    },

    async listShopCategories() {
      return load().shopCategories
        .slice()
        .sort((a, b) => (a.draft.sortOrder ?? 0) - (b.draft.sortOrder ?? 0) || a.draft.name.localeCompare(b.draft.name, "ru"));
    },

    async getShopCategory(id: string) {
      return requireNamed(load().shopCategories, id);
    },

    async createShopCategory(input: { name: string }) {
      return createNamed(load, save, (state) => state.shopCategories, input.name, (id, slug) => ({
        id,
        name: input.name.trim(),
        slug,
        description: "",
        carousel: [],
        sortOrder: 0,
        showInMenu: false,
      }), "shop-category", "create_catalog_structure");
    },

    async saveShopCategory(id: string, draft: ShopCategoryDraft) {
      return saveNamed(load, save, (state) => state.shopCategories, id, draft, "shop-category");
    },

    async publishShopCategory(id: string) {
      return publishNamed(load, save, (state) => state.shopCategories, id, wheelTypePublishBlockers, "shop-category");
    },

    async hideShopCategory(id: string) {
      const state = load();
      if (state.shopProducts.some((product) => product.publishedSnapshot?.categoryId === id && !product.hidden)) {
        throw new AdminClientError("category_has_published_products");
      }
      return hideNamed(load, save, (state) => state.shopCategories, id);
    },

    async deleteShopCategory(id: string) {
      const state = load();
      if (recordUsesParent(state.shopProducts, id, (product) => product.categoryId)) {
        throw new AdminClientError("publish_blocked");
      }
      deleteNamed(
        load,
        save,
        (state) => state.shopCategories,
        (state, categoryId) => {
          state.shopCategories = state.shopCategories.filter((item) => item.id !== categoryId);
        },
        id,
      );
    },

    async listShopSubcategories(categoryId: string) {
      return load().shopSubcategories
        .filter((item) => item.categoryId === categoryId)
        .sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name, "ru"));
    },

    async createShopSubcategory(input: { categoryId: string; name: string; slug: string }) {
      const state = load();
      requirePermission(state, "create_catalog_structure");
      if (!state.shopCategories.some((item) => item.id === input.categoryId)) throw new Error("not_found");
      if (!input.name.trim() || !isValidSlug(input.slug)) throw new AdminClientError("invalid_slug");
      if (state.shopSubcategories.some((item) => item.categoryId === input.categoryId && (
        item.slug.toLocaleLowerCase("ru-RU") === input.slug.trim().toLocaleLowerCase("ru-RU") ||
        item.name.toLocaleLowerCase("ru-RU") === input.name.trim().toLocaleLowerCase("ru-RU")
      ))) {
        throw new AdminClientError("slug_taken");
      }
      const subcategory = { id: crypto.randomUUID(), categoryId: input.categoryId, name: input.name.trim(), slug: input.slug, sortOrder: state.shopSubcategories.filter((item) => item.categoryId === input.categoryId).length };
      state.shopSubcategories.push(subcategory);
      save(state);
      return subcategory;
    },

    async saveShopSubcategory(id: string, input: { name: string; slug: string }) {
      const state = load();
      requirePermission(state, "create_catalog_structure");
      const item = state.shopSubcategories.find((subcategory) => subcategory.id === id);
      if (!item) throw new Error("not_found");
      if (!input.name.trim() || !isValidSlug(input.slug)) throw new AdminClientError("invalid_slug");
      if (state.shopSubcategories.some((subcategory) => subcategory.id !== id && subcategory.categoryId === item.categoryId && (
        subcategory.slug.toLocaleLowerCase("ru-RU") === input.slug.trim().toLocaleLowerCase("ru-RU") ||
        subcategory.name.toLocaleLowerCase("ru-RU") === input.name.trim().toLocaleLowerCase("ru-RU")
      ))) {
        throw new AdminClientError("slug_taken");
      }
      item.name = input.name.trim();
      item.slug = input.slug;
      save(state);
      return item;
    },

    async deleteShopSubcategory(id: string) {
      const state = load();
      requirePermission(state, "delete");
      if (recordUsesParent(state.shopProducts, id, (product) => product.subcategoryId ?? "")) {
        throw new AdminClientError("publish_blocked");
      }
      state.shopSubcategories = state.shopSubcategories.filter((item) => item.id !== id);
      save(state);
    },

    async listShopProducts() {
      const state = load();
      return state.shopProducts
        .map((record) => {
          const visibleCategoryId = record.publishedSnapshot?.categoryId ?? record.draft.categoryId;
          const category = state.shopCategories.find((item) => item.id === visibleCategoryId);
          const categoryPublished = category?.publishedSnapshot != null && !category.hidden;
          const savedStatus = listStatus(record);
          return {
            id: record.id,
            name: record.draft.name,
            categoryId: record.draft.categoryId,
            imageAssetId: record.draft.mainImage?.assetId ?? null,
            subcategoryId: record.draft.subcategoryId,
            categoryName: state.shopCategories.find((item) => item.id === record.draft.categoryId)?.draft.name ?? "",
            categoryPublished,
            isPublished: record.publishedSnapshot != null && !record.hidden,
            status: savedStatus === "on_site" && !categoryPublished ? "draft" : savedStatus,
            hasUnpublishedDraft: hasUnpublishedDraft(record),
            sortOrder: record.draft.sortOrder ?? 0,
          };
        })
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, "ru"));
    },

    async createShopProduct(input: { name: string; categoryId: string }) {
      return createNamed(load, save, (state) => state.shopProducts, input.name, (id, slug) => ({
        id,
        name: input.name.trim(),
        slug,
        categoryId: input.categoryId,
        descriptionShort: "",
        descriptionLong: "",
        priceOnRequest: true,
        gallery: [],
        variants: [],
      }), "shop-product", "create_catalog_items");
    },

    async getShopProduct(id: string) {
      return requireNamed(load().shopProducts, id);
    },

    async saveShopProduct(id: string, draft: ShopProductDraft) {
      if (draft.subcategoryId) {
        const subcategory = load().shopSubcategories.find((item) => item.id === draft.subcategoryId);
        if (!subcategory || subcategory.categoryId !== draft.categoryId) throw new AdminClientError("publish_blocked");
      }
      return saveNamed(load, save, (state) => state.shopProducts, id, draft, "shop-product");
    },

    async publishShopProduct(id: string) {
      return publishNamed(load, save, (state) => state.shopProducts, id, (draft, state) => {
        const category = state.shopCategories.find((item) => item.id === draft.categoryId);
        if (category?.publishedSnapshot == null || category.hidden) throw new AdminClientError("category_not_published");
        return shopProductPublishBlockers(draft, category != null);
      }, "shop-product");
    },

    async hideShopProduct(id: string) {
      return hideNamed(load, save, (state) => state.shopProducts, id);
    },

    async deleteShopProduct(id: string) {
      deleteNamed(
        load,
        save,
        (state) => state.shopProducts,
        (state, productId) => {
          state.shopProducts = state.shopProducts.filter((item) => item.id !== productId);
        },
        id,
        true,
      );
    },

    async listPages() {
      return load().pages;
    },

    async getPage(key: PageKey) {
      return requireNamed(load().pages, key);
    },

    async savePage(key: PageKey, draft: PageDraft) {
      const state = load();
      requirePermission(state, "edit_site_pages");
      const record = requireNamed(state.pages, key);
      const before = record.savedDraft ?? record.publishedSnapshot;
      const kept = key === "contact" && draft.id === "contact" && record.draft.id === "contact" && draft.siteProfile && record.draft.siteProfile
        ? {
            ...draft,
            siteProfile: {
              ...draft.siteProfile,
              legalSummary: record.draft.siteProfile.legalSummary,
              requisites: record.draft.siteProfile.requisites,
            },
          }
        : draft;
      const next = clampDeep({ ...kept, id: key } as PageDraft);
      record.draft = next;
      record.savedDraft = next;
      record.lastSavedBy = state.session.login;
      recordEditorMutation(state, {
        entityType: "page",
        entityId: key,
        entityTitle: key,
        operation: "update",
        before,
        after: next,
      });
      save(state);
      return record;
    },

    async saveSiteProfileSlice(patch: {
      legalSummary?: string;
      requisites?: { id: string; label: string; value: string }[];
    }) {
      const state = load();
      const touchesLegal = patch.legalSummary !== undefined || patch.requisites !== undefined;
      if (!touchesLegal) throw new AdminClientError("publish_blocked");
      requirePermission(state, "edit_site_pages");
      const record = requireNamed(state.pages, "contact");
      if (record.draft.id !== "contact" || !record.draft.siteProfile) throw new AdminClientError("publish_blocked");
      const profile = {
        ...record.draft.siteProfile,
        ...(patch.legalSummary !== undefined ? { legalSummary: patch.legalSummary } : {}),
        ...(patch.requisites !== undefined ? { requisites: patch.requisites } : {}),
      };
      record.draft = { ...record.draft, siteProfile: profile };
      record.savedDraft = record.draft;
      if (record.publishedSnapshot?.id === "contact" && record.publishedSnapshot.siteProfile) {
        record.publishedSnapshot = {
          ...record.publishedSnapshot,
          siteProfile: {
            ...record.publishedSnapshot.siteProfile,
            ...(patch.legalSummary !== undefined ? { legalSummary: patch.legalSummary } : {}),
            ...(patch.requisites !== undefined ? { requisites: patch.requisites } : {}),
          },
        };
      }
      save(state);
      return record;
    },

    async publishPage(key: PageKey) {
      const state = load();
      requirePermission(state, "publish");
      const record = requireNamed(state.pages, key);
      if (record.savedDraft == null || !sameJson(record.draft, record.savedDraft)) {
        throw new AdminClientError("unsaved");
      }
      record.publishedSnapshot = record.savedDraft;
      record.lastPublishedBy = state.session.login;
      cancelOverlappingPacks(state, "page", key, new Date(), state.session.login);
      save(state);
      return record;
    },

    async resetPage(key: PageKey) {
      const state = load();
      requirePermission(state, "publish");
      const record = requireNamed(state.pages, key);
      record.publishedSnapshot = null;
      save(state);
      return record;
    },

    async listTireIqCategories() {
      return load().tireIqCategories
        .map((record) => ({ ...record.draft, status: listStatus(record), hasUnpublishedDraft: hasUnpublishedDraft(record) }))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "ru"));
    },

    async createTireIqCategory(input: { name: string; slug?: string; sortOrder?: number } & SeoValues) {
      const state = load();
      requirePermission(state, "edit_site_pages");
      const name = input.name.trim();
      const slug = input.slug?.trim() || slugifyTitle(name);
      if (!name || !isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      if (state.tireIqCategories.some((record) => record.draft.slug === slug)) throw new AdminClientError("slug_taken");
      const id = crypto.randomUUID();
      const draft: TireIqCategoryDraft = {
        id, name, slug, sortOrder: Math.trunc(input.sortOrder ?? 0), status: "draft", ...tireIqSeo(input),
      };
      const record: EntityRecord<TireIqCategoryDraft> = { id, draft, savedDraft: draft, publishedSnapshot: null, hidden: false, slugLocked: false, lastSavedBy: state.session.login, lastPublishedBy: null };
      state.tireIqCategories.push(record);
      save(state);
      return draft;
    },

    async saveTireIqCategory(id: string, draft: TireIqCategoryDraft) {
      const state = load();
      requirePermission(state, "edit_site_pages");
      const record = requireNamed(state.tireIqCategories, id);
      if (!draft.name.trim() || !isValidSlug(draft.slug)) throw new AdminClientError("invalid_slug");
      if (state.tireIqCategories.some((item) => item.id !== id && item.draft.slug === draft.slug)) throw new AdminClientError("slug_taken");
      record.draft = {
        ...draft, id, name: draft.name.trim(), sortOrder: Math.trunc(draft.sortOrder), ...tireIqSeo(draft, record.draft),
      };
      record.savedDraft = record.draft;
      record.lastSavedBy = state.session.login;
      save(state);
      return { ...record.draft, status: listStatus(record) };
    },

    async publishTireIqCategory(id: string) {
      const record = publishNamed(load, save, (state) => state.tireIqCategories, id, () => [], "material");
      return { ...record.draft, status: "on_site" as const };
    },

    async hideTireIqCategory(id: string) {
      const state = load();
      if (state.materials.some((article) => article.publishedSnapshot?.categoryId === id && !article.hidden)) throw new AdminClientError("publish_blocked");
      const record = hideNamed(load, save, (current) => current.tireIqCategories, id);
      return { ...record.draft, status: "hidden" as const };
    },

    async deleteTireIqCategory(id: string) {
      const state = load();
      if (recordUsesParent(state.materials, id, (article) => article.categoryId ?? "")) throw new AdminClientError("publish_blocked");
      deleteNamed(load, save, (current) => current.tireIqCategories, (current, categoryId) => {
        current.tireIqCategories = current.tireIqCategories.filter((item) => item.id !== categoryId);
      }, id);
    },

    async listMaterials() {
      return load().materials
        .map((record) => ({
          id: record.id,
          title: record.draft.title,
          kind: record.draft.kind,
          imageAssetId: record.draft.image?.assetId ?? null,
          status: listStatus(record),
          hasUnpublishedDraft: hasUnpublishedDraft(record),
          menuOrder: record.draft.menuOrder ?? 0,
          categoryId: record.draft.categoryId ?? null,
        }))
        .sort((a, b) => (a.menuOrder ?? 0) - (b.menuOrder ?? 0) || a.title.localeCompare(b.title, "ru"));
    },

    async getMaterial(id: string) {
      return requireNamed(load().materials, id);
    },

    async createMaterial(input: { title: string; kind: "article"; categoryId?: string | null }) {
      return createNamed(load, save, (state) => state.materials, input.title, (id, slug) => ({
        id,
        kind: input.kind,
        title: input.title.trim(),
        slug,
        excerpt: "",
        body: emptyArticleBody(),
        imageConfigured: false,
        gallery: [],
        showInMenu: false,
        menuOrder: 0,
        categoryId: input.categoryId ?? null,
        taxonomy: [],
      }), "material", "edit_site_pages");
    },

    async saveMaterial(id: string, draft: ArticleDraft) {
      return saveNamed(load, save, (state) => state.materials, id, draft, "material", "edit_site_pages");
    },

    async publishMaterial(id: string) {
      return publishNamed<ArticleDraft>(load, save, (state) => state.materials, id, (draft, state) => {
        const category = state.tireIqCategories.find((item) => item.id === draft.categoryId);
        if (category?.publishedSnapshot == null || category.hidden) throw new AdminClientError("category_not_published");
        return articlePublishBlockers(draft);
      }, "material");
    },

    async hideMaterial(id: string) {
      return hideNamed(load, save, (state) => state.materials, id);
    },

    async deleteMaterial(id: string) {
      deleteNamed(
        load,
        save,
        (state) => state.materials,
        (state, materialId) => {
          state.materials = state.materials.filter((item) => item.id !== materialId);
        },
        id,
      );
    },

    async listAssets() {
      const state = load();
      const usages = collectAssetUsage(state);
      return state.assets.map((asset): MediaListItem => {
        const assetUsages = usages.get(asset.id) ?? [];
        return {
          ...asset,
          usages: assetUsages,
          usedBy: assetUsages.map((usage) => `${usage.pageLabel} → ${usage.placementLabel}`),
        };
      });
    },

    async detachAssetUsage(assetId, usageId) {
      const state = load();
      requirePermission(state, "delete");
      if (!usageId.startsWith("local:")) throw new AdminClientError("conflict");
      let source: LocalMediaSource;
      try {
        source = JSON.parse(decodeURIComponent(usageId.slice("local:".length))) as LocalMediaSource;
      } catch {
        throw new AdminClientError("conflict");
      }
      const collection = state[source.collection as keyof StoreState];
      const record = Array.isArray(collection) ? collection.find((item) => item != null && typeof item === "object" && "id" in item && String(item.id) === source.entityId) : undefined;
      const root = source.snapshot === "pack"
        ? record
        : record != null && typeof record === "object" ? (record as Record<string, unknown>)[source.snapshot] : undefined;
      if (root == null || source.path.length === 0 || source.path[source.path.length - 1] !== "assetId") throw new AdminClientError("conflict");
      let parent: unknown = root;
      for (const part of source.path.slice(0, -1)) {
        if (parent == null || typeof parent !== "object") throw new AdminClientError("conflict");
        parent = (parent as Record<string | number, unknown>)[part];
      }
      if (parent == null || typeof parent !== "object" || String((parent as Record<string, unknown>).assetId) !== assetId) {
        throw new AdminClientError("conflict");
      }
      (parent as Record<string, unknown>).assetId = null;
      save(state);
    },

    async deleteAsset(id: string) {
      const state = load();
      const unlinked = unlinkMediaReferences(state, id) as StoreState;
      unlinked.assets = unlinked.assets.filter((asset) => asset.id !== id);
      save(unlinked);
    },

    async listMediaDeletionHistory() {
      const state = load();
      requirePermission(state, "manage_users");
      return [];
    },

    async resetUserPassword() {
      throw new AdminClientError("database_unavailable");
    },

    async listPasswordResetHistory() {
      requirePermission(load(), "manage_users");
      return [];
    },

    async listUsers() {
      requirePermission(load(), "manage_users");
      return load().users;
    },

    async createUser(input: { login: string; role: AdminUser["role"]; password: string; capabilities?: AdminUser["capabilities"] }) {
      requirePermission(load(), "manage_users");
      const login = input.login.trim();
      if (login.length === 0) throw new AdminClientError("invalid_slug");
      const state = load();
      if (state.users.some((user) => user.login === login)) throw new AdminClientError("slug_taken");
      const user: AdminUser = {
        id: crypto.randomUUID(),
        login,
        role: input.role,
        disabled: false,
        capabilities: input.role === "editor" ? input.capabilities ?? [] : [],
      };
      state.users.push(user);
      save(state);
      return user;
    },

    async disableUser(id: string) {
      const state = load();
      requirePermission(state, "manage_users");
      const user = state.users.find((item) => item.id === id);
      if (user == null) throw new Error("not_found");
      if (user.login === state.session.login) throw new AdminClientError("cannot_disable_self");
      if (user.role === "admin" && enabledAdmins(state).length <= 1) throw new AdminClientError("last_admin");
      user.disabled = true;
      save(state);
      return user;
    },

    async enableUser(id: string) {
      const state = load();
      requirePermission(state, "manage_users");
      const user = state.users.find((item) => item.id === id);
      if (!user) throw new AdminClientError("user_not_found");
      if (!user.disabled) throw new AdminClientError("conflict");
      user.disabled = false;
      save(state);
      return user;
    },

    async setUserRole(id: string, role: AdminUser["role"]) {
      const state = load();
      requirePermission(state, "manage_users");
      const user = state.users.find((item) => item.id === id);
      if (user == null) throw new Error("not_found");
      if (user.role === "admin" && role !== "admin" && !user.disabled && enabledAdmins(state).length <= 1) {
        throw new AdminClientError("last_admin");
      }
      user.role = role;
      if (role !== "editor") user.capabilities = [];
      save(state);
      return user;
    },

    async setUserCapabilities(userId, capabilities) {
      const state = load();
      requirePermission(state, "manage_users");
      const user = state.users.find((item) => item.id === userId);
      if (user == null) throw new Error("not_found");
      user.capabilities = user.role === "editor" ? [...new Set(capabilities)] : [];
      save(state);
      return user;
    },

    async listChangeSets(filter) {
      const state = load();
      const session = actorSession(state);
      let packs = state.changeSets;
      if (session.role !== "admin") {
        const user = currentUser(state);
        packs = packs.filter((pack) => pack.authorUserId === user.id);
      } else {
        requirePermission(state, "review_queue");
      }
      if (filter?.status) packs = packs.filter((pack) => pack.status === filter.status);
      if (filter?.authorUserId) packs = packs.filter((pack) => pack.authorUserId === filter.authorUserId);
      return packs.slice().sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    },

    async listPublicationDrafts() {
      const state = load();
      requirePermission(state, "review_queue");
      const drafts: PublicationDraftRef[] = [];
      const lockedEntities = new Set(state.changeSets
        .filter((pack) => pack.status === "open" || pack.status === "returned" || pack.status === "pending_review")
        .flatMap((pack) => pack.entries.map((entry) => `${entry.entityType}:${entry.entityId}`)));
      const types: StatusEntity[] = ["tire-direction", "tire-model", "wheel-type", "wheel-model", "shop-category", "shop-product", "page", "material"];
      for (const entityType of types) {
        for (const record of recordsFor(state, entityType)) {
          if (lockedEntities.has(`${entityType}:${record.id}`)) continue;
          const hasPublishedVersion = record.publishedSnapshot != null;
          if (hasPublishedVersion && sameJson(record.savedDraft, record.publishedSnapshot)) continue;
          if (!hasPublishedVersion && entityType === "page") continue;
          const value = record.savedDraft as { name?: unknown; title?: unknown } | null;
          drafts.push({
            entityType,
            entityId: record.id,
            title: typeof value?.name === "string" ? value.name : typeof value?.title === "string" ? value.title : record.id,
            hasPublishedVersion,
            draftVersion: JSON.stringify(record.savedDraft),
          });
        }
      }
      return drafts.sort((left, right) => left.title.localeCompare(right.title, "ru"));
    },

    async publishSavedDrafts(drafts) {
      const state = load();
      requirePermission(state, "review_queue");
      const available = new Map((await this.listPublicationDrafts()).map((draft) => [`${draft.entityType}:${draft.entityId}`, draft.draftVersion]));
      const selected = [...new Map(drafts.map((draft) => [`${draft.entityType}:${draft.entityId}`, draft])).values()];
      if (selected.length === 0 || selected.some((draft) => available.get(`${draft.entityType}:${draft.entityId}`) !== draft.draftVersion)) {
        throw new AdminClientError("conflict");
      }
      for (const draft of selected) {
        if (changeSetBlockers(state, draft.entityType, draft.entityId).length > 0) throw new AdminClientError("publish_blocked");
      }
      for (const draft of selected) publishRecord(state, draft.entityType, draft.entityId);
      save(state);
    },

    async restoreSavedDrafts(drafts) {
      const state = load();
      requirePermission(state, "review_queue");
      const available = new Map((await this.listPublicationDrafts()).map((draft) => [`${draft.entityType}:${draft.entityId}`, draft.draftVersion]));
      const selected = [...new Map(drafts.map((draft) => [`${draft.entityType}:${draft.entityId}`, draft])).values()];
      if (selected.length === 0 || selected.some((draft) => available.get(`${draft.entityType}:${draft.entityId}`) !== draft.draftVersion)) {
        throw new AdminClientError("conflict");
      }
      for (const draft of selected) {
        const record = recordsFor(state, draft.entityType).find((item) => item.id === draft.entityId);
        if (!record) throw new AdminClientError("conflict");
        if (record.publishedSnapshot == null && draft.entityType !== "page") {
          restoreChangeEntry(state, {
            id: `${draft.entityType}:${draft.entityId}`,
            entityType: draft.entityType,
            entityId: draft.entityId,
            entityTitle: draft.title,
            operation: "create",
            fieldChanges: [],
            rollbackDraft: null,
          });
          continue;
        }
        const restored = record.publishedSnapshot == null
          ? emptyPageDraft(draft.entityId as PageKey)
          : clampDeep(record.publishedSnapshot);
        record.draft = restored as typeof record.draft;
        record.savedDraft = restored as typeof record.savedDraft;
      }
      save(state);
    },

    async getChangeSet(id) {
      const state = load();
      const pack = state.changeSets.find((item) => item.id === id);
      if (pack == null) throw new Error("not_found");
      const session = actorSession(state);
      if (session.role !== "admin" && pack.authorUserId !== currentUser(state).id) throw new AdminClientError("forbidden");
      return pack;
    },

    async submitChangeSet(id) {
      const state = load();
      const pack = state.changeSets.find((item) => item.id === id);
      if (pack == null) throw new Error("not_found");
      assertCanSubmitChangeSet(pack, currentUser(state).id);
      pack.status = "pending_review";
      pack.submittedAt = new Date().toISOString();
      pack.updatedAt = pack.submittedAt;
      pack.reviewComment = null;
      save(state);
      return pack;
    },

    async publishChangeSet(id) {
      const state = load();
      requirePermission(state, "review_queue");
      const pack = state.changeSets.find((item) => item.id === id);
      if (pack == null) throw new Error("not_found");
      assertCanPublishChangeSet(pack);
      for (const entry of pack.entries) {
        const blockers = changeSetBlockers(state, entry.entityType, entry.entityId);
        if (blockers.length > 0) throw new AdminClientError("publish_blocked");
      }
      for (const entry of pack.entries) {
        publishRecord(state, entry.entityType, entry.entityId);
      }
      pack.status = "published";
      pack.reviewedAt = new Date().toISOString();
      pack.updatedAt = pack.reviewedAt;
      pack.reviewedByLogin = state.session.login;
      save(state);
      return pack;
    },

    async returnChangeSet(id, comment) {
      const state = load();
      requirePermission(state, "review_queue");
      const pack = state.changeSets.find((item) => item.id === id);
      if (pack == null) throw new Error("not_found");
      assertCanReturnChangeSet(pack, comment);
      pack.status = "returned";
      pack.reviewComment = comment.trim();
      pack.reviewedAt = new Date().toISOString();
      pack.updatedAt = pack.reviewedAt;
      pack.reviewedByLogin = state.session.login;
      save(state);
      return pack;
    },

    async cancelChangeSet(id) {
      const state = load();
      requirePermission(state, "review_queue");
      const pack = state.changeSets.find((item) => item.id === id);
      if (pack == null) throw new Error("not_found");
      assertCanCancelChangeSet(pack);
      for (const entry of pack.entries) restoreChangeEntry(state, entry);
      pack.status = "cancelled";
      pack.reviewedAt = new Date().toISOString();
      pack.updatedAt = pack.reviewedAt;
      pack.reviewedByLogin = state.session.login;
      save(state);
      return pack;
    },

    async decidePageEntry(changeSetId, entryId, decision) {
      const state = load();
      requirePermission(state, "review_queue");
      const pack = state.changeSets.find((item) => item.id === changeSetId);
      if (pack == null) throw new Error("not_found");
      if (pack.status !== "pending_review") throw new AdminClientError("changeset_not_pending");
      const entry = pack.entries.find((item) => item.id === entryId);
      if (entry == null) throw new Error("not_found");
      if (!isPageEntryDecisionTarget(entry.entityType, entry.entityId)) throw new AdminClientError("forbidden");
      if (decision === "accept") {
        publishRecord(state, entry.entityType, entry.entityId);
      } else {
        const record = requireNamed(state.pages, entry.entityId);
        // ponytail: no published snapshot means there is no overlay to restore; the editor returns to the empty page draft.
        const restored = record.publishedSnapshot == null
          ? emptyPageDraft(entry.entityId as PageKey)
          : clampDeep(record.publishedSnapshot);
        record.draft = restored;
        record.savedDraft = restored;
      }
      pack.entries = pack.entries.filter((item) => item.id !== entry.id);
      if (pack.entries.length === 0) {
        pack.status = decision === "accept" ? "published" : "cancelled";
        pack.reviewedAt = new Date().toISOString();
        pack.reviewedByLogin = state.session.login;
      }
      save(state);
      return pack;
    },

    async listRequests() {
      requirePermission(load(), "view_requests");
      return [];
    },

    async listRequestPage() {
      requirePermission(load(), "view_requests");
      return { rows: [], total: 0, newCount: 0, inProgressCount: 0, matches: 0, page: 1, pages: 1 };
    },

    async countNewRequests() {
      requirePermission(load(), "view_requests");
      return 0;
    },

    async updateRequestStatus() {
      requirePermission(load(), "manage_requests");
      throw new Error("not_found");
    },

    async retryRequestEmailNotification() {
      requirePermission(load(), "manage_requests");
      throw new Error("not_found");
    },

    async retryRequestTelegramNotification() {
      requirePermission(load(), "manage_requests");
      throw new Error("not_found");
    },

    async updateCatalogOrder(entity: OrderableCatalogEntity, orderedIds: string[]) {
      const state = load();
      requirePermission(state, entity === "material" ? "edit_site_pages" : "edit_catalog");
      const setOrderOnList = <T extends { sortOrder?: number; menuOrder?: number }>(
        records: EntityRecord<T>[],
        field: "sortOrder" | "menuOrder",
      ) => {
        orderedIds.forEach((id, index) => {
          const record = records.find((item) => item.id === id);
          if (!record) return;
          const order = index + 1;
          record.draft = { ...record.draft, [field]: order };
          if (record.savedDraft) record.savedDraft = { ...record.savedDraft, [field]: order };
          if (record.publishedSnapshot) record.publishedSnapshot = { ...record.publishedSnapshot, [field]: order };
        });
      };

      switch (entity) {
        case "tire-direction":
          setOrderOnList(state.directions, "sortOrder");
          break;
        case "tire-model":
          setOrderOnList(state.models, "menuOrder");
          break;
        case "wheel-type":
          setOrderOnList(state.wheelTypes, "sortOrder");
          break;
        case "wheel-model":
          setOrderOnList(state.wheelModels, "menuOrder");
          break;
        case "shop-category":
          setOrderOnList(state.shopCategories, "sortOrder");
          break;
        case "shop-product":
          setOrderOnList(state.shopProducts, "sortOrder");
          break;
        case "material":
          setOrderOnList(state.materials, "menuOrder");
          break;
      }
      save(state);
    },

    async storageNotice() {
      load();
      if (!repairedNoticePending) return null;
      repairedNoticePending = false;
      return "Хранилище повреждено, восстановлены стартовые данные";
    },
  };
}

export function browserAdminClient(): AdminClient {
  const remote = remoteAdminClient();
  const snapshotUrl = process.env.NEXT_PUBLIC_CONTENT_SNAPSHOT_URL?.trim();
  if (process.env.NODE_ENV === "production" || !snapshotUrl) return remote;
  return withPublishedSnapshotFallback(remote, snapshotUrl);
}

const LOCAL_API_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The CMS browser talks directly to backend-app; the session cookie remains HttpOnly.
 * localhost and 127.0.0.1 are different sites, so a loopback API URL follows the page
 * host. Otherwise SameSite=Lax drops the cookie and a successful login stays logged out.
 */
function adminApiBase(): string {
  const configured = (process.env.NEXT_PUBLIC_ADMIN_API_URL ?? "").trim();
  const browserHost = typeof window !== "undefined" && LOCAL_API_HOSTS.has(window.location.hostname)
    ? window.location.hostname
    : null;
  const base = alignLoopbackApiHost(configured, browserHost)
    || (process.env.NODE_ENV === "development" && browserHost ? `http://${browserHost}:4000` : "");
  return base.replace(/\/+$/, "");
}

function alignLoopbackApiHost(configured: string, browserHost: string | null): string {
  if (!configured || !browserHost) return configured;
  try {
    const url = new URL(configured);
    if (!LOCAL_API_HOSTS.has(url.hostname) || url.hostname === browserHost) return configured;
    url.hostname = browserHost;
    return url.toString();
  } catch {
    return configured;
  }
}

const savedDraftByEntity = new Map<string, unknown>();

function remoteAdminClient(): AdminClient {
  const adminApi = adminApiBase();
  const cloneDraft = <T,>(draft: T): T => (draft == null ? draft : JSON.parse(JSON.stringify(draft)) as T);
  const request = async (path: string, init: RequestInit, operation = path) => {
    if (!adminApi) throw new AdminClientError("network");
    let response: Response;
    try {
      response = await fetch(`${adminApi}${path}`, {
        ...init,
        credentials: "include",
        signal: init.signal ?? AbortSignal.timeout(12_000),
      });
    } catch {
      throw new AdminClientError("network");
    }
    if (response.status === 401 && !path.endsWith("/auth/login") && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("bizon-session-expired"));
    }
    const deployStatus = response.headers.get("x-bizon-site-deploy");
    const deploymentId = response.headers.get("x-bizon-site-deploy-id");
    const expectedRevision = response.headers.get("x-bizon-content-revision");
    if (typeof window !== "undefined" && (deployStatus === "started" || deployStatus === "failed" || deployStatus === "not_configured")) {
      window.dispatchEvent(new CustomEvent("bizon-site-deploy-status", { detail: { status: deployStatus, deploymentId, expectedRevision } }));
    }
    const logInvalidResponse = (reason: string) => {
      console.warn(JSON.stringify({
        event: "admin.api_invalid_response",
        operation,
        status: response.status,
        requestId: response.headers.get("x-request-id"),
        reason,
      }));
    };
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      logInvalidResponse("invalid_json");
      throw new AdminClientError("invalid_response");
    }
    if (body == null || typeof body !== "object" || Array.isArray(body)
      || typeof (body as { ok?: unknown }).ok !== "boolean") {
      logInvalidResponse("invalid_envelope");
      throw new AdminClientError("invalid_response");
    }
    const payload = body as { ok: boolean; result?: unknown; code?: unknown };
    if (!payload.ok) {
      const code = typeof payload.code === "string" && Object.hasOwn(ERROR_TEXT, payload.code)
        ? payload.code as AdminClientError["code"]
        : "internal_error";
      if (code === "internal_error" && payload.code !== "internal_error") logInvalidResponse("unknown_error_code");
      throw new AdminClientError(code);
    }
    return payload.result;
  };
  const call = (method: string) => async (...args: unknown[]) => {
    const entityName = method.replace(/^(get|save|create|publish|hide)/, "");
    const entityId = method.startsWith("create") ? undefined : args[0];
    const entityKey = entityId == null ? undefined : `${entityName}:${String(entityId)}`;
    const outgoingArgs = [...args];
    if (method.startsWith("save") && entityKey && savedDraftByEntity.has(entityKey)) {
      outgoingArgs.push(savedDraftByEntity.get(entityKey));
    }
    if (method === "updateCatalogOrder") {
      savedDraftByEntity.clear();
    }
    const result = await request("/v1/admin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ method, args: outgoingArgs }),
      signal: AbortSignal.timeout(method === "listPublicationDrafts" ? 60_000 : method === "publishSavedDrafts" || method === "restoreSavedDrafts" ? 120_000 : 12_000),
    }, method);
    if (result != null && typeof result === "object" && "savedDraft" in result) {
      const record = result as { id: string; savedDraft: unknown };
      const key = `${entityName}:${method.startsWith("create") ? record.id : String(args[0])}`;
      if (method.startsWith("get") || method.startsWith("create") || method.startsWith("save") || method.startsWith("publish")) {
        savedDraftByEntity.set(key, cloneDraft(record.savedDraft));
      }
    }
    return result;
  };
  return new Proxy({
    async changeDocumentStatus(entity: StatusEntity, id: string, status: DocumentStatus) {
      const methodByStatus: Record<StatusEntity, Record<DocumentStatus, string>> = {
        "tire-direction": {
          draft: "unpublishDocument",
          on_site: "publishTireDirection",
          hidden: "hideTireDirection",
        },
        "tire-model": {
          draft: "unpublishDocument",
          on_site: "publishTireModel",
          hidden: "hideTireModel",
        },
        "wheel-type": {
          draft: "unpublishDocument",
          on_site: "publishWheelType",
          hidden: "hideWheelType",
        },
        "wheel-model": {
          draft: "unpublishDocument",
          on_site: "publishWheelModel",
          hidden: "hideWheelModel",
        },
        "shop-category": {
          draft: "unpublishDocument",
          on_site: "publishShopCategory",
          hidden: "hideShopCategory",
        },
        "shop-product": {
          draft: "unpublishDocument",
          on_site: "publishShopProduct",
          hidden: "hideShopProduct",
        },
        page: { draft: "unpublishDocument", on_site: "publishPage", hidden: "hidePage" },
        material: {
          draft: "unpublishDocument",
          on_site: "publishMaterial",
          hidden: "hideMaterial",
        },
      };
      const method = methodByStatus[entity][status];
      return method === "unpublishDocument" ? call(method)(entity, id) : call(method)(id);
    },
    async retrySiteDeploy() {
      return await request("/v1/admin/site-deploy/retry", { method: "POST" }) as SiteDeployResult;
    },
    async getSiteDeployStatus(deploymentId: string, expectedRevision: string | null) {
      const params = new URLSearchParams({ deploymentId, expectedRevision: expectedRevision ?? "" });
      return await request(`/v1/admin/site-deploy/status?${params}`, { method: "GET" }) as SiteDeployLookup;
    },
    async login(login: string, password: string) {
      return withCapabilities((await request("/v1/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ login, password }),
      })) as AdminSession);
    },
    async logout() {
      await request("/v1/admin/auth/logout", { method: "POST" });
    },
    async getSession() {
      return withCapabilities((await request("/v1/admin/auth/session", { method: "GET" })) as AdminSession);
    },
    async createAsset(file: { name: string; mimeType: string; body?: Blob; dataUrl?: string }) {
      const params = new URLSearchParams({ name: file.name, type: file.mimeType });
      return request(`/v1/admin/assets?${params}`, {
        method: "POST",
        body: file.body,
        headers: { "content-type": file.mimeType || "application/octet-stream" },
      }) as Promise<{ id: string }>;
    },
    async uploadVideo(file, onProgress, onStatus, signal) {
      const mimeType = file.type || (file.name.toLowerCase().endsWith(".mp4") ? "video/mp4" : "");
      if (mimeType !== "video/mp4" || file.size <= 0 || file.size > 500 * 1024 * 1024) throw new AdminClientError("publish_blocked");
      if (signal?.aborted) throw new DOMException("Upload cancelled", "AbortError");
      onStatus("uploading");
      const started = await request("/v1/admin/assets/video-upload", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: file.name, mimeType: "video/mp4", byteSize: file.size }),
        signal,
      }) as { sessionId: string; assetId: string; partSize: number; parts: { partNumber: number; url: string }[] };
      let completed = false;
      try {
        const parts = await uploadSignedVideoParts(file, started.parts, started.partSize, onProgress, signal);
        await request("/v1/admin/assets/video-upload/complete", {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId: started.sessionId, parts }), signal,
        });
        completed = true;
        onStatus("processing");
        const stopAt = Date.now() + 10 * 60_000;
        while (Date.now() < stopAt) {
          if (signal?.aborted) throw new DOMException("Upload cancelled", "AbortError");
          await new Promise<void>((resolve, reject) => {
            const onAbort = () => { clearTimeout(timer); reject(new DOMException("Upload cancelled", "AbortError")); };
            const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, 2000);
            signal?.addEventListener("abort", onAbort, { once: true });
          });
          const current = await request(`/v1/admin/assets/video-upload/${encodeURIComponent(started.assetId)}`, { method: "GET", signal }) as { status: "processing" | "ready" | "failed" };
          onStatus(current.status);
          if (current.status === "ready") return { id: started.assetId };
          if (current.status === "failed") throw new AdminClientError("publish_blocked");
        }
        throw new AdminClientError("network");
      } catch (error) {
        if (!completed) await request("/v1/admin/assets/video-upload/abort", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId: started.sessionId }) }).catch(() => undefined);
        throw error;
      }
    },
    async replaceAsset(id: string, file: { name: string; mimeType: string; body?: Blob; dataUrl?: string }) {
      const params = new URLSearchParams({ name: file.name, type: file.mimeType });
      return request(`/v1/admin/assets/${encodeURIComponent(id)}?${params}`, {
        method: "PUT",
        body: file.body,
        headers: { "content-type": file.mimeType || "application/octet-stream" },
      }) as Promise<{ id: string; replacementAssetId: string }>;
    },
    async cancelAssetReplacement(id: string) {
      await request(`/v1/admin/assets/${encodeURIComponent(id)}/replacement`, { method: "DELETE" });
    },
  } as AdminClient, {
    get(target, method) {
      if (typeof method !== "string") return undefined;
      if (method in target) return target[method as keyof AdminClient];
      return call(method);
    },
  });
}
