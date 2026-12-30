import { createHash } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { afterTransactionCommit, getTransactionClient, withTransaction } from "../../databaseTransaction";

import { AdminClientError, adminCodeFromDatabaseError } from "../client/errors";
import { mergeLegacyPageOverlay } from "./pageOverlay";
import { readSeoOverview } from "./seoOverview";
import { readSeoBuildReport } from "../../deploy/seoReport";
import { FORM_FIELD_TYPES, isPageFormKey, pageFormFieldsAreValid, readPageFormDraft, writePageForm } from "../../content/pageForm";
import { readSiteProfile, siteChannelsAreValid, writeSiteProfileContacts, writeSiteProfileSlice, type SiteProfileSlice } from "../../content/siteProfile";
import { mediaUsageSql, publicDocumentPageKeys, toMediaUsageRecord } from "./mediaUsage";
import { detachStoredMediaReference } from "../../storage/mediaReferences";
import type { AdminClient } from "../client/adminClient";
import { hashPassword, parseCapabilities, resetUserPassword as resetAccountPassword, sessionRole, storedRole, type AuthenticatedAccount } from "./adminAuth";
import {
  articlePublishBlockers,
  shopProductPublishBlockers,
  tireDirectionPublishBlockers,
  tireModelPublishBlockers,
  wheelModelPublishBlockers,
  wheelTypePublishBlockers,
} from "../domain/publishRules";
import { isValidSlug, slugifyTitle } from "../domain/slug";
import { normalizeVideoScaleForViewport } from "../domain/videoPlacementScale";
import type { CatalogAxle } from "../domain/options";
import { flattenImagePositions, restoreImagePositions, type ImagePosition } from "../domain/imagePositions";
import { replaceStoredImagePositions } from "./imagePositionStore";
import type {
  AdminSession,
  AdminUser,
  ArticleDraft,
  TireIqCategoryDraft,
  ChangeSet,
  DocumentLink,
  EntityRecord,
  ImagePlacement,
  LeadRequestItem,
  LeadRequestRecord,
  LeadRequestStatus,
  OrderableCatalogEntity,
  PageDraft,
  PageKey,
  MediaDeletionHistoryItem,
  PasswordResetHistoryItem,
  PublicationDraftRef,
  ShopCategoryDraft,
  ShopProductDraft,
  ShopSubcategoryDraft,
  ShopVariantDraft,
  StatusEntity,
  TireDirection,
  TireDirectionDraft,
  TireModelDraft,
  TireModelListItem,
  TireModelRecord,
  TireSizeDraft,
  VideoPlacement,
  WheelModelDraft,
  WheelTypeDraft,
  WheelVariantDraft,
} from "../domain/types";
import { documentStatus, FOCAL_VIEWPORTS, PAGE_KEYS } from "../domain/types";
import { canEditorPerform, type EditorAction } from "../domain/editorPermissions";
import {
  cancelOverlappingPacks,
  recordEditorMutation,
  type ChangeSetState,
} from "../domain/applyChangeSet";
import {
  assertCanCancelChangeSet,
  assertCanPublishChangeSet,
  assertCanReturnChangeSet,
  assertCanSubmitChangeSet,
} from "../domain/changeSetTransitions";
import { assertDraftVersion } from "../domain/draftConcurrency";
import { readSeoInput } from "../domain/tireIqSeo";
import { publishPackAtomically } from "./publishPackAtomically";
import { getObjectStore } from "../../storage/objectStore";
import { articleBodyToLexical, normalizeArticleBody } from "../../articleBody";
import type { ObjectStore } from "../../storage/objectStore";
import { assertMediaUploadReady, MediaCleanupRequired, MediaRejected, uploadAndPersistMedia } from "../../storage/putMedia";
import { hasMediaReference, unlinkStoredMediaReferences, removePendingMediaReplacement } from "../../storage/mediaReferences";
import { mapAdminDocumentLinks } from "../../documentLinks";
import { retryQueuedMediaCleanup } from "../../storage/mediaCleanup";
import { collectPendingMediaReplacements } from "../domain/mediaReplacement";
import { shopHomeChildRows, shopHomeParentValues } from "../shopHomeWrite";

/** Page keys a reviewer may accept or reject one pack entry at a time. */
const DECIDABLE_PAGE_KEYS = new Set<string>([
  "delivery",
  "payment",
  "warranty",
  "branding",
  "become-a-supplier",
  "shop-delivery",
  "shop-payment",
  "shop-warranty",
  "shop-become-a-supplier",
  "bizon-center",
]);

/** Stub pages whose editorial blocks are saved on the page row and read back the same way. */
const EDITORIAL_STUB_PAGE_KEYS = new Set([
  "about",
  "warranty",
  "branding",
  "become-a-supplier",
  "delivery-geography",
  "shop-delivery-returns",
  "privacy-policy",
  "delivery",
  "payment",
  "shop-delivery",
  "shop-payment",
  "shop-warranty",
  "shop-become-a-supplier",
  "bizon-center",
]);

function databaseUri(): string {
  const connectionString = process.env.DATABASE_URI;
  if (!connectionString) throw new Error("DATABASE_URI is required");
  return connectionString;
}

let pool: Pool | null = null;

function getPool(): Pool {
  pool ??= new Pool({ connectionString: databaseUri() });
  return pool;
}

type Row = Record<string, unknown>;

function bufferFromUpload(file: { body?: Buffer; dataUrl?: string }): Buffer {
  if (file.body && file.body.length > 0) return file.body;
  const dataUrl = file.dataUrl;
  if (dataUrl?.startsWith("data:")) {
    const comma = dataUrl.indexOf(",");
    if (comma === -1) throw new MediaRejected("publish_blocked");
    return Buffer.from(dataUrl.slice(comma + 1), "base64");
  }
  throw new MediaRejected("publish_blocked");
}

function str(value: unknown): string {
  return value == null ? "" : String(value);
}

function num(value: unknown): number | undefined {
  if (value == null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function plainText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value == null || typeof value !== "object") return "";
  const parts: string[] = [];
  const walk = (node: unknown) => {
    if (node == null || typeof node !== "object") return;
    const record = node as { text?: unknown; children?: unknown[] };
    if (typeof record.text === "string") parts.push(record.text);
    for (const child of record.children ?? []) walk(child);
  };
  walk((value as { root?: unknown }).root ?? value);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function lexical(text: string): unknown {
  return {
    root: {
      type: "root",
      children: [{ type: "paragraph", children: [{ type: "text", text }] }],
    },
  };
}

function placement(assetId: unknown, alt = ""): ImagePlacement | undefined {
  if (assetId == null) return undefined;
  return {
    assetId: String(assetId),
    alt,
    focalX: 0.5,
    focalY: 0.5,
    crop: { x: 0, y: 0, width: 1, height: 1 },
  };
}

async function query(text: string, params: unknown[] = [], client?: PoolClient): Promise<Row[]> {
  const result = await (client ?? getTransactionClient() ?? getPool()).query(text, params);
  return result.rows as Row[];
}

async function readDocumentLinks(entityType: "page" | "tire-model" | "wheel-model", entityId: string): Promise<DocumentLink[]> {
  const rows = await query(
    "SELECT media_id, title FROM cms_document_links WHERE entity_type = $1 AND entity_id = $2 ORDER BY sort_order, id",
    [entityType, entityId],
  );
  return mapAdminDocumentLinks(rows);
}

export async function replaceDocumentLinks(
  entityType: "page" | "tire-model" | "wheel-model",
  entityId: string,
  documents: DocumentLink[],
  client?: PoolClient,
): Promise<void> {
  const runner = client ?? getTransactionClient() ?? getPool();
  const mediaIds = documents.map((document) => {
    const mediaId = numericId(document.assetId);
    if (mediaId == null || !Number.isSafeInteger(mediaId) || mediaId <= 0 || mediaId > 2147483647) {
      throw new AdminClientError("publish_blocked");
    }
    return mediaId;
  });
  if (new Set(mediaIds).size !== mediaIds.length) throw new AdminClientError("publish_blocked");
  if (mediaIds.length > 0) {
    const { rows } = await runner.query(
      "SELECT id, mime_type FROM media WHERE id = ANY($1::int[]) FOR SHARE",
      [mediaIds],
    );
    const pdfIds = new Set(rows.filter((row) => row.mime_type === "application/pdf").map((row) => Number(row.id)));
    if (mediaIds.some((mediaId) => !pdfIds.has(mediaId))) throw new AdminClientError("publish_blocked");
  }
  await runner.query("DELETE FROM cms_document_links WHERE entity_type = $1 AND entity_id = $2", [entityType, entityId]);
  for (const [sortOrder, document] of documents.entries()) {
    await runner.query(
      "INSERT INTO cms_document_links (entity_type, entity_id, media_id, title, sort_order) VALUES ($1, $2, $3, $4, $5)",
      [entityType, entityId, mediaIds[sortOrder], document.title, sortOrder],
    );
  }
}

export async function retryPendingMediaCleanup(): Promise<void> {
  await retryQueuedMediaCleanup(query, getObjectStore());
}

async function applyPendingMediaReplacements(draft: unknown): Promise<void> {
  for (const replacement of collectPendingMediaReplacements(draft)) {
    const rows = await query(
      `SELECT target.id AS target_id, target.object_key AS old_key,
        staged.id AS staged_id, staged.title, staged.filename, staged.mime_type,
        staged.url, staged.object_key, staged.declared_mime_type, staged.sha256, staged.filesize
       FROM cms_media_replacements AS pending
       JOIN media AS target ON target.id = pending.target_media_id
       JOIN media AS staged ON staged.id = pending.staged_media_id
       WHERE pending.target_media_id = $1
       FOR UPDATE OF target, staged`,
      [Number(replacement.targetMediaId)],
    );
    const row = rows[0];
    // Another published placement may already have applied this shared replacement.
    if (!row) continue;
    const oldKey = str(row.old_key);
    if (oldKey.startsWith("bizon/media/")) {
      await query(
        `INSERT INTO cms_media_cleanup (object_key, reason)
         VALUES ($1, 'media_replaced') ON CONFLICT (object_key) DO NOTHING`,
        [oldKey],
      );
    }
    await query("DELETE FROM cms_media_replacements WHERE target_media_id = $1", [row.target_id]);
    await query("DELETE FROM media WHERE id = $1", [row.staged_id]);
    await query(
      `UPDATE media SET title=$2, filename=$3, mime_type=$4, url=$5, object_key=$6,
        declared_mime_type=$7, sha256=$8, filesize=$9 WHERE id=$1`,
      [row.target_id, row.title, row.filename, row.mime_type, row.url, row.object_key, row.declared_mime_type, row.sha256, row.filesize],
    );
    if (oldKey.startsWith("bizon/media/")) {
      afterTransactionCommit(async () => {
        try {
          await getObjectStore().delete({ key: oldKey });
          await query("DELETE FROM cms_media_cleanup WHERE object_key = $1", [oldKey]);
        } catch {
          console.error("media.replaced_object_cleanup_queued", { key: oldKey });
        }
      });
    }
  }
}

function collectionOf(entityType: StatusEntity): string {
  switch (entityType) {
    case "tire-direction":
      return "tire-directions";
    case "tire-model":
      return "tire-models";
    case "wheel-type":
      return "wheel-types";
    case "wheel-model":
      return "wheel-models";
    case "shop-category":
      return "shop-categories";
    case "shop-product":
      return "shop-products";
    case "page":
      return "pages";
    case "material":
      return "materials";
  }
}

function entityTitle(draft: unknown, fallback: string): string {
  if (draft == null || typeof draft !== "object") return fallback;
  const record = draft as { name?: unknown; title?: unknown };
  if (typeof record.name === "string" && record.name.trim()) return record.name;
  if (typeof record.title === "string" && record.title.trim()) return record.title;
  return fallback;
}

async function publishEntry(client: AdminClient, entityType: StatusEntity, entityId: string): Promise<void> {
  switch (entityType) {
    case "tire-direction":
      await client.publishTireDirection(entityId);
      return;
    case "tire-model":
      await client.publishTireModel(entityId);
      return;
    case "wheel-type":
      await client.publishWheelType(entityId);
      return;
    case "wheel-model":
      await client.publishWheelModel(entityId);
      return;
    case "shop-category":
      await client.publishShopCategory(entityId);
      return;
    case "shop-product":
      await client.publishShopProduct(entityId);
      return;
    case "page":
      await client.publishPage(entityId as PageKey);
      return;
    case "material":
      await client.publishMaterial(entityId);
  }
}

async function readPublicationEntry(client: AdminClient, entityType: StatusEntity, entityId: string) {
  switch (entityType) {
    case "tire-direction": return client.getTireDirection(entityId);
    case "tire-model": return client.getTireModel(entityId);
    case "wheel-type": return client.getWheelType(entityId);
    case "wheel-model": return client.getWheelModel(entityId);
    case "shop-category": return client.getShopCategory(entityId);
    case "shop-product": return client.getShopProduct(entityId);
    case "page": return client.getPage(entityId as PageKey);
    case "material": return client.getMaterial(entityId);
  }
}

function publicationDraftType(collection: string): StatusEntity | null {
  switch (collection) {
    case "tire-directions": return "tire-direction";
    case "tire-models": return "tire-model";
    case "wheel-types": return "wheel-type";
    case "wheel-models": return "wheel-model";
    case "shop-categories": return "shop-category";
    case "shop-products": return "shop-product";
    case "pages": return "page";
    case "materials": return "material";
    default: return null;
  }
}

function publicationEntryKey(entityType: StatusEntity, entityId: string): string {
  return `${entityType}:${entityId}`;
}

function publicationDraftVersion(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

async function restoreEntry(client: AdminClient, entry: { entityType: StatusEntity; entityId: string; operation: string; rollbackDraft: unknown }): Promise<void> {
  if (entry.operation === "create") {
    try {
      switch (entry.entityType) {
        case "tire-direction":
          await client.deleteTireDirection(entry.entityId);
          break;
        case "tire-model":
          await client.deleteTireModel(entry.entityId);
          break;
        case "wheel-type":
          await client.deleteWheelType(entry.entityId);
          break;
        case "wheel-model":
          await client.deleteWheelModel(entry.entityId);
          break;
        case "shop-category":
          await client.deleteShopCategory(entry.entityId);
          break;
        case "shop-product":
          await client.deleteShopProduct(entry.entityId);
          break;
        case "material":
          await client.deleteMaterial(entry.entityId);
          break;
        case "page":
          break;
      }
    } catch {
      if (entry.rollbackDraft != null) {
        await writeOverlay(collectionOf(entry.entityType), entry.entityId, entry.rollbackDraft);
      }
    }
    return;
  }
  if (entry.rollbackDraft != null) {
    await writeOverlay(collectionOf(entry.entityType), entry.entityId, entry.rollbackDraft);
  }
}

async function readOverlay<T>(collection: string, id: string): Promise<T | null> {
  const rows = await query("SELECT draft FROM cms_drafts WHERE collection = $1 AND doc_id = $2", [collection, id]);
  return (rows[0]?.draft as T | undefined) ?? null;
}

async function writeOverlay(collection: string, id: string, draft: unknown): Promise<void> {
  await query(
    `INSERT INTO cms_drafts (collection, doc_id, draft) VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (collection, doc_id) DO UPDATE SET draft = EXCLUDED.draft`,
    [collection, id, JSON.stringify(draft)],
  );
}

async function clearOverlay(collection: string, id: string, preserveImagePositions = false): Promise<void> {
  if (preserveImagePositions) {
    const overlay = await readOverlay<unknown>(collection, id);
    if (overlay != null) {
      await replaceStoredImagePositions(query, collection, id, flattenImagePositions(overlay));
    }
  }
  await query("DELETE FROM cms_drafts WHERE collection = $1 AND doc_id = $2", [collection, id]);
}

function wrap<T>(id: string, draft: T, status: string, publishedBody: T | null): EntityRecord<T> {
  const published = status === "published";
  return {
    id,
    draft,
    savedDraft: draft,
    publishedSnapshot: published ? publishedBody : null,
    hidden: status === "archived",
    slugLocked: published,
    lastSavedBy: null,
    lastPublishedBy: null,
  };
}

async function present<T>(collection: string, id: string, mapped: T, status: string): Promise<EntityRecord<T>> {
  const positionRows = await query(
    `SELECT placement_path AS path, media_id::text AS "assetId", focal_x AS "focalX", focal_y AS "focalY",
            focal_by_viewport AS "focalByViewport"
     FROM cms_image_focal_positions WHERE collection = $1 AND doc_id = $2`,
    [collection, id],
  );
  const published = restoreImagePositions(mapped, positionRows as ImagePosition[]);
  const overlay = await readOverlay<T>(collection, id);
  if (collection === "tire-iq-categories" && overlay != null) {
    // The base supplies SEO for legacy drafts and keeps the key order stable for sameJson.
    return wrap(id, { ...published, ...overlay }, status, published);
  }
  const draft = overlay == null
    ? published
    : collection === "pages"
      ? mergeLegacyPageOverlay(published, overlay)
      : collection === "materials" && typeof overlay === "object" && overlay !== null
        ? { ...published as object, ...overlay as object,
            taxonomy: (overlay as { taxonomy?: unknown }).taxonomy ?? (published as { taxonomy?: unknown }).taxonomy } as T
        : overlay;
  return wrap(id, draft, status, published);
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

const MAX_RECOVERY_CAROUSEL_SLIDES = 5;

function validateRecoveryCarousel(draft: PageDraft, forPublish = false): void {
  if (draft.id !== "delivery") return;
  const slides = draft.recoveryCarousel ?? [];
  if (!Array.isArray(slides) || slides.length > MAX_RECOVERY_CAROUSEL_SLIDES) {
    throw new AdminClientError("publish_blocked");
  }
  const ids = new Set<string>();
  for (const slide of slides) {
    if (!slide || typeof slide.id !== "string" || !slide.id.trim() || ids.has(slide.id)) {
      throw new AdminClientError("publish_blocked");
    }
    ids.add(slide.id);
    if (typeof slide.title !== "string" || slide.title.length > 120) {
      throw new AdminClientError("publish_blocked");
    }
    if (slide.image) {
      if (typeof slide.image !== "object" || typeof slide.image.alt !== "string" || slide.image.alt.length > 300) {
        throw new AdminClientError("publish_blocked");
      }
      const mediaId = Number(slide.image.assetId);
      if (!Number.isSafeInteger(mediaId) || mediaId <= 0) throw new AdminClientError("publish_blocked");
    } else if (forPublish) {
      throw new AdminClientError("publish_blocked");
    }
    if (forPublish && !slide.title.trim()) throw new AdminClientError("publish_blocked");
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error != null && typeof error === "object" && "code" in error && error.code === "23505";
}

function assertSaved<T>(record: EntityRecord<T>): T {
  if (record.savedDraft == null || !sameJson(record.draft, record.savedDraft)) {
    throw new AdminClientError("unsaved");
  }
  return record.savedDraft;
}

function numericId(id: string): number | null {
  return /^\d+$/.test(id) ? Number(id) : null;
}

async function valuesOf(table: string, parentColumn: string, parentId: number): Promise<string[]> {
  const rows = await query(`SELECT value FROM ${table} WHERE ${parentColumn} = $1 ORDER BY "order", value`, [parentId]);
  return rows.map((row) => str(row.value)).filter((value) => value.length > 0);
}

function mapSize(row: Row): TireSizeDraft {
  return {
    id: str(row.id),
    size: str(row.size) || str(row.size_normalized),
    sku: str(row.sku),
    price: num(row.price),
    priceOnRequest: row.price == null || Boolean(row.price_on_request),
    available: row.available !== false,
    rimDiameter: num(row.rim_diameter) ?? num(row.rim_diameter_in),
    loadIndex: str(row.load_index) || str(row.load_index_single),
    loadIndexDual: str(row.load_index_dual),
    speedIndex: str(row.speed_index) || str(row.speed_symbol),
    plyRating: str(row.ply_rating) || str(row.ply_rating_pr),
    overallDiameter: num(row.overall_diameter) ?? num(row.overall_diameter_mm),
    sectionWidth: num(row.section_width) ?? num(row.section_width_mm),
    treadDepth: num(row.tread_depth_mm),
    pressureSingleKpa: num(row.pressure_single_kpa),
    pressureDualKpa: num(row.pressure_dual_kpa),
    maxLoadSingleKg: num(row.max_load_single_kg),
    maxLoadDualKg: num(row.max_load_dual_kg),
    recommendedRim: str(row.recommended_rim) || str(row.standard_rim_in),
  };
}

async function mapTireModel(row: Row): Promise<TireModelDraft> {
  const id = Number(row.id);
  const [sizes, features, gallery, positions, applications, documents] = await Promise.all([
    query("SELECT * FROM tire_variants WHERE tire_model_id = $1 ORDER BY sort_order, id", [id]),
    query("SELECT * FROM tire_models_features WHERE _parent_id = $1 ORDER BY _order, id", [id]),
    query(
      `SELECT media_id FROM tire_models_rels WHERE parent_id = $1 AND path = 'gallery' ORDER BY "order", id`,
      [id],
    ),
    valuesOf("tire_models_positions", "parent_id", id),
    valuesOf("tire_models_application_types", "parent_id", id),
    readDocumentLinks("tire-model", str(row.id)),
  ]);
  // Publication updates positions only. The migration 0019 copy can be stale even after clearing all axles.
  const axleValues = positions.filter(
    (value): value is CatalogAxle => value === "steer" || value === "drive" || value === "trailer",
  );
  const normalizedApplications = [
    ...new Set(
      applications.map((value) =>
        value === "long-haul" ? "long_haul" : value === "off-road" ? "off_road" : value,
      ),
    ),
  ];
  return {
    id: str(row.id),
    name: str(row.name),
    slug: str(row.slug),
    directionId: str(row.tire_type_id),
    mainImage: placement(row.main_image_id),
    gallery: gallery.map((item) => placement(item.media_id)!).filter(Boolean),
    advantages: features
      .filter((feature) => !str(feature.id).startsWith("model-feature-"))
      .map((feature) => ({
        id: str(feature.id),
        title: str(feature.title),
        description: str(feature.description),
      })),
    documents,
    sizes: sizes.map(mapSize),
    brand: str(row.series),
    descriptionShort: str(row.short_description),
    descriptionLong: plainText(row.full_description),
    treadType: str(row.tread_type),
    modelCode: str(row.model_code),
    features: features
      .filter((feature) => str(feature.id).startsWith("model-feature-"))
      .map((feature) => ({
      id: str(feature.id),
      key: str(feature.key),
      title: str(feature.title),
      description: str(feature.description),
    })),
    applicationTypes: normalizedApplications,
    selectionAxles: axleValues,
    available: row.available !== false,
    showInMenu: Boolean(row.show_in_menu),
    menuOrder: num(row.menu_order) ?? 0,
    seoTitle: str(row.seo_seo_title),
    seoDescription: str(row.seo_seo_description),
  };
}

async function mapDirection(row: Row): Promise<TireDirectionDraft> {
  return {
    id: str(row.id),
    name: str(row.name),
    slug: str(row.slug),
    description: str(row.description),
    shortDescription: str(row.short_description),
    sortOrder: num(row.sort_order) ?? 0,
    showInMenu: Boolean(row.show_in_menu),
    mainImage: placement(row.cover_image_id),
    seoTitle: str(row.seo_seo_title),
    seoDescription: str(row.seo_seo_description),
  };
}

async function mapWheelModel(row: Row): Promise<WheelModelDraft> {
  const id = Number(row.id);
  const [variants, gallery, documents] = await Promise.all([
    query("SELECT * FROM wheel_variants WHERE wheel_model_id = $1 ORDER BY sort_order, id", [id]),
    query("SELECT media_id FROM wheel_models_rels WHERE parent_id = $1 AND path = 'gallery' ORDER BY \"order\", id", [id]),
    readDocumentLinks("wheel-model", str(row.id)),
  ]);
  return {
    id: str(row.id),
    name: str(row.name),
    slug: str(row.slug),
    wheelTypeId: str(row.wheel_type_id),
    series: str(row.series),
    designStyle: str(row.design_style),
    material: str(row.material),
    constructionMethod: str(row.construction_method),
    fitmentNotes: str(row.fitment_notes),
    descriptionShort: str(row.short_description),
    descriptionLong: plainText(row.full_description),
    mainImage: placement(row.main_image_id),
    gallery: gallery.map((item) => placement(item.media_id)!).filter(Boolean),
    documents,
    available: Boolean(row.available),
    showInMenu: Boolean(row.show_in_menu),
    menuOrder: num(row.menu_order) ?? 0,
    seoTitle: str(row.seo_seo_title),
    seoDescription: str(row.seo_seo_description),
    variants: variants.map(
      (variant): WheelVariantDraft => ({
        id: str(variant.id),
        sizeLabel: str(variant.size_label),
        sku: str(variant.sku),
        diameter: num(variant.diameter),
        width: num(variant.width),
        boltHoles: num(variant.bolt_holes),
        pcd: str(variant.pcd),
        pcdMm: num(variant.pcd_mm),
        offsetET: num(variant.offset_e_t),
        centerBore: num(variant.center_bore),
        loadRating: str(variant.load_rating),
        weight: num(variant.weight),
        color: str(variant.color),
        finish: str(variant.finish),
        fastenerType: str(variant.fastener_type),
        fastenerMaterial: str(variant.fastener_material),
        sourceSpecification: str(variant.source_specification),
        compatibleTireSizes: str(variant.compatible_tire_sizes),
        price: num(variant.price),
        priceOnRequest: Boolean(variant.price_on_request),
        available: variant.available !== false,
      }),
    ),
  };
}

function mapWheelType(row: Row): WheelTypeDraft {
  return {
    id: str(row.id),
    name: str(row.name),
    slug: str(row.slug),
    description: str(row.description),
    shortDescription: str(row.short_description),
    mainImage: placement(row.cover_image_id),
    sortOrder: num(row.sort_order) ?? 0,
    showInMenu: false,
    seoTitle: str(row.seo_seo_title),
    seoDescription: str(row.seo_seo_description),
  };
}

function parseDraftSpecs(raw: unknown): { id: string; label: string; value: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const entry = item as Record<string, unknown>;
    return [{
      id: str(entry.id) || `spec-${index + 1}`,
      label: str(entry.label),
      value: str(entry.value),
    }];
  });
}

async function mapProduct(row: Row): Promise<ShopProductDraft> {
  const [variants, gallery] = await Promise.all([
    query("SELECT * FROM products_variants WHERE _parent_id = $1 ORDER BY _order, id", [row.id]),
    query(`SELECT media_id FROM products_rels WHERE parent_id = $1 AND path = 'gallery' ORDER BY "order", id`, [row.id]),
  ]);
  const variantImages = variants.length === 0
    ? []
    : await query(
      `SELECT parent_id, media_id, alt, focal_x, focal_y, crop_x, crop_y, crop_width, crop_height FROM products_variants_rels
       WHERE parent_id = ANY($1::varchar[]) AND path = 'image' ORDER BY "order", id`,
      [variants.map((variant) => str(variant.id))],
    );
  const imageByVariant = new Map(variantImages.map((image) => [str(image.parent_id), image.media_id == null ? undefined : ({
    assetId: str(image.media_id),
    alt: str(image.alt),
    focalX: num(image.focal_x) ?? 0.5,
    focalY: num(image.focal_y) ?? 0.5,
    crop: {
      x: num(image.crop_x) ?? 0,
      y: num(image.crop_y) ?? 0,
      width: num(image.crop_width) ?? 1,
      height: num(image.crop_height) ?? 1,
    },
  })]));
  return {
    id: str(row.id),
    name: str(row.name),
    slug: str(row.slug),
    categoryId: str(row.shop_category_id),
    subcategoryId: row.subcategory_id == null ? undefined : str(row.subcategory_id),
    sku: str(row.sku),
    brand: str(row.brand),
    material: str(row.material),
    sortOrder: num(row.sort_order) ?? 0,
    specifications: parseDraftSpecs(row.specifications),
    descriptionShort: str(row.short_description),
    descriptionLong: plainText(row.full_description),
    price: num(row.price),
    oldPrice: num(row.old_price),
    priceOnRequest: Boolean(row.price_on_request),
    available: row.available !== false,
    mainImage: placement(row.main_image_id),
    gallery: gallery.map((item) => placement(item.media_id)!).filter(Boolean),
    seoTitle: str(row.seo_seo_title),
    seoDescription: str(row.seo_seo_description),
    variants: variants.map(
      (variant): ShopVariantDraft => ({
        id: str(variant.id),
        color: str(variant.color),
        size: str(variant.size),
        configuration: str(variant.configuration),
        sku: str(variant.sku),
        price: num(variant.price),
        oldPrice: num(variant.old_price),
        priceOnRequest: Boolean(variant.price_on_request),
        available: variant.available !== false,
        ...(imageByVariant.get(str(variant.id)) ? { image: imageByVariant.get(str(variant.id)) } : {}),
      }),
    ),
  };
}

async function mapCategory(row: Row): Promise<ShopCategoryDraft> {
  const slides = await query(
    "SELECT id, title, image_id FROM shop_category_carousel WHERE shop_category_id = $1 ORDER BY sort_order, id",
    [row.id],
  );
  return {
    id: str(row.id),
    name: str(row.name),
    slug: str(row.slug),
    description: str(row.description),
    mainImage: placement(row.cover_image_id),
    carousel: slides.slice(0, 1).map((slide) => ({
      id: str(slide.id),
      image: placement(slide.image_id),
    })),
    sortOrder: num(row.sort_order) ?? 0,
    showInMenu: Boolean(row.show_in_menu),
    seoTitle: str(row.seo_seo_title),
    seoDescription: str(row.seo_seo_description),
  };
}

function withCarousel(draft: ShopCategoryDraft | null): ShopCategoryDraft | null {
  if (draft == null) return null;
  const photo = (draft.carousel ?? []).find((slide) => slide.image);
  return {
    ...draft,
    carousel: photo?.image ? [{ id: photo.id, image: photo.image }] : [],
  };
}

async function presentCategory(row: Row, status = str(row.status)): Promise<EntityRecord<ShopCategoryDraft>> {
  const record = await present("shop-categories", str(row.id), await mapCategory(row), status);
  return {
    ...record,
    draft: withCarousel(record.draft)!,
    savedDraft: withCarousel(record.savedDraft),
    publishedSnapshot: withCarousel(record.publishedSnapshot),
  };
}

const TIRE_IQ_CATEGORY_COLUMNS = "id, name, slug, sort_order, status, seo_seo_title, seo_seo_description";

function mapTireIqCategory(row: Row) {
  return {
    id: str(row.id),
    name: str(row.name),
    slug: str(row.slug),
    sortOrder: num(row.sort_order) ?? 0,
    seoTitle: str(row.seo_seo_title),
    seoDescription: str(row.seo_seo_description),
  };
}

async function readTireIqCategoryForUpdate(id: string) {
  // Serialize the row and its overlay across saves and publication in the surrounding transaction.
  const [row] = await query(`SELECT ${TIRE_IQ_CATEGORY_COLUMNS} FROM tire_iq_categories WHERE id=$1 FOR UPDATE`, [Number(id)]);
  if (!row) throw new AdminClientError("not_found");
  const base = mapTireIqCategory(row);
  const record = await present("tire-iq-categories", id, base, str(row.status));
  return { base, record };
}

function mapArticle(row: Row): ArticleDraft {
  const taxonomy = Array.isArray(row.taxonomy)
    ? row.taxonomy.filter((value): value is string => typeof value === "string")
    : [];
  return {
    id: `article-${row.id}`,
    kind: "article",
    title: str(row.title),
    slug: str(row.slug),
    seoTitle: str(row.seo_seo_title),
    seoDescription: str(row.seo_seo_description),
    excerpt: str(row.excerpt),
    body: normalizeArticleBody(row.content),
    image: placement(row.featured_image_id, str(row.featured_image_alt ?? "")) ?? null,
    imageConfigured: row.featured_image_configured === true,
    gallery: [],
    showInMenu: Boolean(row.show_in_menu),
    menuOrder: num(row.menu_order) ?? 0,
    categoryId: row.tire_iq_category_id == null ? null : str(row.tire_iq_category_id),
    taxonomy,
  };
}

function section(eyebrow: unknown, title: unknown, lead: unknown) {
  return { eyebrow: str(eyebrow), title: str(title), lead: str(lead) };
}

async function mapPage(row: Row): Promise<PageDraft> {
  const key = str(row.key) as PageKey;
  const seoTitle = str(row.seo_seo_title);
  const seoDescription = str(row.seo_seo_description);
  const videoRows = key === "home" || key === "shop-home"
    ? await query("SELECT placement_key, media_id::text AS asset_id, focal_by_viewport, scale_by_viewport FROM cms_page_video_placements WHERE page_key = $1", [key])
    : [];
  const videos = new Map(videoRows.map((video) => [str(video.placement_key), {
    assetId: str(video.asset_id),
    focalByViewport: video.focal_by_viewport as VideoPlacement["focalByViewport"],
    scaleByViewport: video.scale_by_viewport as VideoPlacement["scaleByViewport"],
  }]));
  const recoveryCarousel = key === "delivery"
    ? await query("SELECT id, title, alt, image_id FROM pages_recovery_carousel_slides WHERE _parent_id=$1 ORDER BY _order, id", [row.id])
    : null;
  if (key === "home") {
    return {
      id: "home",
      seoTitle,
      seoDescription,
      hero: {
        ...section(row.home_hero_eyebrow, row.home_hero_title, row.home_hero_lead),
        image: placement(row.home_hero_image_id, str(row.home_hero_image_alt)),
        ...(videos.has("hero") ? { video: videos.get("hero") } : {}),
        primaryCta: { label: str(row.home_hero_primary_cta_label), href: str(row.home_hero_primary_cta_href) },
        secondaryCta: { label: str(row.home_hero_secondary_cta_label), href: str(row.home_hero_secondary_cta_href) },
        metricLabel: str(row.home_hero_metric_label),
        metricText: str(row.home_hero_metric_text),
      },
      directions: section(row.home_directions_eyebrow, row.home_directions_title, row.home_directions_lead),
      expertise: {
        ...section(row.home_expertise_eyebrow, row.home_expertise_title, row.home_expertise_lead),
        image: placement(row.home_expertise_image_id, str(row.home_expertise_image_alt)),
        ...(videos.has("expertise") ? { video: videos.get("expertise") } : {}),
        cta: { label: str(row.home_expertise_cta_label), href: str(row.home_expertise_cta_href) },
      },
      branding: {
        ...section(row.home_branding_eyebrow, row.home_branding_title, row.home_branding_lead),
        cta: { label: str(row.home_branding_cta_label), href: str(row.home_branding_cta_href) },
        beforeCaption: str(row.home_branding_before_caption),
        afterCaption: str(row.home_branding_after_caption),
        beforeImage: placement(row.home_branding_before_image_id, str(row.home_branding_before_image_alt)),
        afterImage: placement(row.home_branding_after_image_id, str(row.home_branding_after_image_alt)),
        ...(videos.has("branding") ? { video: videos.get("branding") } : {}),
      },
      shopCampaign: {
        ...section(row.home_shop_campaign_eyebrow, row.home_shop_campaign_title, row.home_shop_campaign_lead),
        image: placement(row.home_shop_campaign_image_id, str(row.home_shop_campaign_image_alt)),
        ...(videos.has("shopCampaign") ? { video: videos.get("shopCampaign") } : {}),
        cta: { label: str(row.home_shop_campaign_cta_label), href: str(row.home_shop_campaign_cta_href) },
      },
    };
  }
  if (key === "shop-home") {
    const [steps, carousel, vehicles, catalogTiles] = await Promise.all([
      query("SELECT * FROM pages_shop_order_steps WHERE _parent_id = $1 ORDER BY _order", [row.id]),
      query("SELECT * FROM pages_shop_category_carousel WHERE _parent_id = $1 ORDER BY _order", [row.id]),
      query("SELECT * FROM pages_shop_vehicles_slides WHERE _parent_id = $1 ORDER BY _order", [row.id]),
      query("SELECT * FROM pages_shop_catalog_tiles WHERE _parent_id = $1 ORDER BY _order, id", [row.id]),
    ]);
    const legacyCatalogTiles = catalogTiles.length > 0
      ? catalogTiles
      : await query("SELECT id, name, sort_order, show_in_menu, cover_image_id FROM shop_categories ORDER BY sort_order, id");
    return {
      id: "shop-home",
      seoTitle,
      seoDescription,
      hero: {
        ...section(row.shop_hero_eyebrow, row.shop_hero_title, row.shop_hero_lead),
        image: placement(row.shop_hero_image_id, str(row.shop_hero_image_alt)),
        ...(videos.has("hero") ? { video: videos.get("hero") } : {}),
        cta: { label: str(row.shop_hero_cta_label), href: str(row.shop_hero_cta_href) },
      },
      wheelsIntro: {
        ...section(row.shop_wheels_intro_eyebrow, row.shop_wheels_intro_title, row.shop_wheels_intro_lead),
        kicker: str(row.shop_wheels_intro_kicker),
      },
      homeCarousel: { diskCaption: str(row.shop_home_disk_carousel_caption) },
      orderSteps: steps.map((step) => ({ id: str(step.id), title: str(step.title), description: str(step.description) })),
      categoryCarousel: carousel.map((slide) => ({
        id: str(slide.id),
        kicker: str(slide.kicker),
        title: str(slide.title),
        action: str(slide.action),
        href: str(slide.href),
        alt: str(slide.alt),
        desktopImage: placement(slide.desktop_image_id),
        mobileImage: placement(slide.mobile_image_id),
      })),
      catalog: {
        copy: {
          eyebrow: str(row.shop_catalog_eyebrow),
          title: str(row.shop_catalog_title),
          lead: str(row.shop_catalog_lead),
          sectionTitle: str(row.shop_catalog_section_title),
        },
        tiles: legacyCatalogTiles.map((tile) => {
          const categoryId = str(tile.category_id ?? tile.id);
          const iconId = tile.icon_media_id ?? tile.image_media_id ?? tile.cover_image_id;
          return {
            categoryId,
            title: str(tile.title ?? tile.name),
            visible: tile.visible == null ? Boolean(tile.show_in_menu) : Boolean(tile.visible),
            carouselVisible: Boolean(tile.carousel_visible),
            homeCarouselCaption: str(tile.home_carousel_caption),
            sortOrder: num(tile._order ?? tile.sort_order) ?? 0,
            icon: placement(iconId, str(tile.icon_alt ?? tile.name)),
            carouselImage: placement(tile.carousel_image_media_id, str(tile.carousel_image_alt ?? tile.name)),
          };
        }),
      },
      vehicles: {
        ...section(row.shop_vehicles_eyebrow, row.shop_vehicles_title, row.shop_vehicles_lead),
        cta: { label: str(row.shop_vehicles_cta_label), href: str(row.shop_vehicles_cta_href) },
        slides: vehicles.map((slide) => ({
          id: str(slide.id),
          title: str(slide.title),
          alt: str(slide.alt),
          image: placement(slide.image_id),
        })),
      },
    };
  }
  const editorial = row.editorial_configured && EDITORIAL_STUB_PAGE_KEYS.has(key) ? {
    ...(row.editorial_heading_configured ? { featuresHeading: str(row.editorial_features_heading) } : {}),
    ...(row.editorial_features_configured ? { features: (await query("SELECT id, title, text FROM pages_editorial_features WHERE _parent_id=$1 ORDER BY _order, id", [row.id])).map((item) => ({ id: str(item.id), title: str(item.title), text: str(item.text) })) } : {}),
    ...(row.editorial_sections_configured ? { sections: (await query("SELECT id, heading, body FROM pages_editorial_sections WHERE _parent_id=$1 ORDER BY _order, id", [row.id])).map((item) => ({ id: str(item.id), heading: str(item.heading), body: str(item.body) })) } : {}),
    ...(row.editorial_notice_configured ? { notice: row.editorial_notice ? { body: str(row.editorial_notice) } : null } : {}),
    ...(row.editorial_proof_configured ? { proof: row.editorial_proof_title || row.editorial_proof_text || row.editorial_proof_image_id ? { title: str(row.editorial_proof_title), text: str(row.editorial_proof_text), image: placement(row.editorial_proof_image_id, str(row.editorial_proof_image_alt)) } : null } : {}),
    ...(row.editorial_cta_configured ? { cta: row.editorial_cta_label && row.editorial_cta_href ? { label: str(row.editorial_cta_label), href: str(row.editorial_cta_href), secondaryLabel: str(row.editorial_secondary_label), secondaryHref: str(row.editorial_secondary_href) } : null } : {}),
  } : {};
  const profile = key === "contact" ? await readSiteProfile({ query }) : null;
  const contactProfile = profile && {
    phone: profile.phone,
    email: profile.email,
    address: profile.address,
    channels: profile.channels,
    legalSummary: profile.legalSummary,
    priceNotice: profile.priceNotice,
    madeToOrderNotice: profile.madeToOrderNotice,
    requisites: profile.requisites,
    contactSurface: profile.contactSurface,
  };
  return {
    ...editorial,
    ...(recoveryCarousel ? {
      recoveryCarousel: recoveryCarousel.map((slide) => ({
        id: str(slide.id),
        title: str(slide.title),
        image: placement(slide.image_id, str(slide.alt)) ?? null,
      })),
    } : {}),
    id: key as Exclude<PageKey, "home" | "shop-home">,
    seoTitle,
    seoDescription,
    hero: {
      ...section(row.stub_hero_eyebrow, row.stub_hero_title, row.stub_hero_lead),
      image: placement(row.stub_hero_image_id, str(row.stub_hero_image_alt)),
    },
    ...(contactProfile ? { siteProfile: contactProfile } : {}),
    ...(isPageFormKey(key) ? { form: await readPageFormDraft({ query }, key) } : {}),
    documents: await readDocumentLinks("page", key),
  };
}

async function requireRow(table: string, id: string): Promise<Row> {
  const parsed = numericId(id);
  if (parsed == null) throw new AdminClientError("publish_blocked");
  const rows = await query(`SELECT * FROM ${table} WHERE id = $1`, [parsed]);
  const row = rows[0];
  if (row == null) throw new AdminClientError("publish_blocked");
  return row;
}

async function replaceValues(client: PoolClient, table: string, parentColumn: string, parentId: number, values: string[]) {
  await client.query(`DELETE FROM ${table} WHERE ${parentColumn} = $1`, [parentId]);
  for (const [index, value] of values.entries()) {
    await client.query(
      `INSERT INTO ${table} ("order", ${parentColumn}, value) VALUES ($1, $2, $3)`,
      [index, parentId, value],
    );
  }
}

export const TIRE_MODEL_PUBLISH_COLUMNS = [
  "name",
  "slug",
  "tire_type_id",
  "short_description",
  "full_description",
  "model_code",
  "show_in_menu",
  "menu_order",
  "status",
  "main_image_id",
  "tread_type",
  "series",
] as const;

async function replaceGallery(
  table: "tire_models_rels" | "wheel_models_rels" | "products_rels",
  parentId: number,
  images: { assetId: string }[],
  client?: PoolClient,
) {
  await query(`DELETE FROM ${table} WHERE parent_id = $1 AND path = 'gallery'`, [parentId], client);
  let order = 0;
  for (const image of images) {
    const mediaId = numericId(image.assetId);
    if (mediaId == null) continue;
    await query(
      `INSERT INTO ${table} ("order", parent_id, path, media_id) VALUES ($1, $2, 'gallery', $3)`,
      [order, parentId, mediaId],
      client,
    );
    order += 1;
  }
}

async function writeTireModel(client: PoolClient, draft: TireModelDraft, status: string) {
  const id = numericId(draft.id);
  if (id == null) throw new AdminClientError("publish_blocked");
  const description = plainText(draft.descriptionLong) === draft.descriptionLong ? lexical(draft.descriptionLong) : lexical(draft.descriptionLong);
  const modelAvailable = draft.available !== false;
  await client.query(
    `UPDATE tire_models SET name=$2, slug=$3, tire_type_id=$4, short_description=$5, full_description=$6::jsonb,
      model_code=$7, show_in_menu=$8, menu_order=$9, status=$10::enum_tire_models_status, published_at=CASE WHEN $10::enum_tire_models_status='published' THEN COALESCE(published_at, now()) ELSE published_at END, main_image_id=$11,
      tread_type=$12, series=COALESCE(NULLIF($13, ''), series), available=$14,
      seo_seo_title=$15, seo_seo_description=$16, updated_at=now()
     WHERE id=$1`,
    [
      id,
      draft.name,
      draft.slug,
      Number(draft.directionId),
      draft.descriptionShort,
      JSON.stringify(description),
      draft.modelCode || null,
      draft.showInMenu,
      draft.menuOrder,
      status,
      draft.mainImage ? Number(draft.mainImage.assetId) : null,
      draft.treadType || null,
      draft.brand,
      modelAvailable,
      draft.seoTitle ?? "",
      draft.seoDescription ?? "",
    ],
  );
  const keptSizeIds: number[] = [];
  for (const [sortOrder, size] of draft.sizes.entries()) {
    const sizeId = numericId(size.id);
    const loadIndexSingleNum = size.loadIndex ? num(size.loadIndex) ?? null : null;
    const loadIndexDualNum = size.loadIndexDual ? num(size.loadIndexDual) ?? null : null;
    const plyRatingNum = size.plyRating ? num(size.plyRating) ?? null : null;
    const standardRimNum = size.recommendedRim ? num(size.recommendedRim) ?? null : null;
    const fields = [
      size.size,
      size.size,
      size.sku || null,
      size.price ?? null,
      size.priceOnRequest,
      modelAvailable,
      size.rimDiameter ?? null,
      size.rimDiameter ?? null,
      size.loadIndex || null,
      loadIndexSingleNum,
      loadIndexDualNum,
      size.speedIndex || null,
      size.plyRating || null,
      plyRatingNum,
      size.overallDiameter ?? null,
      size.overallDiameter ?? null,
      size.sectionWidth ?? null,
      size.sectionWidth ?? null,
      size.treadDepth ?? null,
      size.pressureSingleKpa ?? null,
      size.pressureDualKpa ?? null,
      size.maxLoadSingleKg ?? null,
      size.maxLoadDualKg ?? null,
      size.recommendedRim || null,
      standardRimNum,
      sortOrder,
      status,
    ];
    if (sizeId == null) {
      const inserted = await client.query(
        `INSERT INTO tire_variants (
          tire_model_id, size, size_normalized, sku, price, price_on_request, available,
          rim_diameter, rim_diameter_in, load_index, load_index_single, load_index_dual,
          speed_index, ply_rating, ply_rating_pr, overall_diameter, overall_diameter_mm,
          section_width, section_width_mm, tread_depth_mm, pressure_single_kpa, pressure_dual_kpa,
          max_load_single_kg, max_load_dual_kg, recommended_rim, standard_rim_in, sort_order, status, published_at
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28, CASE WHEN $28::enum_tire_variants_status='published' THEN now() ELSE NULL END)
        RETURNING id`,
        [id, ...fields],
      );
      if (inserted.rows[0]?.id != null) keptSizeIds.push(Number(inserted.rows[0].id));
    } else {
      await client.query(
        `UPDATE tire_variants SET
          size=$2, size_normalized=$3, sku=$4, price=$5, price_on_request=$6, available=$7,
          rim_diameter=$8, rim_diameter_in=$9, load_index=$10, load_index_single=$11, load_index_dual=$12,
          speed_index=$13, ply_rating=$14, ply_rating_pr=$15, overall_diameter=$16, overall_diameter_mm=$17,
          section_width=$18, section_width_mm=$19, tread_depth_mm=$20, pressure_single_kpa=$21, pressure_dual_kpa=$22,
          max_load_single_kg=$23, max_load_dual_kg=$24, recommended_rim=$25, standard_rim_in=$26, sort_order=$27, status=$28::enum_tire_variants_status, published_at=CASE WHEN $28::enum_tire_variants_status='published' THEN COALESCE(published_at, now()) ELSE published_at END,
          updated_at=now()
         WHERE id=$1`,
        [sizeId, ...fields],
      );
      keptSizeIds.push(sizeId);
    }
  }
  if (keptSizeIds.length === 0) {
    await client.query("DELETE FROM tire_variants WHERE tire_model_id = $1", [id]);
  } else {
    await client.query(
      "DELETE FROM tire_variants WHERE tire_model_id = $1 AND NOT (id = ANY($2::int[]))",
      [id, keptSizeIds],
    );
  }
  const keptFeatureIds: string[] = [];
  for (const [index, feature] of (draft.features ?? []).entries()) {
    if (!feature.key) continue;
    keptFeatureIds.push(feature.id);
    const existing = await client.query("SELECT id FROM tire_models_features WHERE id = $1", [feature.id]);
    if (existing.rows.length > 0) {
      await client.query(
        "UPDATE tire_models_features SET title=$2, description=$3, key=$4, _order=$5 WHERE id=$1",
        [feature.id, feature.title, feature.description, feature.key, index],
      );
    } else {
      await client.query(
        `INSERT INTO tire_models_features (_order, _parent_id, id, key, title, description)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [index, id, feature.id, feature.key, feature.title, feature.description],
      );
    }
  }
  for (const [index, advantage] of draft.advantages.entries()) {
    if (!advantage.title.trim() && !advantage.description.trim()) continue;
    keptFeatureIds.push(advantage.id);
    const existing = await client.query("SELECT id FROM tire_models_features WHERE id = $1", [advantage.id]);
    if (existing.rows.length > 0) {
      await client.query(
        "UPDATE tire_models_features SET title=$2, description=$3, _order=$4 WHERE id=$1",
        [advantage.id, advantage.title, advantage.description, 100 + index],
      );
    } else {
      await client.query(
        `INSERT INTO tire_models_features (_order, _parent_id, id, key, title, description)
         VALUES ($1, $2, $3, 'handling', $4, $5)`,
        [100 + index, id, advantage.id, advantage.title, advantage.description],
      );
    }
  }
  if (keptFeatureIds.length === 0) {
    await client.query("DELETE FROM tire_models_features WHERE _parent_id = $1", [id]);
  } else {
    await client.query(
      "DELETE FROM tire_models_features WHERE _parent_id = $1 AND NOT (id = ANY($2::varchar[]))",
      [id, keptFeatureIds],
    );
  }
  await replaceGallery("tire_models_rels", id, draft.gallery, client);
  await replaceDocumentLinks("tire-model", str(draft.id), draft.documents ?? [], client);
  await replaceValues(client, "tire_models_positions", "parent_id", id, draft.selectionAxles);
  await replaceValues(client, "tire_models_application_types", "parent_id", id, draft.applicationTypes ?? []);
}

async function publishStatus(table: string, id: string, status: "published" | "archived" | "draft") {
  const publishedAt = status === "published" ? "COALESCE(published_at, now())" : "published_at";
  await query(`UPDATE ${table} SET status=$2, published_at=${publishedAt}, updated_at=now() WHERE id=$1`, [Number(id), status]);
}

async function hydrateRequests(rows: Row[]): Promise<LeadRequestRecord[]> {
  if (rows.length === 0) return [];
  const requestIds = rows.map((row) => Number(row.id)).filter(Number.isFinite);
  const itemRows = requestIds.length === 0
    ? []
    : await query(
        "SELECT * FROM requests_items WHERE _parent_id = ANY($1::int[]) ORDER BY _order, id",
        [requestIds],
      );
  const notificationRows = requestIds.length === 0
    ? []
    : await query(
        "SELECT request_id, status FROM request_email_notifications WHERE request_id = ANY($1::int[])",
        [requestIds],
      );
  const emailStatusByRequest = new Map(notificationRows.map((row) => [str(row.request_id), str(row.status)]));
  const telegramNotificationRows = requestIds.length === 0
    ? []
    : await query(
        "SELECT request_id, status FROM request_telegram_notifications WHERE request_id = ANY($1::int[])",
        [requestIds],
      );
  const telegramStatusByRequest = new Map(telegramNotificationRows.map((row) => [str(row.request_id), str(row.status)]));
  const itemsByParent = new Map<string, LeadRequestItem[]>();
  for (const item of itemRows) {
    const parentKey = str(item._parent_id);
    const list = itemsByParent.get(parentKey) ?? [];
    list.push({
      id: str(item.id),
      itemType: str(item.item_type),
      name: str(item.item_name),
      slug: str(item.item_slug),
      ...(str(item.parent_slug) ? { parentSlug: str(item.parent_slug) } : {}),
      ...(str(item.variant_label) ? { variantLabel: str(item.variant_label) } : {}),
      quantity: num(item.quantity) ?? 1,
      ...(num(item.price) != null ? { price: num(item.price) } : {}),
      priceOnRequest: item.price_on_request !== false,
      ...(str(item.url) ? { url: str(item.url) } : {}),
      ...(str(item.notes) ? { notes: str(item.notes) } : {}),
    });
    itemsByParent.set(parentKey, list);
  }
  return rows.map((row): LeadRequestRecord => {
    const id = str(row.id);
    return {
      id,
      status: (str(row.status) || "new") as LeadRequestStatus,
      clientType: str(row.client_type) || "company",
      name: str(row.name),
      phone: str(row.phone),
      ...(str(row.email) ? { email: str(row.email) } : {}),
      ...(str(row.city) ? { city: str(row.city) } : {}),
      ...(str(row.company_name) ? { companyName: str(row.company_name) } : {}),
      ...(str(row.inn) ? { inn: str(row.inn) } : {}),
      ...(str(row.position) ? { position: str(row.position) } : {}),
      ...(str(row.purchase_volume) ? { purchaseVolume: str(row.purchase_volume) } : {}),
      ...(str(row.preferred_contact) ? { preferredContact: str(row.preferred_contact) } : {}),
      ...(str(row.message) ? { message: str(row.message) } : {}),
      ...(row.form_answers != null && typeof row.form_answers === "object" && !Array.isArray(row.form_answers)
        ? { formAnswers: Object.fromEntries(Object.entries(row.form_answers as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === "string")) }
        : {}),
      ...(typeof row.attachment_url === "string" && /^https?:\/\//i.test(row.attachment_url)
        ? { attachmentUrl: row.attachment_url }
        : {}),
      ...(emailStatusByRequest.has(id)
        ? { emailNotificationStatus: emailStatusByRequest.get(id) as LeadRequestRecord["emailNotificationStatus"] }
        : {}),
      ...(telegramStatusByRequest.has(id)
        ? { telegramNotificationStatus: telegramStatusByRequest.get(id) as LeadRequestRecord["telegramNotificationStatus"] }
        : {}),
      sourceForm: str(row.source_form) || "contact",
      ...(str(row.source_page) ? { sourcePage: str(row.source_page) } : {}),
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : str(row.created_at),
      updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : str(row.updated_at),
      items: itemsByParent.get(id) ?? [],
    };
  });
}

export function createPostgresAdminClient(account: AuthenticatedAccount): AdminClient {
  const session: AdminSession = {
    login: account.login,
    role: account.role,
    capabilities: account.capabilities ?? [],
  };
  const actor: AdminUser = {
    id: account.id,
    login: account.login,
    role: account.role,
    disabled: false,
    capabilities: session.capabilities,
  };

  function requirePermission(action: EditorAction): void {
    if (!canEditorPerform(session, action)) throw new AdminClientError("forbidden");
  }

  function requireCatalogOrPages(): void {
    if (canEditorPerform(session, "edit_catalog") || canEditorPerform(session, "edit_site_pages")) return;
    throw new AdminClientError("forbidden");
  }

  async function loadPacks(): Promise<ChangeSet[]> {
    const rows = await query("SELECT pack FROM cms_change_sets");
    return rows.map((row) => row.pack as ChangeSet);
  }

  async function upsertPack(pack: ChangeSet): Promise<void> {
    await query(
      `INSERT INTO cms_change_sets (id, pack) VALUES ($1, $2::jsonb)
       ON CONFLICT (id) DO UPDATE SET pack = EXCLUDED.pack`,
      [pack.id, JSON.stringify(pack)],
    );
  }

  async function lockChangeSets(): Promise<void> {
    await query("SELECT pg_advisory_xact_lock(84201933, 1)");
  }

  async function mutatePacks(fn: (state: ChangeSetState) => void): Promise<ChangeSetState> {
    await lockChangeSets();
    const state: ChangeSetState = {
      session,
      users: [actor],
      changeSets: await loadPacks(),
      assets: [],
    };
    fn(state);
    for (const pack of state.changeSets) await upsertPack(pack);
    return state;
  }

  async function rememberMutation(input: Parameters<typeof recordEditorMutation>[1]): Promise<void> {
    await mutatePacks((state) => recordEditorMutation(state, input));
  }

  async function releaseLocks(entityType: StatusEntity, entityId: string): Promise<void> {
    await mutatePacks((state) => cancelOverlappingPacks(state, entityType, entityId, new Date(), session.login));
  }

  async function requirePack(id: string): Promise<ChangeSet> {
    const rows = await query("SELECT pack FROM cms_change_sets WHERE id = $1", [id]);
    const pack = rows[0]?.pack as ChangeSet | undefined;
    if (pack == null) throw new AdminClientError("publish_blocked");
    return pack;
  }

  const adminClient: AdminClient = {
    async getSession() {
      return session;
    },
    async getSeoOverview() {
      requireCatalogOrPages();
      return readSeoOverview(query, session);
    },
    async getSeoBuildReport() {
      if (session.role !== "admin") throw new AdminClientError("forbidden");
      return readSeoBuildReport();
    },
    async storageNotice() {
      return null;
    },
    async listTireDirections() {
      requirePermission("edit_catalog");
      const rows = await query("SELECT * FROM tire_types ORDER BY COALESCE(sort_order, 0), name, id");
      const items: (TireDirection & { sortOrder: number })[] = [];
      for (const row of rows) {
        const record = await present("tire-directions", str(row.id), await mapDirection(row), str(row.status));
        items.push({
          id: record.id,
          name: record.draft.name,
          slug: record.draft.slug,
          status: documentStatus(record),
          hasUnpublishedDraft: record.publishedSnapshot != null && !sameJson(record.draft, record.publishedSnapshot),
          imageAssetId: record.draft.mainImage?.assetId ?? null,
          sortOrder: record.draft.sortOrder ?? 0,
        });
      }
      return items.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "ru"));
    },
    async createTireDirection(input) {
      requirePermission("create_catalog_structure");
      const slug = slugifyTitle(input.name);
      if (!isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      const rows = await query(
        "INSERT INTO tire_types (name, slug, show_in_menu, status) VALUES ($1, $2, $3, 'draft') RETURNING *",
        [input.name.trim(), slug, true],
      );
      const record = await present("tire-directions", str(rows[0].id), await mapDirection(rows[0]), "draft");
      await rememberMutation({
        entityType: "tire-direction",
        entityId: record.id,
        entityTitle: input.name.trim(),
        operation: "create",
        before: null,
        after: record.draft,
      });
      return record;
    },
    async getTireDirection(id) {
      requirePermission("edit_catalog");
      const row = await requireRow("tire_types", id);
      return present("tire-directions", id, await mapDirection(row), str(row.status));
    },
    async saveTireDirection(id, draft, expectedSavedDraft?: unknown) {
      requirePermission("edit_catalog");
      if (!isValidSlug(draft.slug)) throw new AdminClientError("invalid_slug");
      const current = await this.getTireDirection(id);
      assertDraftVersion(expectedSavedDraft, current.savedDraft);
      const next = { ...draft, id };
      await writeOverlay("tire-directions", id, next);
      await rememberMutation({
        entityType: "tire-direction",
        entityId: id,
        entityTitle: entityTitle(next, id),
        operation: current.publishedSnapshot == null ? "create" : "update",
        before: current.savedDraft ?? current.publishedSnapshot,
        after: next,
      });
      return this.getTireDirection(id);
    },
    async publishTireDirection(id) {
      requirePermission("publish");
      const current = await this.getTireDirection(id);
      const draft = assertSaved(current);
      if (tireDirectionPublishBlockers(draft).length > 0) throw new AdminClientError("publish_blocked");
      await applyPendingMediaReplacements(draft);
      const transactionClient = getTransactionClient();
      const client = transactionClient ?? await getPool().connect();
      try {
        if (!transactionClient) await client.query("BEGIN");
        await client.query(
          "UPDATE tire_types SET name=$2, slug=$3, description=$4, short_description=$5, sort_order=$6, show_in_menu=$7, cover_image_id=$8, seo_seo_title=$9, seo_seo_description=$10, status='published', published_at=COALESCE(published_at, now()), updated_at=now() WHERE id=$1",
          [
            Number(id),
            draft.name,
            draft.slug,
            draft.description,
            draft.shortDescription,
            draft.sortOrder,
            draft.showInMenu,
            draft.mainImage ? Number(draft.mainImage.assetId) : null,
            draft.seoTitle ?? "",
            draft.seoDescription ?? "",
          ],
        );
        if (!transactionClient) await client.query("COMMIT");
      } catch (error) {
        if (!transactionClient) await client.query("ROLLBACK");
        throw error;
      } finally {
        if (!transactionClient) client.release();
      }
      await clearOverlay("tire-directions", id, true);
      await releaseLocks("tire-direction", id);
      return this.getTireDirection(id);
    },
    async hideTireDirection(id) {
      requirePermission("hide");
      await publishStatus("tire_types", id, "archived");
      return this.getTireDirection(id);
    },
    async deleteTireDirection(id) {
      requirePermission("delete");
      const children = await query("SELECT id FROM tire_models WHERE tire_type_id = $1 LIMIT 1", [Number(id)]);
      if (children.length > 0) throw new AdminClientError("publish_blocked");
      const row = await requireRow("tire_types", id);
      if (str(row.status) === "published") throw new AdminClientError("publish_blocked");
      await query("DELETE FROM tire_types WHERE id = $1", [Number(id)]);
    },
    async listTireModels() {
      requirePermission("edit_catalog");
      const rows = await query("SELECT * FROM tire_models ORDER BY COALESCE(menu_order, 0), name, id");
      const items: TireModelListItem[] = [];
      for (const row of rows) {
        const record = await present("tire-models", str(row.id), await mapTireModel(row), str(row.status));
        const direction = await query("SELECT name FROM tire_types WHERE id = $1", [Number(record.draft.directionId)]);
        items.push({
          id: record.id,
          name: record.draft.name,
          directionId: record.draft.directionId,
          directionName: str(direction[0]?.name),
          sizeCount: record.draft.sizes.length,
          status: documentStatus(record),
          hasUnpublishedDraft: record.publishedSnapshot != null && !sameJson(record.draft, record.publishedSnapshot),
          imageAssetId: record.draft.mainImage?.assetId ?? null,
          menuOrder: record.draft.menuOrder ?? 0,
        });
      }
      return items.sort((a, b) => (a.menuOrder ?? 0) - (b.menuOrder ?? 0) || a.name.localeCompare(b.name, "ru"));
    },
    async getTireModel(id) {
      requirePermission("edit_catalog");
      const row = await requireRow("tire_models", id);
      return present("tire-models", id, await mapTireModel(row), str(row.status)) as Promise<TireModelRecord>;
    },
    async createTireModel(input) {
      requirePermission("create_catalog_items");
      const slug = slugifyTitle(input.name);
      if (!isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      const rows = await query(
        "INSERT INTO tire_models (name, slug, tire_type_id, status) VALUES ($1, $2, $3, 'draft') RETURNING *",
        [input.name.trim(), slug, Number(input.directionId)],
      );
      const record = await present("tire-models", str(rows[0].id), await mapTireModel(rows[0]), "draft") as TireModelRecord;
      await rememberMutation({
        entityType: "tire-model",
        entityId: record.id,
        entityTitle: input.name.trim(),
        operation: "create",
        before: null,
        after: record.draft,
      });
      return record;
    },
    async saveTireModel(id, draft, expectedSavedDraft?: unknown) {
      requirePermission("edit_catalog");
      const currentRow = await requireRow("tire_models", id);
      if (str(currentRow.status) === "published" && draft.slug !== str(currentRow.slug)) throw new AdminClientError("invalid_slug");
      if (!isValidSlug(draft.slug)) throw new AdminClientError("invalid_slug");
      const current = await this.getTireModel(id);
      assertDraftVersion(expectedSavedDraft, current.savedDraft);
      const next = { ...draft, id };
      await writeOverlay("tire-models", id, next);
      await rememberMutation({
        entityType: "tire-model",
        entityId: id,
        entityTitle: entityTitle(next, id),
        operation: current.publishedSnapshot == null ? "create" : "update",
        before: current.savedDraft ?? current.publishedSnapshot,
        after: next,
      });
      return this.getTireModel(id);
    },
    async publishTireModel(id) {
      requirePermission("publish");
      const current = await this.getTireModel(id);
      const draft = assertSaved(current);
      const directions = await query("SELECT id FROM tire_types WHERE id = $1", [Number(draft.directionId)]);
      if (tireModelPublishBlockers(draft, directions.length > 0).length > 0) throw new AdminClientError("publish_blocked");
      await applyPendingMediaReplacements(draft);
      const transactionClient = getTransactionClient();
      const client = transactionClient ?? await getPool().connect();
      try {
        if (!transactionClient) await client.query("BEGIN");
        await writeTireModel(client, draft, "published");
        if (!transactionClient) await client.query("COMMIT");
      } catch (error) {
        if (!transactionClient) await client.query("ROLLBACK");
        throw error;
      } finally {
        if (!transactionClient) client.release();
      }
      await clearOverlay("tire-models", id, true);
      await releaseLocks("tire-model", id);
      return this.getTireModel(id);
    },
    async hideTireModel(id) {
      requirePermission("hide");
      await publishStatus("tire_models", id, "archived");
      return this.getTireModel(id);
    },
    async deleteTireModel(id) {
      requirePermission("delete");
      const row = await requireRow("tire_models", id);
      if (str(row.status) === "published") throw new AdminClientError("publish_blocked");
      await clearOverlay("tire-models", id);
      await releaseLocks("tire-model", id);
      await query("DELETE FROM cms_document_links WHERE entity_type = 'tire-model' AND entity_id = $1", [str(id)]);
      // The relation uses ON DELETE SET NULL, but tire_variants.tire_model_id is NOT NULL.
      // Remove dependent variants before deleting their model.
      await query("DELETE FROM tire_variants WHERE tire_model_id = $1", [Number(id)]);
      await query("DELETE FROM tire_models WHERE id = $1", [Number(id)]);
    },
    async createAsset(file) {
      requirePermission("edit_catalog");
      const body = bufferFromUpload(file);
      try {
        const objectStore = getObjectStore();
        await assertMediaUploadReady(objectStore, () => query("SELECT 1"));
        await retryQueuedMediaCleanup(query, objectStore);
        return await uploadAndPersistMedia(
          objectStore,
          { name: file.name, mimeType: file.mimeType, body },
          async (stored) => {
            const rows = await query(
              "INSERT INTO media (title, alt, filename, mime_type, url, object_key, declared_mime_type, sha256, filesize) VALUES ($1, '', $2, $3, $4, $5, $6, $7, $8) RETURNING id",
              [stored.name, stored.key.split("/").pop(), stored.mimeType, stored.url, stored.key, stored.declaredMimeType, stored.sha256, stored.byteSize],
            );
            return { id: str(rows[0].id) };
          },
          async (key) => {
            await query(
              "INSERT INTO cms_media_cleanup (object_key, reason) VALUES ($1, 'media_metadata_insert_failed') ON CONFLICT (object_key) DO NOTHING",
              [key],
            );
          },
        );
      } catch (error) {
        if (error instanceof MediaRejected) {
          if (error.code === "database_save_failed") {
            const cause = error.cause;
            const databaseCode = adminCodeFromDatabaseError(cause);
            console.error(JSON.stringify({
              event: "admin.media_metadata_save_failed",
              errorClass: cause instanceof Error ? cause.name : "unknown",
              ...(databaseCode ? { databaseCode: (cause as { code: string }).code } : {}),
            }));
          }
          throw new AdminClientError(error.code);
        }
        if (error instanceof MediaCleanupRequired) {
          console.error("media.cleanup_pending", { key: error.key, cleanupRecorded: error.cleanupRecorded });
          throw new AdminClientError("media_cleanup_pending");
        }
        if (error instanceof AdminClientError) throw error;
        const databaseCode = adminCodeFromDatabaseError(error);
        console.error(JSON.stringify({
          event: "admin.media_upload_failed",
          errorClass: error instanceof Error ? error.name : "unknown",
          ...(databaseCode ? { databaseCode: (error as { code: string }).code } : {}),
        }));
        throw new AdminClientError(databaseCode ?? "internal_error");
      }
    },
    async replaceAsset(id, file) {
      requirePermission("edit_catalog");
      const targetId = numericId(id);
      if (targetId == null) throw new AdminClientError("publish_blocked");
      const body = bufferFromUpload(file);
      try {
        const objectStore = getObjectStore();
        await assertMediaUploadReady(objectStore, () => query("SELECT 1"));
        await retryQueuedMediaCleanup(query, objectStore);
        return await uploadAndPersistMedia(
          objectStore,
          { name: file.name, mimeType: file.mimeType, body },
          async (stored) => {
            if (!stored.mimeType.startsWith("image/")) throw new MediaRejected("publish_blocked");
            return withTransaction(getPool(), async () => {
            const target = await query("SELECT id FROM media WHERE id = $1 FOR UPDATE", [targetId]);
            if (target.length === 0) throw new AdminClientError("publish_blocked");
            const previous = await query(
              `SELECT staged.id, staged.object_key FROM cms_media_replacements AS pending
               JOIN media AS staged ON staged.id = pending.staged_media_id
               WHERE pending.target_media_id = $1 FOR UPDATE OF staged`,
              [targetId],
            );
            const inserted = await query(
              "INSERT INTO media (title, alt, filename, mime_type, url, object_key, declared_mime_type, sha256, filesize) VALUES ($1, '', $2, $3, $4, $5, $6, $7, $8) RETURNING id",
              [stored.name, stored.key.split("/").pop(), stored.mimeType, stored.url, stored.key, stored.declaredMimeType, stored.sha256, stored.byteSize],
            );
            const stagedId = str(inserted[0].id);
            await query(
              `INSERT INTO cms_media_replacements (target_media_id, staged_media_id)
               VALUES ($1, $2)
               ON CONFLICT (target_media_id) DO UPDATE SET staged_media_id = EXCLUDED.staged_media_id, created_at = now()`,
              [targetId, Number(stagedId)],
            );
            if (previous.length > 0) {
              const previousId = str(previous[0].id);
              const previousKey = str(previous[0].object_key);
              if (previousKey.startsWith("bizon/media/")) {
                await query(
                  `INSERT INTO cms_media_cleanup (object_key, reason)
                   VALUES ($1, 'media_replacement_superseded') ON CONFLICT (object_key) DO NOTHING`,
                  [previousKey],
                );
              }
              await query("DELETE FROM media WHERE id = $1", [Number(previousId)]);
              if (previousKey.startsWith("bizon/media/")) {
                afterTransactionCommit(async () => {
                  try {
                    await objectStore.delete({ key: previousKey });
                    await query("DELETE FROM cms_media_cleanup WHERE object_key = $1", [previousKey]);
                  } catch {
                    console.error("media.superseded_replacement_cleanup_queued", { key: previousKey });
                  }
                });
              }
            }
              return { id, replacementAssetId: stagedId };
            });
          },
          async (key) => {
            await query(
              "INSERT INTO cms_media_cleanup (object_key, reason) VALUES ($1, 'media_metadata_insert_failed') ON CONFLICT (object_key) DO NOTHING",
              [key],
            );
          },
        );
      } catch (error) {
        if (error instanceof MediaRejected) {
          if (error.code === "database_save_failed") {
            const cause = error.cause;
            const databaseCode = adminCodeFromDatabaseError(cause);
            console.error(JSON.stringify({
              event: "admin.media_replacement_metadata_save_failed",
              errorClass: cause instanceof Error ? cause.name : "unknown",
              ...(databaseCode ? { databaseCode: (cause as { code: string }).code } : {}),
            }));
          }
          throw new AdminClientError(error.code);
        }
        if (error instanceof MediaCleanupRequired) {
          console.error("media.replacement_cleanup_pending", { key: error.key, cleanupRecorded: error.cleanupRecorded });
          throw new AdminClientError("media_cleanup_pending");
        }
        if (error instanceof AdminClientError) throw error;
        const databaseCode = adminCodeFromDatabaseError(error);
        console.error(JSON.stringify({
          event: "admin.media_replacement_failed",
          errorClass: error instanceof Error ? error.name : "unknown",
          ...(databaseCode ? { databaseCode: (error as { code: string }).code } : {}),
        }));
        throw new AdminClientError(databaseCode ?? "internal_error");
      }
    },
    async cancelAssetReplacement(id) {
      requirePermission("edit_catalog");
      const targetId = numericId(id);
      if (targetId == null) throw new AdminClientError("publish_blocked");
      const staged = await query(
        `SELECT media.id, media.object_key FROM cms_media_replacements AS pending
         JOIN media ON media.id = pending.staged_media_id
         WHERE pending.target_media_id = $1 FOR UPDATE OF media`,
        [targetId],
      );
      if (staged.length === 0) return;
      const stagedId = str(staged[0].id);
      const key = str(staged[0].object_key);
      if (key.startsWith("bizon/media/")) {
        await query(
          `INSERT INTO cms_media_cleanup (object_key, reason)
           VALUES ($1, 'media_replacement_cancelled') ON CONFLICT (object_key) DO NOTHING`,
          [key],
        );
      }
      await query("DELETE FROM cms_media_replacements WHERE target_media_id = $1", [targetId]);
      await query("DELETE FROM media WHERE id = $1", [Number(stagedId)]);
      if (key.startsWith("bizon/media/")) {
        afterTransactionCommit(async () => {
          try {
            await getObjectStore().delete({ key });
            await query("DELETE FROM cms_media_cleanup WHERE object_key = $1", [key]);
          } catch {
            console.error("media.cancelled_replacement_cleanup_queued", { key });
          }
        });
      }
    },
    async listAssets() {
      requireCatalogOrPages();
      const rows = await query(
        `SELECT media.id, COALESCE(staged.title, media.title) AS title,
          COALESCE(staged.title, media.filename) AS filename,
          COALESCE(staged.mime_type, media.mime_type) AS mime_type,
          COALESCE(staged.url, media.url) AS url,
          COALESCE(staged.created_at, media.created_at) AS created_at,
          media.video_status, media.video_metadata,
          (staged.id IS NOT NULL) AS replacement_pending
         FROM media
         LEFT JOIN cms_media_replacements AS pending ON pending.target_media_id = media.id
         LEFT JOIN media AS staged ON staged.id = pending.staged_media_id
         WHERE NOT EXISTS (SELECT 1 FROM cms_media_replacements AS hidden WHERE hidden.staged_media_id = media.id)
         ORDER BY media.id`,
      );
      const drafts = await query("SELECT collection, doc_id, draft FROM cms_drafts");
      const changeSets = await query("SELECT id, pack FROM cms_change_sets");
      const mediaIds = rows.map((row) => Number(row.id)).filter(Number.isFinite);
      const refs = mediaIds.length === 0 ? [] : await query(mediaUsageSql, [mediaIds, publicDocumentPageKeys]);
      const usagesByMedia = new Map<string, ReturnType<typeof toMediaUsageRecord>[]>();
      for (const ref of refs) {
        const usage = toMediaUsageRecord(ref as Parameters<typeof toMediaUsageRecord>[0]);
        usagesByMedia.set(usage.mediaId, [...(usagesByMedia.get(usage.mediaId) ?? []), usage]);
      }
      const result = [];
      for (const row of rows) {
        const id = str(row.id);
        const usages = [...(usagesByMedia.get(id) ?? [])];
        const usedBy: string[] = usages.map((usage) => `${usage.pageLabel} → ${usage.placementLabel}`);
        for (const draft of drafts) {
          if (hasMediaReference(draft.draft, id)) {
            const label = `Черновик: ${str(draft.collection)} / ${str(draft.doc_id)}`;
            usedBy.push(label);
            usages.push({
              id: `draft:${str(draft.collection)}:${str(draft.doc_id)}`,
              mediaId: id,
              topLevelKey: str(draft.collection),
              topLevelLabel: str(draft.collection),
              pageKey: str(draft.doc_id),
              pageLabel: label,
              placementKey: "draft.reference",
              placementLabel: "Черновик",
              state: "draft-unpublished",
              reviewRecommended: false,
              detachable: false,
            });
          }
        }
        for (const pack of changeSets) {
          if (hasMediaReference(pack.pack, id)) {
            const label = `Пакет изменений: ${str(pack.id)}`;
            usedBy.push(label);
            usages.push({
              id: `change-set:${str(pack.id)}`,
              mediaId: id,
              topLevelKey: "change-sets",
              topLevelLabel: "Пакеты изменений",
              pageKey: str(pack.id),
              pageLabel: label,
              placementKey: "change-set.reference",
              placementLabel: "Несохранённое изменение",
              state: "draft-unpublished",
              reviewRecommended: false,
              detachable: false,
            });
          }
        }
        result.push({
          id,
          name: str(row.title || row.filename),
          mimeType: str(row.mime_type),
          dataUrl: str(row.url),
          ...(row.created_at ? { createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : str(row.created_at) } : {}),
          usages,
          usedBy: [...new Set(usedBy)],
          replacementPending: row.replacement_pending === true,
          ...(row.video_status ? { videoStatus: str(row.video_status) as "uploading" | "processing" | "ready" | "failed" } : {}),
          ...(row.video_metadata && typeof row.video_metadata === "object" ? { videoMetadata: row.video_metadata } : {}),
        });
      }
      return result;
    },
    async detachAssetUsage(id, usageId) {
      requirePermission("delete");
      const mediaId = numericId(id);
      if (mediaId == null || !usageId) throw new AdminClientError("publish_blocked");
      await query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
      await query("SELECT id FROM media WHERE id = $1 FOR UPDATE", [mediaId]);
      const candidates = await query(mediaUsageSql, [[mediaId], publicDocumentPageKeys]);
      const candidate = candidates.find((row) => str(row.usage_id) === usageId);
      if (!candidate || candidate.detachable !== true || !candidate.source_key) throw new AdminClientError("conflict");
      const detached = await detachStoredMediaReference(query, String(mediaId), str(candidate.source_key));
      if (!detached) throw new AdminClientError("conflict");
    },
    async deleteAsset(id) {
      requirePermission("delete");
      await query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
      const mediaRows = await query("SELECT object_key, filename, title, mime_type, video_status FROM media WHERE id = $1 FOR UPDATE", [Number(id)]);
      if (mediaRows.length === 0) return;
      const objectKey = str(mediaRows[0].object_key);
      if (!objectKey) throw new AdminClientError("media_storage_key_missing");
      const objectKeys = str(mediaRows[0].mime_type) === "video/mp4"
        ? [objectKey, `${objectKey.slice(0, objectKey.lastIndexOf("/"))}/1080.mp4`, `${objectKey.slice(0, objectKey.lastIndexOf("/"))}/720.mp4`, `${objectKey.slice(0, objectKey.lastIndexOf("/"))}/poster.webp`]
        : [objectKey];
      await removePendingMediaReplacement(
        query,
        id,
        afterTransactionCommit,
        async (key) => getObjectStore().delete({ key }),
      );
      await unlinkStoredMediaReferences(query, id);
      for (const key of objectKeys) await query(
        `INSERT INTO cms_media_cleanup (object_key, reason)
         VALUES ($1, 'media_delete_requested')
         ON CONFLICT (object_key) DO UPDATE SET reason = EXCLUDED.reason`,
        [key],
      );
      await query("DELETE FROM media WHERE id = $1", [Number(id)]);
      await query(
        `INSERT INTO cms_media_deletion_history
          (media_id, filename, mime_type, object_key, deleted_by_user_id, deleted_by_login)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [String(id), str(mediaRows[0].title || mediaRows[0].filename), str(mediaRows[0].mime_type), objectKey, actor.id, actor.login],
      );
      afterTransactionCommit(async () => {
        for (const key of objectKeys) try {
          await getObjectStore().delete({ key });
          await query("DELETE FROM cms_media_cleanup WHERE object_key = $1", [key]);
        } catch {
          console.error("media.delete_retry_queued", { key });
        }
      });
    },
    async listMediaDeletionHistory(): Promise<MediaDeletionHistoryItem[]> {
      if (session.role !== "admin") throw new AdminClientError("forbidden");
      const rows = await query(
        "SELECT id, media_id, filename, deleted_by_login, deleted_at FROM cms_media_deletion_history ORDER BY deleted_at DESC, id DESC LIMIT 200",
      );
      return rows.map((row) => ({
        id: str(row.id),
        mediaId: str(row.media_id),
        filename: str(row.filename),
        deletedBy: str(row.deleted_by_login),
        deletedAt: new Date(str(row.deleted_at)).toISOString(),
      }));
    },
    async listWheelTypes() {
      requirePermission("edit_catalog");
      const rows = await query("SELECT * FROM wheel_types ORDER BY sort_order, name");
      const records = [];
      for (const row of rows) records.push(await present("wheel-types", str(row.id), mapWheelType(row), str(row.status)));
      return records;
    },
    async getWheelType(id) {
      requirePermission("edit_catalog");
      const row = await requireRow("wheel_types", id);
      return present("wheel-types", id, mapWheelType(row), str(row.status));
    },
    async createWheelType(input) {
      requirePermission("create_catalog_structure");
      const slug = slugifyTitle(input.name);
      if (!isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      const rows = await query("INSERT INTO wheel_types (name, slug, status) VALUES ($1, $2, 'draft') RETURNING *", [
        input.name.trim(),
        slug,
      ]);
      const record = await present("wheel-types", str(rows[0].id), mapWheelType(rows[0]), "draft");
      await rememberMutation({
        entityType: "wheel-type",
        entityId: record.id,
        entityTitle: input.name.trim(),
        operation: "create",
        before: null,
        after: record.draft,
      });
      return record;
    },
    async saveWheelType(id, draft, expectedSavedDraft?: unknown) {
      requirePermission("edit_catalog");
      if (!isValidSlug(draft.slug)) throw new AdminClientError("invalid_slug");
      const current = await this.getWheelType(id);
      assertDraftVersion(expectedSavedDraft, current.savedDraft);
      const next = { ...draft, id };
      await writeOverlay("wheel-types", id, next);
      await rememberMutation({
        entityType: "wheel-type",
        entityId: id,
        entityTitle: entityTitle(next, id),
        operation: current.publishedSnapshot == null ? "create" : "update",
        before: current.savedDraft ?? current.publishedSnapshot,
        after: next,
      });
      return this.getWheelType(id);
    },
    async publishWheelType(id) {
      requirePermission("publish");
      const current = await this.getWheelType(id);
      const draft = assertSaved(current);
      if (wheelTypePublishBlockers(draft).length > 0) throw new AdminClientError("publish_blocked");
      await applyPendingMediaReplacements(draft);
      await query(
        "UPDATE wheel_types SET name=$2, slug=$3, description=$4, short_description=$5, sort_order=$6, cover_image_id=$7, seo_seo_title=$8, seo_seo_description=$9, status='published', published_at=COALESCE(published_at, now()), updated_at=now() WHERE id=$1",
        [Number(id), draft.name, draft.slug, draft.description, draft.shortDescription ?? "", draft.sortOrder, draft.mainImage ? Number(draft.mainImage.assetId) : null, draft.seoTitle ?? "", draft.seoDescription ?? ""],
      );
      await clearOverlay("wheel-types", id, true);
      await releaseLocks("wheel-type", id);
      return this.getWheelType(id);
    },
    async hideWheelType(id) {
      requirePermission("hide");
      await publishStatus("wheel_types", id, "archived");
      return this.getWheelType(id);
    },
    async deleteWheelType(id) {
      requirePermission("delete");
      const children = await query("SELECT id FROM wheel_models WHERE wheel_type_id = $1 LIMIT 1", [Number(id)]);
      if (children.length > 0) throw new AdminClientError("publish_blocked");
      const row = await requireRow("wheel_types", id);
      if (str(row.status) === "published") throw new AdminClientError("publish_blocked");
      await clearOverlay("wheel-types", id);
      await releaseLocks("wheel-type", id);
      await query("DELETE FROM wheel_types WHERE id = $1", [Number(id)]);
    },
    async listWheelModels() {
      requirePermission("edit_catalog");
      const rows = await query("SELECT * FROM wheel_models ORDER BY COALESCE(menu_order, 0), name, id");
      const items = [];
      for (const row of rows) {
        const record = await present("wheel-models", str(row.id), await mapWheelModel(row), str(row.status));
        const type = await query("SELECT name FROM wheel_types WHERE id = $1", [Number(record.draft.wheelTypeId)]);
        items.push({
          id: record.id,
          name: record.draft.name,
          wheelTypeId: record.draft.wheelTypeId,
          typeName: str(type[0]?.name),
          status: documentStatus(record),
          hasUnpublishedDraft: record.publishedSnapshot != null && !sameJson(record.draft, record.publishedSnapshot),
          imageAssetId: record.draft.mainImage?.assetId ?? null,
          menuOrder: record.draft.menuOrder ?? 0,
        });
      }
      return items.sort((a, b) => (a.menuOrder ?? 0) - (b.menuOrder ?? 0) || a.name.localeCompare(b.name, "ru"));
    },
    async createWheelModel(input) {
      requirePermission("create_catalog_items");
      const slug = slugifyTitle(input.name);
      if (!isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      const rows = await query(
        "INSERT INTO wheel_models (name, slug, wheel_type_id, status) VALUES ($1, $2, $3, 'draft') RETURNING *",
        [input.name.trim(), slug, Number(input.wheelTypeId)],
      );
      const record = await present("wheel-models", str(rows[0].id), await mapWheelModel(rows[0]), "draft");
      await rememberMutation({
        entityType: "wheel-model",
        entityId: record.id,
        entityTitle: input.name.trim(),
        operation: "create",
        before: null,
        after: record.draft,
      });
      return record;
    },
    async getWheelModel(id) {
      requirePermission("edit_catalog");
      const row = await requireRow("wheel_models", id);
      return present("wheel-models", id, await mapWheelModel(row), str(row.status));
    },
    async saveWheelModel(id, draft, expectedSavedDraft?: unknown) {
      requirePermission("edit_catalog");
      if (!isValidSlug(draft.slug)) throw new AdminClientError("invalid_slug");
      const current = await this.getWheelModel(id);
      assertDraftVersion(expectedSavedDraft, current.savedDraft);
      const next = { ...draft, id };
      await writeOverlay("wheel-models", id, next);
      await rememberMutation({
        entityType: "wheel-model",
        entityId: id,
        entityTitle: entityTitle(next, id),
        operation: current.publishedSnapshot == null ? "create" : "update",
        before: current.savedDraft ?? current.publishedSnapshot,
        after: next,
      });
      return this.getWheelModel(id);
    },
    async publishWheelModel(id) {
      requirePermission("publish");
      const current = await this.getWheelModel(id);
      const draft = assertSaved(current);
      const types = await query("SELECT id FROM wheel_types WHERE id = $1", [Number(draft.wheelTypeId)]);
      if (wheelModelPublishBlockers(draft, types.length > 0).length > 0) throw new AdminClientError("publish_blocked");
      await applyPendingMediaReplacements(draft);
      const transactionClient = getTransactionClient();
      const client = transactionClient ?? await getPool().connect();
      const wheelAvailable = Boolean(draft.available);
      try {
        if (!transactionClient) await client.query("BEGIN");
        await client.query(
          `UPDATE wheel_models SET name=$2, slug=$3, wheel_type_id=$4, series=$5, design_style=$6, material=$7, construction_method=$8, fitment_notes=$9, short_description=$10, full_description=$11::jsonb, main_image_id=$12, show_in_menu=$13, menu_order=$14, available=$15, seo_seo_title=$16, seo_seo_description=$17, status='published', published_at=COALESCE(published_at, now()), updated_at=now() WHERE id=$1`,
          [
            Number(id),
            draft.name,
            draft.slug,
            Number(draft.wheelTypeId),
            draft.series,
            draft.designStyle || null,
            draft.material,
            draft.constructionMethod || null,
            draft.fitmentNotes,
            draft.descriptionShort,
            JSON.stringify(lexical(draft.descriptionLong)),
            draft.mainImage ? Number(draft.mainImage.assetId) : null,
            draft.showInMenu,
            draft.menuOrder,
            wheelAvailable,
            draft.seoTitle ?? "",
            draft.seoDescription ?? "",
          ],
        );
        const keptVariantIds: number[] = [];
        for (const variant of draft.variants) {
          const variantId = numericId(variant.id);
          const values = [
            variant.sizeLabel,
            variant.sku || null,
            variant.diameter ?? null,
            variant.width ?? null,
            variant.boltHoles ?? null,
            variant.pcd,
            variant.pcdMm ?? null,
            variant.offsetET ?? null,
            variant.centerBore ?? null,
            variant.loadRating || null,
            variant.weight ?? null,
            variant.color,
            variant.finish || null,
            variant.fastenerType || null,
            variant.fastenerMaterial || null,
            variant.sourceSpecification || null,
            variant.compatibleTireSizes || null,
            variant.price ?? null,
            variant.priceOnRequest,
            variant.available !== false,
          ];
          const columns = `size_label, sku, diameter, width, bolt_holes, pcd, pcd_mm, offset_e_t, center_bore, load_rating, weight, color, finish, fastener_type, fastener_material, source_specification, compatible_tire_sizes, price, price_on_request, available`;
          if (variantId == null) {
            const inserted = await client.query(
              `INSERT INTO wheel_variants (wheel_model_id, sort_order, ${columns}, status, published_at)
               VALUES (${Array.from({ length: 22 }, (_, index) => `$${index + 1}`).join(",")}, 'published', now()) RETURNING id`,
              [Number(id), keptVariantIds.length, ...values],
            );
            keptVariantIds.push(Number(inserted.rows[0].id));
          } else {
            await client.query(
              `UPDATE wheel_variants SET sort_order=$2, size_label=$3, sku=$4, diameter=$5, width=$6, bolt_holes=$7, pcd=$8, pcd_mm=$9, offset_e_t=$10, center_bore=$11, load_rating=$12, weight=$13, color=$14, finish=$15, fastener_type=$16, fastener_material=$17, source_specification=$18, compatible_tire_sizes=$19, price=$20, price_on_request=$21, available=$22, status='published', published_at=COALESCE(published_at, now()), updated_at=now() WHERE id=$1`,
              [variantId, keptVariantIds.length, ...values],
            );
            keptVariantIds.push(variantId);
          }
        }
        if (keptVariantIds.length === 0) {
          await client.query("DELETE FROM wheel_variants WHERE wheel_model_id = $1", [Number(id)]);
        } else {
          await client.query(
            "DELETE FROM wheel_variants WHERE wheel_model_id = $1 AND NOT (id = ANY($2::int[]))",
            [Number(id), keptVariantIds],
          );
        }
        await replaceGallery("wheel_models_rels", Number(id), draft.gallery, client);
        await replaceDocumentLinks("wheel-model", id, draft.documents ?? [], client);
        if (!transactionClient) await client.query("COMMIT");
      } catch (error) {
        if (!transactionClient) await client.query("ROLLBACK");
        throw error;
      } finally {
        if (!transactionClient) client.release();
      }
      await clearOverlay("wheel-models", id, true);
      await releaseLocks("wheel-model", id);
      return this.getWheelModel(id);
    },
    async hideWheelModel(id) {
      requirePermission("hide");
      await publishStatus("wheel_models", id, "archived");
      return this.getWheelModel(id);
    },
    async deleteWheelModel(id) {
      requirePermission("delete");
      const row = await requireRow("wheel_models", id);
      if (str(row.status) === "published") throw new AdminClientError("publish_blocked");
      await clearOverlay("wheel-models", id);
      await releaseLocks("wheel-model", id);
      await query("DELETE FROM cms_document_links WHERE entity_type = 'wheel-model' AND entity_id = $1", [str(id)]);
      // The Payload relation uses ON DELETE SET NULL, but wheel_variants.wheel_model_id
      // is NOT NULL. Remove the dependent variants before deleting their model.
      await query("DELETE FROM wheel_variants WHERE wheel_model_id = $1", [Number(id)]);
      await query("DELETE FROM wheel_models WHERE id = $1", [Number(id)]);
    },
    async listShopCategories() {
      requirePermission("edit_catalog");
      const rows = await query("SELECT * FROM shop_categories ORDER BY COALESCE(sort_order, 0), name, id");
      const records = [];
      for (const row of rows) records.push(await presentCategory(row));
      return records.sort((a, b) => (a.draft.sortOrder ?? 0) - (b.draft.sortOrder ?? 0) || a.draft.name.localeCompare(b.draft.name, "ru"));
    },
    async getShopCategory(id) {
      requirePermission("edit_catalog");
      const row = await requireRow("shop_categories", id);
      return presentCategory(row);
    },
    async createShopCategory(input) {
      requirePermission("create_catalog_structure");
      const slug = slugifyTitle(input.name);
      if (!isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      const rows = await query("INSERT INTO shop_categories (name, slug, status) VALUES ($1, $2, 'draft') RETURNING *", [
        input.name.trim(),
        slug,
      ]);
      const record = await presentCategory(rows[0], "draft");
      await rememberMutation({
        entityType: "shop-category",
        entityId: record.id,
        entityTitle: input.name.trim(),
        operation: "create",
        before: null,
        after: record.draft,
      });
      return record;
    },
    async saveShopCategory(id, draft, expectedSavedDraft?: unknown) {
      requirePermission("edit_catalog");
      if (!isValidSlug(draft.slug)) throw new AdminClientError("invalid_slug");
      const current = await this.getShopCategory(id);
      assertDraftVersion(expectedSavedDraft, current.savedDraft);
      const next = { ...draft, id };
      await writeOverlay("shop-categories", id, next);
      await rememberMutation({
        entityType: "shop-category",
        entityId: id,
        entityTitle: entityTitle(next, id),
        operation: current.publishedSnapshot == null ? "create" : "update",
        before: current.savedDraft ?? current.publishedSnapshot,
        after: next,
      });
      return this.getShopCategory(id);
    },
    async publishShopCategory(id) {
      requirePermission("publish");
      const current = await this.getShopCategory(id);
      const draft = assertSaved(current);
      if (wheelTypePublishBlockers(draft).length > 0) throw new AdminClientError("publish_blocked");
      await applyPendingMediaReplacements(draft);
      await query(
        "UPDATE shop_categories SET name=$2, slug=$3, description=$4, sort_order=$5, show_in_menu=$6, cover_image_id=$7, seo_seo_title=$8, seo_seo_description=$9, status='published', published_at=COALESCE(published_at, now()), updated_at=now() WHERE id=$1",
        [Number(id), draft.name, draft.slug, draft.description, draft.sortOrder, draft.showInMenu, draft.mainImage ? Number(draft.mainImage.assetId) : null, draft.seoTitle ?? "", draft.seoDescription ?? ""],
      );
      await query("DELETE FROM shop_category_carousel WHERE shop_category_id = $1", [Number(id)]);
      const photo = (draft.carousel ?? []).find((slide) => slide.image);
      if (photo?.image) {
        await query(
          "INSERT INTO shop_category_carousel (shop_category_id, sort_order, title, image_id) VALUES ($1, $2, $3, $4)",
          [Number(id), 0, "", Number(photo.image.assetId)],
        );
      }
      await clearOverlay("shop-categories", id, true);
      await releaseLocks("shop-category", id);
      return this.getShopCategory(id);
    },
    async hideShopCategory(id) {
      requirePermission("hide");
      const publishedProducts = await query(
        "SELECT id FROM products WHERE shop_category_id=$1 AND status='published' LIMIT 1",
        [Number(id)],
      );
      if (publishedProducts.length > 0) throw new AdminClientError("category_has_published_products");
      await publishStatus("shop_categories", id, "archived");
      return this.getShopCategory(id);
    },
    async deleteShopCategory(id) {
      requirePermission("delete");
      const children = await query("SELECT id FROM products WHERE shop_category_id = $1 LIMIT 1", [Number(id)]);
      if (children.length > 0) throw new AdminClientError("publish_blocked");
      const row = await requireRow("shop_categories", id);
      if (str(row.status) === "published") throw new AdminClientError("publish_blocked");
      await query("DELETE FROM shop_subcategories WHERE category_id = $1", [Number(id)]);
      await query("DELETE FROM shop_category_carousel WHERE shop_category_id = $1", [Number(id)]);
      await query("DELETE FROM shop_categories WHERE id = $1", [Number(id)]);
    },
    async listShopSubcategories(categoryId) {
      requirePermission("edit_catalog");
      const category = numericId(categoryId);
      if (category == null) throw new AdminClientError("invalid_slug");
      const rows = await query(
        "SELECT id, category_id, name, slug, sort_order FROM shop_subcategories WHERE category_id = $1 ORDER BY sort_order, name, id",
        [category],
      );
      return rows.map((row): ShopSubcategoryDraft => ({
        id: str(row.id), categoryId: str(row.category_id), name: str(row.name), slug: str(row.slug), sortOrder: num(row.sort_order) ?? 0,
      }));
    },
    async createShopSubcategory(input) {
      requirePermission("create_catalog_structure");
      const categoryId = numericId(input.categoryId);
      const name = input.name.trim();
      const slug = input.slug.trim();
      if (categoryId == null || !name || !isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      const category = await query("SELECT id FROM shop_categories WHERE id = $1", [categoryId]);
      if (category.length === 0) throw new AdminClientError("publish_blocked");
      const duplicate = await query(
        "SELECT id FROM shop_subcategories WHERE category_id = $1 AND (lower(name) = lower($2) OR lower(slug) = lower($3)) LIMIT 1",
        [categoryId, name, slug],
      );
      if (duplicate.length > 0) throw new AdminClientError("slug_taken");
      let rows: Row[];
      try {
        rows = await query(
          "INSERT INTO shop_subcategories (category_id, name, slug, sort_order) SELECT $1, $2, $3, COALESCE(MAX(sort_order), -1) + 1 FROM shop_subcategories WHERE category_id = $1 RETURNING id, category_id, name, slug, sort_order",
          [categoryId, name, slug],
        );
      } catch (error) {
        if (isUniqueViolation(error)) throw new AdminClientError("slug_taken");
        throw error;
      }
      const row = rows[0];
      return { id: str(row.id), categoryId: str(row.category_id), name: str(row.name), slug: str(row.slug), sortOrder: num(row.sort_order) ?? 0 };
    },
    async saveShopSubcategory(id, input) {
      requirePermission("create_catalog_structure");
      const subcategoryId = numericId(id);
      const name = input.name.trim();
      const slug = input.slug.trim();
      if (subcategoryId == null || !name || !isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      const current = await requireRow("shop_subcategories", id);
      const duplicate = await query(
        "SELECT id FROM shop_subcategories WHERE category_id = $1 AND id <> $2 AND (lower(name) = lower($3) OR lower(slug) = lower($4)) LIMIT 1",
        [Number(current.category_id), subcategoryId, name, slug],
      );
      if (duplicate.length > 0) throw new AdminClientError("slug_taken");
      let rows: Row[];
      try {
        rows = await query(
          "UPDATE shop_subcategories SET name = $2, slug = $3, updated_at = now() WHERE id = $1 RETURNING id, category_id, name, slug, sort_order",
          [subcategoryId, name, slug],
        );
      } catch (error) {
        if (isUniqueViolation(error)) throw new AdminClientError("slug_taken");
        throw error;
      }
      const row = rows[0];
      return { id: str(row.id), categoryId: str(row.category_id), name: str(row.name), slug: str(row.slug), sortOrder: num(row.sort_order) ?? 0 };
    },
    async deleteShopSubcategory(id) {
      requirePermission("delete");
      const subcategoryId = numericId(id);
      if (subcategoryId == null) throw new AdminClientError("invalid_slug");
      await query("SELECT id FROM shop_subcategories WHERE id = $1 FOR UPDATE", [subcategoryId]);
      const savedProduct = await query("SELECT id FROM products WHERE subcategory_id = $1 LIMIT 1", [subcategoryId]);
      const draftProduct = await query(
        "SELECT doc_id FROM cms_drafts WHERE collection = 'shop-products' AND draft->>'subcategoryId' = $1 LIMIT 1",
        [id],
      );
      if (savedProduct.length > 0 || draftProduct.length > 0) throw new AdminClientError("publish_blocked");
      const deleted = await query("DELETE FROM shop_subcategories WHERE id = $1 RETURNING id", [subcategoryId]);
      if (deleted.length === 0) throw new AdminClientError("not_found");
    },
    async listShopProducts() {
      requirePermission("edit_catalog");
      const rows = await query("SELECT * FROM products ORDER BY COALESCE(sort_order, 0), name, id");
      const items = [];
      for (const row of rows) {
        const record = await present("shop-products", str(row.id), await mapProduct(row), str(row.status));
        const category = await query("SELECT name, status FROM shop_categories WHERE id = $1", [Number(record.draft.categoryId)]);
        items.push({
          id: record.id,
          name: record.draft.name,
          categoryId: record.draft.categoryId,
          categoryName: str(category[0]?.name),
          categoryPublished: str(category[0]?.status) === "published",
          isPublished: record.publishedSnapshot != null && !record.hidden,
          subcategoryId: record.draft.subcategoryId,
          status: documentStatus(record),
          hasUnpublishedDraft: record.publishedSnapshot != null && !sameJson(record.draft, record.publishedSnapshot),
          imageAssetId: record.draft.mainImage?.assetId ?? null,
          sortOrder: record.draft.sortOrder ?? 0,
        });
      }
      return items.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, "ru"));
    },
    async createShopProduct(input) {
      requirePermission("create_catalog_items");
      const slug = slugifyTitle(input.name);
      if (!isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      const rows = await query(
        "INSERT INTO products (name, slug, shop_category_id, status) VALUES ($1, $2, $3, 'draft') RETURNING *",
        [input.name.trim(), slug, Number(input.categoryId)],
      );
      const record = await present("shop-products", str(rows[0].id), await mapProduct(rows[0]), "draft");
      await rememberMutation({
        entityType: "shop-product",
        entityId: record.id,
        entityTitle: input.name.trim(),
        operation: "create",
        before: null,
        after: record.draft,
      });
      return record;
    },
    async getShopProduct(id) {
      requirePermission("edit_catalog");
      const row = await requireRow("products", id);
      return present("shop-products", id, await mapProduct(row), str(row.status));
    },
    async saveShopProduct(id, draft, expectedSavedDraft?: unknown) {
      requirePermission("edit_catalog");
      if (!isValidSlug(draft.slug)) throw new AdminClientError("invalid_slug");
      if (draft.subcategoryId) {
        const subcategoryId = numericId(draft.subcategoryId);
        if (subcategoryId == null) throw new AdminClientError("publish_blocked");
        const subcategory = await query(
          "SELECT id FROM shop_subcategories WHERE id = $1 AND category_id = $2 FOR KEY SHARE",
          [subcategoryId, Number(draft.categoryId)],
        );
        if (subcategory.length === 0) throw new AdminClientError("publish_blocked");
      }
      const current = await this.getShopProduct(id);
      assertDraftVersion(expectedSavedDraft, current.savedDraft);
      const next = { ...draft, id };
      await writeOverlay("shop-products", id, next);
      await rememberMutation({
        entityType: "shop-product",
        entityId: id,
        entityTitle: entityTitle(next, id),
        operation: current.publishedSnapshot == null ? "create" : "update",
        before: current.savedDraft ?? current.publishedSnapshot,
        after: next,
      });
      return this.getShopProduct(id);
    },
    async publishShopProduct(id) {
      requirePermission("publish");
      const current = await this.getShopProduct(id);
      const draft = assertSaved(current);
      const categories = await query("SELECT id FROM shop_categories WHERE id = $1", [Number(draft.categoryId)]);
      if (shopProductPublishBlockers(draft, categories.length > 0).length > 0) throw new AdminClientError("publish_blocked");
      await applyPendingMediaReplacements(draft);
      if (draft.subcategoryId) {
        const subcategories = await query(
          "SELECT id FROM shop_subcategories WHERE id = $1 AND category_id = $2",
          [Number(draft.subcategoryId), Number(draft.categoryId)],
        );
        if (subcategories.length === 0) throw new AdminClientError("publish_blocked");
      }
      const productAvailable = draft.available !== false;
      const productSpecs = (draft.specifications ?? []).filter(
        (spec) => spec.label.trim().length > 0 && spec.value.trim().length > 0,
      );
      await query(
        "UPDATE products SET name=$2, slug=$3, shop_category_id=$4, subcategory_id=$5, short_description=$6, full_description=$7::jsonb, price=$8, old_price=$9, price_on_request=$10, main_image_id=$11, available=$12, sku=$13, brand=$14, material=$15, sort_order=$16, specifications=$17::jsonb, seo_seo_title=$18, seo_seo_description=$19, status='published', published_at=COALESCE(published_at, now()), updated_at=now() WHERE id=$1",
        [
          Number(id),
          draft.name,
          draft.slug,
          Number(draft.categoryId),
          draft.subcategoryId ? Number(draft.subcategoryId) : null,
          draft.descriptionShort,
          JSON.stringify(lexical(draft.descriptionLong)),
          draft.price ?? null,
          draft.oldPrice ?? null,
          draft.priceOnRequest,
          draft.mainImage ? Number(draft.mainImage.assetId) : null,
          productAvailable,
          draft.sku?.trim() || null,
          draft.brand?.trim() || null,
          draft.material?.trim() || null,
          draft.sortOrder ?? 0,
          JSON.stringify(productSpecs),
          draft.seoTitle ?? "",
          draft.seoDescription ?? "",
        ],
      );
      const keptVariantIds = draft.variants.map((variant) => variant.id);
      for (const [index, variant] of draft.variants.entries()) {
        await query(
          `INSERT INTO products_variants (_order, _parent_id, id, sku, color, size, configuration, price, old_price, price_on_request, available)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
           ON CONFLICT (id) DO UPDATE SET _order=$1, sku=$4, color=$5, size=$6, configuration=$7, price=$8, old_price=$9, price_on_request=$10, available=$11`,
          [
            index,
            Number(id),
            variant.id,
            variant.sku,
            variant.color,
            variant.size,
            variant.configuration ?? "",
            variant.price ?? null,
            variant.oldPrice ?? null,
            variant.priceOnRequest,
            productAvailable,
          ],
        );
        await query("DELETE FROM products_variants_rels WHERE parent_id = $1 AND path = 'image'", [variant.id]);
        if (variant.image) {
          const mediaId = numericId(variant.image.assetId);
          if (mediaId == null) throw new AdminClientError("publish_blocked");
          await query(
            `INSERT INTO products_variants_rels
              ("order", parent_id, path, media_id, alt, focal_x, focal_y, crop_x, crop_y, crop_width, crop_height)
             VALUES (0, $1, 'image', $2, $3, $4, $5, $6, $7, $8, $9)`,
            [
              variant.id,
              mediaId,
              variant.image.alt,
              variant.image.focalX,
              variant.image.focalY,
              variant.image.crop.x,
              variant.image.crop.y,
              variant.image.crop.width,
              variant.image.crop.height,
            ],
          );
        }
      }
      if (keptVariantIds.length === 0) {
        await query("DELETE FROM products_variants WHERE _parent_id = $1", [Number(id)]);
      } else {
        await query(
          "DELETE FROM products_variants WHERE _parent_id = $1 AND NOT (id = ANY($2::varchar[]))",
          [Number(id), keptVariantIds],
        );
      }
      await replaceGallery("products_rels", Number(id), draft.gallery ?? []);
      await clearOverlay("shop-products", id, true);
      await releaseLocks("shop-product", id);
      return this.getShopProduct(id);
    },
    async hideShopProduct(id) {
      requirePermission("hide");
      await publishStatus("products", id, "archived");
      return this.getShopProduct(id);
    },
    async deleteShopProduct(id) {
      requirePermission("delete");
      const row = await requireRow("products", id);
      if (str(row.status) === "published") throw new AdminClientError("publish_blocked");
      await clearOverlay("shop-products", id);
      await releaseLocks("shop-product", id);
      await query("DELETE FROM products WHERE id = $1", [Number(id)]);
    },
    async listPages() {
      requirePermission("edit_site_pages");
      const rows = await query("SELECT * FROM pages");
      const byKey = new Map(rows.map((row) => [str(row.key), row]));
      const pages = [];
      for (const key of PAGE_KEYS) {
        const row = byKey.get(key);
        if (row == null) continue;
        pages.push(await present("pages", key, await mapPage(row), str(row.status)));
      }
      return pages;
    },
    async getPage(key) {
      requirePermission("edit_site_pages");
      const rows = await query("SELECT * FROM pages WHERE key = $1", [key]);
      const row = rows[0];
      if (row == null) throw new AdminClientError("publish_blocked");
      return present("pages", key, await mapPage(row), str(row.status));
    },
    async savePage(key, draft, expectedSavedDraft?: unknown) {
      requirePermission("edit_site_pages");
      if (draft.id !== key) throw new AdminClientError("publish_blocked");
      validateRecoveryCarousel(draft);
      const current = await this.getPage(key);
      assertDraftVersion(expectedSavedDraft, current.savedDraft);
      const stored = key === "contact" && draft.id === "contact" && current.draft.id === "contact" && draft.siteProfile && current.draft.siteProfile
        ? {
            ...draft,
            siteProfile: {
              ...draft.siteProfile,
              legalSummary: current.draft.siteProfile.legalSummary,
              requisites: current.draft.siteProfile.requisites,
            },
          }
        : draft;
      await writeOverlay("pages", key, stored);
      await rememberMutation({
        entityType: "page",
        entityId: key,
        entityTitle: entityTitle(draft, key),
        operation: current.publishedSnapshot == null ? "create" : "update",
        before: current.savedDraft ?? current.publishedSnapshot,
        after: stored,
      });
      return this.getPage(key);
    },
    async saveSiteProfileSlice(patch: SiteProfileSlice) {
      const touchesLegal = patch.legalSummary !== undefined || patch.requisites !== undefined;
      if (!touchesLegal) throw new AdminClientError("publish_blocked");
      requirePermission("edit_site_pages");
      const current = await this.getPage("contact");
      if (current.draft.id !== "contact" || !current.draft.siteProfile) throw new AdminClientError("publish_blocked");
      const profile = {
        ...current.draft.siteProfile,
        ...(patch.legalSummary !== undefined ? { legalSummary: patch.legalSummary } : {}),
        ...(patch.requisites !== undefined ? { requisites: patch.requisites } : {}),
      };
      await writeOverlay("pages", "contact", { ...current.draft, siteProfile: profile });
      await writeSiteProfileSlice({ query }, patch);
      return this.getPage("contact");
    },
    async publishPage(key) {
      requirePermission("publish");
      const current = await this.getPage(key);
      const draft = assertSaved(current);
      validateRecoveryCarousel(draft, true);
      await applyPendingMediaReplacements(draft);
      await writePage(draft);
      await clearOverlay("pages", key, true);
      await releaseLocks("page", key);
      return this.getPage(key);
    },
    async hidePage(key) {
      requirePermission("hide");
      await query("UPDATE pages SET status='archived', updated_at=now() WHERE key=$1", [key]);
      return this.getPage(key);
    },
    async resetPage(key) {
      requirePermission("publish");
      await query("UPDATE pages SET status = 'draft', updated_at = now() WHERE key = $1", [key]);
      await clearOverlay("pages", key, true);
      return this.getPage(key);
    },
    async listMaterials() {
      requirePermission("edit_site_pages");
      const articles = await query(`SELECT tire_iq_articles.*,
        ARRAY(SELECT taxonomy.value FROM tire_iq_articles_taxonomy taxonomy
          WHERE taxonomy.parent_id = tire_iq_articles.id ORDER BY taxonomy."order") AS taxonomy
        FROM tire_iq_articles ORDER BY COALESCE(menu_order, 0), title, id`);
      const items = [];
      for (const row of articles) {
        const record = await present("materials", `article-${row.id}`, await mapArticle(row), str(row.status));
        items.push({
          id: record.id,
          title: record.draft.title,
          kind: record.draft.kind,
          status: documentStatus(record),
          hasUnpublishedDraft: record.publishedSnapshot != null && !sameJson(record.draft, record.publishedSnapshot),
          imageAssetId: record.draft.image?.assetId ?? null,
          menuOrder: record.draft.menuOrder ?? 0,
          categoryId: record.draft.categoryId ?? null,
        });
      }
      return items.sort((a, b) => (a.menuOrder ?? 0) - (b.menuOrder ?? 0) || a.title.localeCompare(b.title, "ru"));
    },
    async listTireIqCategories() {
      requirePermission("edit_site_pages");
      const rows = await query(`SELECT ${TIRE_IQ_CATEGORY_COLUMNS} FROM tire_iq_categories ORDER BY sort_order, name, id`);
      const categories: TireIqCategoryDraft[] = [];
      for (const row of rows) {
        const id = str(row.id);
        const record = await present("tire-iq-categories", id, mapTireIqCategory(row), str(row.status));
        categories.push({ ...record.draft, status: documentStatus(record), hasUnpublishedDraft: record.publishedSnapshot != null && !sameJson(record.draft, record.publishedSnapshot) });
      }
      return categories;
    },
    async createTireIqCategory(input) {
      requirePermission("edit_site_pages");
      const name = input.name.trim();
      const slug = input.slug?.trim() || slugifyTitle(name);
      if (!name || !isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      const sortOrder = Math.trunc(input.sortOrder ?? 0);
      const seo = readSeoInput(input);
      const [row] = await query(
        `INSERT INTO tire_iq_categories (name, slug, sort_order, seo_seo_title, seo_seo_description)
         VALUES ($1, $2, $3, $4, $5) RETURNING ${TIRE_IQ_CATEGORY_COLUMNS}`,
        [name, slug, sortOrder, seo.seoTitle, seo.seoDescription],
      );
      return { ...mapTireIqCategory(row), status: "draft" };
    },
    async saveTireIqCategory(id, draft) {
      requirePermission("edit_site_pages");
      const name = draft.name.trim();
      if (!name || !isValidSlug(draft.slug)) throw new AdminClientError("invalid_slug");
      const { record } = await readTireIqCategoryForUpdate(id);
      const next = { id, name, slug: draft.slug, sortOrder: Math.trunc(draft.sortOrder), ...readSeoInput(draft, record.draft) };
      if (record.publishedSnapshot != null) {
        await writeOverlay("tire-iq-categories", id, next);
        return { ...next, status: "on_site" as const, hasUnpublishedDraft: !sameJson(next, record.publishedSnapshot) };
      }
      const [row] = await query(
        `UPDATE tire_iq_categories SET name=$2, slug=$3, sort_order=$4,
           seo_seo_title=$5, seo_seo_description=$6, updated_at=now()
         WHERE id=$1 RETURNING ${TIRE_IQ_CATEGORY_COLUMNS}`,
        [Number(id), name, next.slug, next.sortOrder, next.seoTitle, next.seoDescription],
      );
      if (!row) throw new AdminClientError("not_found");
      if (record.hidden) await clearOverlay("tire-iq-categories", id);
      return { ...mapTireIqCategory(row), status: documentStatus(record), hasUnpublishedDraft: false };
    },
    async publishTireIqCategory(id) {
      requirePermission("publish");
      const { base, record } = await readTireIqCategoryForUpdate(id);
      const draft = record.draft;
      if (!draft.name.trim() || !isValidSlug(draft.slug)) throw new AdminClientError("publish_blocked");
      const seo = readSeoInput(draft, base);
      const [row] = await query(
        `UPDATE tire_iq_categories SET name=$2, slug=$3, sort_order=$4,
           seo_seo_title=$5, seo_seo_description=$6, status='published',
           published_at=COALESCE(published_at, now()), updated_at=now()
         WHERE id=$1 RETURNING ${TIRE_IQ_CATEGORY_COLUMNS}`,
        [Number(id), draft.name.trim(), draft.slug, Math.trunc(draft.sortOrder), seo.seoTitle, seo.seoDescription],
      );
      if (!row) throw new AdminClientError("not_found");
      await clearOverlay("tire-iq-categories", id);
      return { ...mapTireIqCategory(row), status: "on_site" };
    },
    async hideTireIqCategory(id) {
      requirePermission("hide");
      const children = await query("SELECT id FROM tire_iq_articles WHERE tire_iq_category_id=$1 AND status='published' LIMIT 1", [Number(id)]);
      if (children.length) throw new AdminClientError("publish_blocked");
      const [row] = await query(`UPDATE tire_iq_categories SET status='archived', updated_at=now() WHERE id=$1 RETURNING ${TIRE_IQ_CATEGORY_COLUMNS}`, [Number(id)]);
      if (!row) throw new AdminClientError("not_found");
      const record = await present("tire-iq-categories", id, mapTireIqCategory(row), str(row.status));
      return { ...record.draft, status: documentStatus(record) };
    },
    async deleteTireIqCategory(id) {
      requirePermission("delete");
      const children = await query("SELECT id FROM tire_iq_articles WHERE tire_iq_category_id=$1 LIMIT 1", [Number(id)]);
      if (children.length) throw new AdminClientError("publish_blocked");
      const [row] = await query("DELETE FROM tire_iq_categories WHERE id=$1 RETURNING id", [Number(id)]);
      if (!row) throw new AdminClientError("not_found");
    },
    async getMaterial(id) {
      requirePermission("edit_site_pages");
      const match = /^article-(\d+)$/.exec(id);
      if (!match) throw new AdminClientError("not_found");
      const [row] = await query(`SELECT tire_iq_articles.*,
        ARRAY(SELECT taxonomy.value FROM tire_iq_articles_taxonomy taxonomy
          WHERE taxonomy.parent_id = tire_iq_articles.id ORDER BY taxonomy."order") AS taxonomy
        FROM tire_iq_articles WHERE id = $1`, [Number(match[1])]);
      if (!row) throw new AdminClientError("not_found");
      return present("materials", id, await mapArticle(row), str(row.status));
    },
    async createMaterial(input) {
      requirePermission("edit_site_pages");
      const slug = slugifyTitle(input.title);
      if (!isValidSlug(slug)) throw new AdminClientError("invalid_slug");
      if (input.categoryId) {
        const [category] = await query("SELECT id FROM tire_iq_categories WHERE id=$1", [Number(input.categoryId)]);
        if (!category) throw new AdminClientError("publish_blocked");
      }
      const rows = await query("INSERT INTO tire_iq_articles (title, slug, content, status, tire_iq_category_id) VALUES ($1, $2, $3::jsonb, 'draft', $4) RETURNING *", [
        input.title.trim(),
        slug,
        JSON.stringify(lexical("")),
        input.categoryId ? Number(input.categoryId) : null,
      ]);
      const id = `article-${rows[0].id}`;
      const record = await present("materials", id, await mapArticle(rows[0]), "draft");
      await rememberMutation({
        entityType: "material",
        entityId: record.id,
        entityTitle: input.title.trim(),
        operation: "create",
        before: null,
        after: record.draft,
      });
      return record;
    },
    async saveMaterial(id, draft, expectedSavedDraft?: unknown) {
      requirePermission("edit_site_pages");
      if (!isValidSlug(draft.slug)) throw new AdminClientError("invalid_slug");
      if (draft.categoryId) {
        const [category] = await query("SELECT id FROM tire_iq_categories WHERE id=$1", [Number(draft.categoryId)]);
        if (!category) throw new AdminClientError("publish_blocked");
      }
      const current = await this.getMaterial(id);
      assertDraftVersion(expectedSavedDraft, current.savedDraft);
      const next = { ...draft, id, ...readSeoInput(draft, current.draft) };
      await writeOverlay("materials", id, next);
      await rememberMutation({
        entityType: "material",
        entityId: id,
        entityTitle: entityTitle(next, id),
        operation: current.publishedSnapshot == null ? "create" : "update",
        before: current.savedDraft ?? current.publishedSnapshot,
        after: next,
      });
      return this.getMaterial(id);
    },
    async publishMaterial(id) {
      requirePermission("publish");
      const current = await this.getMaterial(id);
      const draft = assertSaved(current);
      const seo = readSeoInput(draft, current.publishedSnapshot ?? {});
      if (articlePublishBlockers(draft).length > 0) throw new AdminClientError("publish_blocked");
      if (!draft.categoryId) throw new AdminClientError("publish_blocked");
      const [category] = await query("SELECT id FROM tire_iq_categories WHERE id=$1 AND status='published'", [Number(draft.categoryId)]);
      if (!category) throw new AdminClientError("publish_blocked");
      await applyPendingMediaReplacements(draft);
      const rawId = id.slice("article-".length);
      await query(
        `UPDATE tire_iq_articles SET title=$2, slug=$3, excerpt=$4, content=$5::jsonb, featured_image_id=$6,
           featured_image_alt=$7, featured_image_configured=$8, show_in_menu=$9, menu_order=$10,
           tire_iq_category_id=$11, seo_seo_title=$12, seo_seo_description=$13,
           status='published', published_at=COALESCE(published_at, now()), updated_at=now() WHERE id=$1`,
        [Number(rawId), draft.title, draft.slug, draft.excerpt, JSON.stringify(articleBodyToLexical(draft.body)),
          draft.image ? Number(draft.image.assetId) : null, draft.image?.alt ?? null, draft.imageConfigured,
          draft.showInMenu, draft.menuOrder, Number(draft.categoryId), seo.seoTitle, seo.seoDescription],
      );
      await clearOverlay("materials", id, true);
      await releaseLocks("material", id);
      return this.getMaterial(id);
    },
    async hideMaterial(id) {
      requirePermission("hide");
      const current = await this.getMaterial(id);
      await publishStatus("tire_iq_articles", id.slice("article-".length), "archived");
      return this.getMaterial(id);
    },
    async unpublishDocument(entityType, entityId) {
      requirePermission("publish");
      if (entityType === "page") {
        await query("UPDATE pages SET status='draft', updated_at=now() WHERE key=$1", [entityId]);
        return null;
      }

      const tableByEntity: Record<Exclude<StatusEntity, "page">, string> = {
        "tire-direction": "tire_types",
        "tire-model": "tire_models",
        "wheel-type": "wheel_types",
        "wheel-model": "wheel_models",
        "shop-category": "shop_categories",
        "shop-product": "products",
        material: "tire_iq_articles",
      };
      if (entityType === "shop-category") {
        const publishedProducts = await query(
          "SELECT id FROM products WHERE shop_category_id=$1 AND status='published' LIMIT 1",
          [Number(entityId)],
        );
        if (publishedProducts.length > 0) throw new AdminClientError("category_has_published_products");
      }
      const id = entityType === "material" ? entityId.replace(/^article-/, "") : entityId;
      await publishStatus(tableByEntity[entityType as Exclude<StatusEntity, "page">], id, "draft");
      return null;
    },
    async deleteMaterial(id) {
      requirePermission("delete");
      const current = await this.getMaterial(id);
      if (current.publishedSnapshot != null) throw new AdminClientError("publish_blocked");
      await query("DELETE FROM tire_iq_articles WHERE id = $1", [Number(id.slice("article-".length))]);
    },
    async listUsers() {
      requirePermission("manage_users");
      const rows = await query("SELECT id, email, name, role, status, cms_capabilities FROM users ORDER BY email");
      return rows.map(
        (row): AdminUser => ({
          id: str(row.id),
          login: str(row.email || row.name),
          role: sessionRole(row.role) ?? "viewer",
          disabled: str(row.status) !== "active",
          capabilities: parseCapabilities(row.cms_capabilities),
        }),
      );
    },
    async createUser(input) {
      requirePermission("manage_users");
      const capabilities = input.role === "editor" ? parseCapabilities(input.capabilities ?? []) : [];
      const rows = await query(
        `INSERT INTO users (name, email, role, status, hash, cms_capabilities, created_at, updated_at)
         VALUES ($1, $1, $2, 'active', $3, $4::jsonb, now(), now())
         RETURNING id, email, role, status, cms_capabilities`,
        [input.login, storedRole(input.role), hashPassword(input.password), JSON.stringify(capabilities)],
      );
      return {
        id: str(rows[0].id),
        login: str(rows[0].email),
        role: input.role,
        disabled: false,
        capabilities,
      };
    },
    async disableUser(id) {
      requirePermission("manage_users");
      const users = await this.listUsers();
      const user = users.find((item) => item.id === id);
      if (user == null) throw new AdminClientError("publish_blocked");
      if (user.login === session.login) throw new AdminClientError("cannot_disable_self");
      const admins = users.filter((item) => item.role === "admin" && !item.disabled);
      if (user.role === "admin" && admins.length <= 1) throw new AdminClientError("last_admin");
      await query("UPDATE users SET status = 'inactive', updated_at = now() WHERE id = $1", [Number(id)]);
      return { ...user, disabled: true };
    },
    async enableUser(id) {
      requirePermission("manage_users");
      if (typeof id !== "string" || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
        throw new AdminClientError("user_not_found");
      }
      const [row] = await query(
        `UPDATE users SET status = 'active', updated_at = now()
         WHERE id = $1 AND status = 'inactive'
         RETURNING id, email, name, role, cms_capabilities`,
        [Number(id)],
      );
      if (!row) throw new AdminClientError("conflict");
      // A returning user must sign in again, including for older disabled accounts.
      await query("DELETE FROM cms_auth_sessions WHERE user_id = $1", [Number(id)]);
      return {
        id: str(row.id),
        login: str(row.email || row.name),
        role: sessionRole(row.role) ?? "viewer",
        disabled: false,
        capabilities: parseCapabilities(row.cms_capabilities),
      };
    },
    async setUserRole(id, role) {
      requirePermission("manage_users");
      const users = await this.listUsers();
      const user = users.find((item) => item.id === id);
      if (user == null) throw new AdminClientError("publish_blocked");
      const admins = users.filter((item) => item.role === "admin" && !item.disabled);
      if (user.role === "admin" && role !== "admin" && admins.length <= 1) throw new AdminClientError("last_admin");
      const capabilities = role === "editor" ? user.capabilities : [];
      await query("UPDATE users SET role = $2, cms_capabilities = $3::jsonb, updated_at = now() WHERE id = $1", [
        Number(id),
        storedRole(role),
        JSON.stringify(capabilities),
      ]);
      return { ...user, role, capabilities };
    },
    async setUserCapabilities(userId, capabilities) {
      requirePermission("manage_users");
      const users = await this.listUsers();
      const user = users.find((item) => item.id === userId);
      if (user == null) throw new AdminClientError("publish_blocked");
      const next = user.role === "editor" ? parseCapabilities(capabilities) : [];
      await query("UPDATE users SET cms_capabilities = $2::jsonb, updated_at = now() WHERE id = $1", [
        Number(userId),
        JSON.stringify(next),
      ]);
      return { ...user, capabilities: next };
    },
    async resetUserPassword(userId, password) {
      requirePermission("manage_users");
      await resetAccountPassword(query, { id: actor.id, login: actor.login }, userId, password);
    },
    async listPasswordResetHistory(): Promise<PasswordResetHistoryItem[]> {
      requirePermission("manage_users");
      const rows = await query(
        `SELECT id, target_login, actor_login, created_at
         FROM cms_password_reset_history ORDER BY created_at DESC, id DESC LIMIT 100`,
      );
      return rows.map((row) => ({
        id: str(row.id),
        targetLogin: str(row.target_login),
        resetBy: str(row.actor_login),
        resetAt: new Date(str(row.created_at)).toISOString(),
      }));
    },
    async listChangeSets(filter) {
      const packs = await loadPacks();
      let visible = packs;
      if (session.role !== "admin") {
        visible = packs.filter((pack) => pack.authorUserId === actor.id);
      } else {
        requirePermission("review_queue");
      }
      if (filter?.status) visible = visible.filter((pack) => pack.status === filter.status);
      if (filter?.authorUserId) visible = visible.filter((pack) => pack.authorUserId === filter.authorUserId);
      return visible.slice().sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    },
    async listPublicationDrafts(): Promise<PublicationDraftRef[]> {
      requirePermission("review_queue");
      const candidates = new Map<string, { entityType: StatusEntity; entityId: string }>();
      const lockedEntities = new Set(
        (await loadPacks())
          .filter((pack) => pack.status === "open" || pack.status === "returned" || pack.status === "pending_review")
          .flatMap((pack) => pack.entries.map((entry) => publicationEntryKey(entry.entityType, entry.entityId))),
      );
      const overlays = await query("SELECT collection, doc_id FROM cms_drafts");
      for (const row of overlays) {
        const entityType = publicationDraftType(str(row.collection));
        if (entityType == null) continue;
        const entityId = str(row.doc_id);
        candidates.set(publicationEntryKey(entityType, entityId), { entityType, entityId });
      }

      // Newly created catalog records are stored as draft rows before a draft overlay exists.
      const draftCollections: { table: string; collection: string; entityType: StatusEntity; prefix?: string }[] = [
        { table: "tire_types", collection: "tire-directions", entityType: "tire-direction" },
        { table: "tire_models", collection: "tire-models", entityType: "tire-model" },
        { table: "wheel_types", collection: "wheel-types", entityType: "wheel-type" },
        { table: "wheel_models", collection: "wheel-models", entityType: "wheel-model" },
        { table: "shop_categories", collection: "shop-categories", entityType: "shop-category" },
        { table: "products", collection: "shop-products", entityType: "shop-product" },
        { table: "tire_iq_articles", collection: "materials", entityType: "material", prefix: "article-" },
      ];
      for (const source of draftCollections) {
        const rows = await query(`SELECT id FROM ${source.table} WHERE status = 'draft'`);
        for (const row of rows) {
          const entityId = `${source.prefix ?? ""}${str(row.id)}`;
          candidates.set(publicationEntryKey(source.entityType, entityId), { entityType: source.entityType, entityId });
        }
      }

      const drafts: PublicationDraftRef[] = [];
      const orphanedDrafts: { entityType: StatusEntity; entityId: string; reason: string }[] = [];
      for (const candidate of candidates.values()) {
        // Keep editor change sets in their existing submit/review flow; do not expose them as direct admin drafts.
        if (lockedEntities.has(publicationEntryKey(candidate.entityType, candidate.entityId))) continue;
        let record: Awaited<ReturnType<typeof readPublicationEntry>>;
        try {
          record = await readPublicationEntry(this, candidate.entityType, candidate.entityId);
        } catch (error) {
          if (!(error instanceof AdminClientError) || (error.code !== "publish_blocked" && error.code !== "not_found")) {
            throw error;
          }
          // Keep orphan overlay data for recovery, but don't let a deleted entity break the list.
          orphanedDrafts.push({ ...candidate, reason: error.code });
          continue;
        }
        const saved = record.savedDraft;
        if (saved == null || (record.publishedSnapshot != null && sameJson(saved, record.publishedSnapshot))) continue;
        drafts.push({
          ...candidate,
          title: entityTitle(saved, candidate.entityId),
          hasPublishedVersion: record.publishedSnapshot != null,
          draftVersion: publicationDraftVersion(saved),
        });
      }
      if (orphanedDrafts.length > 0) {
        console.warn(JSON.stringify({ event: "cms.publication_orphan_drafts_skipped", drafts: orphanedDrafts }));
      }
      return drafts.sort((left, right) => left.title.localeCompare(right.title, "ru") || left.entityType.localeCompare(right.entityType));
    },
    async publishSavedDrafts(drafts) {
      requirePermission("review_queue");
      if (!Array.isArray(drafts) || drafts.length === 0) throw new AdminClientError("publish_blocked");
      const unique = new Map<string, { entityType: StatusEntity; entityId: string; draftVersion: string }>();
      for (const draft of drafts) {
        if (draft == null || typeof draft.entityId !== "string" || typeof draft.draftVersion !== "string"
          || !/^[a-f0-9]{64}$/.test(draft.draftVersion) || publicationDraftType(collectionOf(draft.entityType)) == null) {
          throw new AdminClientError("publish_blocked");
        }
        unique.set(publicationEntryKey(draft.entityType, draft.entityId), { entityType: draft.entityType, entityId: draft.entityId, draftVersion: draft.draftVersion });
      }
      await lockChangeSets();
      const current = await this.listPublicationDrafts();
      const available = new Map(current.map((draft) => [publicationEntryKey(draft.entityType, draft.entityId), draft.draftVersion]));
      const selected = [...unique.values()];
      if (selected.some((draft) => available.get(publicationEntryKey(draft.entityType, draft.entityId)) !== draft.draftVersion)) {
        throw new AdminClientError("conflict");
      }
      await publishPackAtomically(
        getPool(),
        selected,
        (draft) => publishEntry(this, draft.entityType, draft.entityId),
        async () => undefined,
      );
    },
    async restoreSavedDrafts(drafts) {
      requirePermission("review_queue");
      if (!Array.isArray(drafts) || drafts.length === 0) throw new AdminClientError("publish_blocked");
      const unique = new Map<string, { entityType: StatusEntity; entityId: string; draftVersion: string }>();
      for (const draft of drafts) {
        if (draft == null || typeof draft.entityId !== "string" || typeof draft.draftVersion !== "string"
          || !/^[a-f0-9]{64}$/.test(draft.draftVersion) || publicationDraftType(collectionOf(draft.entityType)) == null) {
          throw new AdminClientError("publish_blocked");
        }
        unique.set(publicationEntryKey(draft.entityType, draft.entityId), { entityType: draft.entityType, entityId: draft.entityId, draftVersion: draft.draftVersion });
      }
      await lockChangeSets();
      const current = await this.listPublicationDrafts();
      const available = new Map(current.map((draft) => [publicationEntryKey(draft.entityType, draft.entityId), draft.draftVersion]));
      const selected = [...unique.values()];
      if (selected.some((draft) => available.get(publicationEntryKey(draft.entityType, draft.entityId)) !== draft.draftVersion)) {
        throw new AdminClientError("conflict");
      }
      for (const draft of selected) {
        const record = await readPublicationEntry(this, draft.entityType, draft.entityId);
        if (record.publishedSnapshot == null && draft.entityType !== "page") {
          switch (draft.entityType) {
            case "tire-direction": await this.deleteTireDirection(draft.entityId); break;
            case "tire-model": await this.deleteTireModel(draft.entityId); break;
            case "wheel-type": await this.deleteWheelType(draft.entityId); break;
            case "wheel-model": await this.deleteWheelModel(draft.entityId); break;
            case "shop-category": await this.deleteShopCategory(draft.entityId); break;
            case "shop-product": await this.deleteShopProduct(draft.entityId); break;
            case "material": await this.deleteMaterial(draft.entityId); break;
          }
        } else {
          await clearOverlay(collectionOf(draft.entityType), draft.entityId, true);
          await releaseLocks(draft.entityType, draft.entityId);
        }
      }
    },
    async getChangeSet(id) {
      const pack = await requirePack(id);
      if (session.role !== "admin" && pack.authorUserId !== actor.id) throw new AdminClientError("forbidden");
      return pack;
    },
    async submitChangeSet(id) {
      await lockChangeSets();
      const pack = await requirePack(id);
      assertCanSubmitChangeSet(pack, actor.id);
      const next = {
        ...pack,
        status: "pending_review" as const,
        updatedAt: new Date().toISOString(),
        submittedAt: new Date().toISOString(),
        reviewComment: null,
      };
      await upsertPack(next);
      return next;
    },
    async publishChangeSet(id) {
      requirePermission("review_queue");
      await lockChangeSets();
      const rows = await query("SELECT pack FROM cms_change_sets WHERE id = $1 FOR UPDATE", [id]);
      const pack = rows[0]?.pack as ChangeSet | undefined;
      if (pack == null) throw new AdminClientError("publish_blocked");
      assertCanPublishChangeSet(pack);
      const published = {
        ...pack,
        status: "published" as const,
        updatedAt: new Date().toISOString(),
        reviewedAt: new Date().toISOString(),
        reviewedByLogin: session.login,
      };
      await publishPackAtomically(
        getPool(),
        pack.entries,
        (entry) => publishEntry(this, entry.entityType, entry.entityId),
        () => upsertPack(published),
      );
      return published;
    },
    async decidePageEntry(changeSetId, entryId, decision) {
      requirePermission("review_queue");
      await lockChangeSets();
      const rows = await query("SELECT pack FROM cms_change_sets WHERE id = $1 FOR UPDATE", [changeSetId]);
      const pack = rows[0]?.pack as ChangeSet | undefined;
      if (pack == null) throw new AdminClientError("publish_blocked");
      assertCanPublishChangeSet(pack);
      const entry = pack.entries.find((item) => item.id === entryId);
      const pageKey = entry != null && entry.entityType === "page" && DECIDABLE_PAGE_KEYS.has(entry.entityId)
        ? entry.entityId as PageKey
        : null;
      if (entry == null || pageKey == null || (decision !== "accept" && decision !== "reject")) {
        throw new AdminClientError("publish_blocked");
      }
      if (decision === "accept") {
        await this.publishPage(pageKey);
      } else {
        await clearOverlay("pages", pageKey);
      }
      // publishPage cancels a pack that still lists this page, so the trimmed pack is written after the decision.
      const entries = pack.entries.filter((item) => item.id !== entry.id);
      const finished = entries.length === 0;
      const next: ChangeSet = {
        ...pack,
        entries,
        updatedAt: new Date().toISOString(),
        ...(finished
          ? {
              status: decision === "accept" ? "published" as const : "cancelled" as const,
              reviewedAt: new Date().toISOString(),
              reviewedByLogin: session.login,
            }
          : {}),
      };
      await upsertPack(next);
      return next;
    },
    async returnChangeSet(id, comment) {
      requirePermission("review_queue");
      await lockChangeSets();
      const pack = await requirePack(id);
      assertCanReturnChangeSet(pack, comment);
      const next = {
        ...pack,
        status: "returned" as const,
        reviewComment: comment.trim(),
        updatedAt: new Date().toISOString(),
        reviewedAt: new Date().toISOString(),
        reviewedByLogin: session.login,
      };
      await upsertPack(next);
      return next;
    },
    async cancelChangeSet(id) {
      requirePermission("review_queue");
      await lockChangeSets();
      const pack = await requirePack(id);
      assertCanCancelChangeSet(pack);
      for (const entry of pack.entries) {
        await restoreEntry(this, entry);
      }
      const next = {
        ...pack,
        status: "cancelled" as const,
        updatedAt: new Date().toISOString(),
        reviewedAt: new Date().toISOString(),
        reviewedByLogin: session.login,
      };
      await upsertPack(next);
      return next;
    },
    async listRequests(): Promise<LeadRequestRecord[]> {
      requirePermission("view_requests");
      const rows = await query(
        "SELECT * FROM requests ORDER BY created_at DESC, id DESC LIMIT 200",
      );
      return hydrateRequests(rows);
    },
    async listRequestPage(filters) {
      requirePermission("view_requests");
      if (!filters || !Number.isSafeInteger(filters.page) || filters.page < 1
        || typeof filters.status !== "string" || typeof filters.source !== "string"
        || typeof filters.search !== "string") throw new AdminClientError("publish_blocked");
      const search = filters.search.trim();
      const digits = /^[+()0-9.\s-]+$/.test(search) ? search.replace(/\D/g, "") : "";
      const params = [filters.status, filters.source, search, digits];
      const match = `
        ($1 = '' OR r.status::text = $1 OR ($1 = 'in_work' AND r.status IN ('in_progress','contacted','qualified')))
        AND ($2 = '' OR r.source_form::text = $2)
        AND ($3 = '' OR strpos(lower(concat_ws(' ', r.id, r.name, r.phone, r.email, r.company_name, r.inn, r.city, r.position, r.message)), lower($3)) > 0
          OR ($4 <> '' AND strpos(regexp_replace(r.phone, '[^0-9]', '', 'g'), $4) > 0)
          OR EXISTS (SELECT 1 FROM requests_items i WHERE i._parent_id = r.id
            AND strpos(lower(concat_ws(' ', i.item_name, i.variant_label, i.notes)), lower($3)) > 0))`;
      const [counts] = await query(`
        SELECT count(*) AS total, count(*) FILTER (WHERE r.status = 'new') AS fresh,
          count(*) FILTER (WHERE r.status IN ('in_progress','contacted','qualified')) AS working,
          count(*) FILTER (WHERE ${match}) AS matches
        FROM requests r`, params);
      const size = 50;
      const matches = Number(counts.matches);
      const pages = Math.max(1, Math.ceil(matches / size));
      const page = Math.min(filters.page, pages);
      const rows = matches ? await query(`
        SELECT r.* FROM requests r WHERE ${match}
        ORDER BY r.created_at DESC, r.id DESC LIMIT $5 OFFSET $6`, [...params, size, (page - 1) * size]) : [];
      return {
        rows: await hydrateRequests(rows), matches, pages, page,
        total: Number(counts.total), newCount: Number(counts.fresh), inProgressCount: Number(counts.working),
      };
    },
    async countNewRequests(): Promise<number> {
      requirePermission("view_requests");
      const rows = await query("SELECT COUNT(*)::int AS count FROM requests WHERE status = 'new'");
      return num(rows[0]?.count) ?? 0;
    },
    async updateRequestStatus(id: string, status: LeadRequestStatus): Promise<LeadRequestRecord> {
      requirePermission("manage_requests");
      const requestId = numericId(id);
      if (requestId == null) throw new AdminClientError("not_found");
      const validStatuses = new Set<LeadRequestStatus>([
        "new",
        "in_progress",
        "contacted",
        "qualified",
        "won",
        "lost",
        "closed",
        "spam",
        "archived",
      ]);
      if (!validStatuses.has(status)) throw new AdminClientError("publish_blocked");
      const updated = await query(
        "UPDATE requests SET status = $2, updated_at = now() WHERE id = $1 RETURNING id",
        [requestId, status],
      );
      if (updated.length === 0) throw new AdminClientError("not_found");
      const [found] = await hydrateRequests(await query("SELECT * FROM requests WHERE id = $1", [requestId]));
      if (!found) throw new AdminClientError("not_found");
      return found;
    },
    async retryRequestEmailNotification(id: string): Promise<void> {
      requirePermission("manage_requests");
      const requestId = numericId(id);
      if (requestId == null) throw new AdminClientError("not_found");
      const updated = await query(
        `UPDATE request_email_notifications SET status = 'queued', attempt_count = 0,
           manual_retry_count = manual_retry_count + 1, last_manual_retry_at = now(), last_manual_retry_by = $2,
           next_attempt_at = now(), locked_until = NULL, last_error_code = NULL, updated_at = now()
         WHERE request_id = $1 AND status = 'failed_final' RETURNING id`,
        [requestId, session.login],
      );
      if (updated.length === 0) throw new AdminClientError("not_found");
    },
    async retryRequestTelegramNotification(id: string): Promise<void> {
      requirePermission("manage_requests");
      const requestId = numericId(id);
      if (requestId == null) throw new AdminClientError("not_found");
      const updated = await query(
        `UPDATE request_telegram_notifications SET status = 'queued', attempt_count = 0,
           manual_retry_count = manual_retry_count + 1, last_manual_retry_at = now(), last_manual_retry_by = $2,
           next_attempt_at = now(), locked_until = NULL, last_error_code = NULL, updated_at = now()
         WHERE request_id = $1 AND status = 'failed_final' RETURNING id`,
        [requestId, session.login],
      );
      if (updated.length === 0) throw new AdminClientError("not_found");
    },
    async updateCatalogOrder(entity: OrderableCatalogEntity, orderedIds: string[]): Promise<void> {
      requirePermission(entity === "material" ? "edit_site_pages" : "edit_catalog");
      if (!Array.isArray(orderedIds) || orderedIds.length === 0) return;

      const configByEntity: Record<
        OrderableCatalogEntity,
        { table: string; column: "sort_order" | "menu_order"; collection: string; draftField: "sortOrder" | "menuOrder" }
      > = {
        "tire-direction": { table: "tire_types", column: "sort_order", collection: "tire-directions", draftField: "sortOrder" },
        "tire-model": { table: "tire_models", column: "menu_order", collection: "tire-models", draftField: "menuOrder" },
        "wheel-type": { table: "wheel_types", column: "sort_order", collection: "wheel-types", draftField: "sortOrder" },
        "wheel-model": { table: "wheel_models", column: "menu_order", collection: "wheel-models", draftField: "menuOrder" },
        "shop-category": { table: "shop_categories", column: "sort_order", collection: "shop-categories", draftField: "sortOrder" },
        "shop-product": { table: "products", column: "sort_order", collection: "shop-products", draftField: "sortOrder" },
        material: { table: "tire_iq_articles", column: "menu_order", collection: "materials", draftField: "menuOrder" },
      };

      const config = configByEntity[entity];
      if (!config) throw new AdminClientError("publish_blocked");

      for (const [index, rawId] of orderedIds.entries()) {
        const order = index + 1;
        const normalizedRaw = entity === "material" ? String(rawId).replace(/^article-/, "") : String(rawId);
        const dbId = numericId(normalizedRaw);
        if (dbId == null) continue;
        const docId = entity === "material" ? `article-${dbId}` : String(dbId);

        await query(
          `UPDATE ${config.table} SET ${config.column} = $2, updated_at = now() WHERE id = $1`,
          [dbId, order],
        );
        await query(
          `UPDATE cms_drafts SET draft = jsonb_set(draft, ARRAY[$3], to_jsonb($2::int), true)
           WHERE collection = $1 AND doc_id = $4`,
          [config.collection, order, config.draftField, docId],
        );
        if (entity === "shop-category") {
          await query(
            "UPDATE pages_shop_catalog_tiles SET _order = $2 WHERE category_id = $1",
            [dbId, order],
          );
        }
      }
    },
  };

  return new Proxy(adminClient, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver) as unknown;
      if (
        typeof property !== "string" ||
        typeof value !== "function" ||
        property === "createAsset" ||
        property === "replaceAsset" ||
        property === "updateRequestStatus" ||
        property === "retryRequestEmailNotification" ||
        property === "retryRequestTelegramNotification" ||
        !/^(create|save|publish|unpublish|hide|delete|reset|submit|return|cancel|update|assign|set|decide|enableUser)/.test(property)
      ) {
        return value;
      }
      return (...args: unknown[]) => withTransaction(getPool(), () => value.apply(receiver, args));
    },
  });
}

async function writePageVideos(draft: PageDraft): Promise<void> {
  if (draft.id !== "home" && draft.id !== "shop-home") return;
  const placements: [string, VideoPlacement | null | undefined][] = draft.id === "home"
    ? [["hero", draft.hero.video], ["shopCampaign", draft.shopCampaign.video], ["expertise", draft.expertise.video], ["branding", draft.branding.video]]
    : [["hero", draft.hero.video]];
  const chosen = placements.filter((item): item is [string, VideoPlacement] => Boolean(item[1]));
  const ids = chosen.map(([, video]) => Number(video.assetId));
  if (ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) throw new AdminClientError("publish_blocked");
  if (ids.length > 0) {
    const assets = await query("SELECT id, video_metadata FROM media WHERE id = ANY($1::int[]) AND mime_type = 'video/mp4' AND video_status = 'ready' FOR SHARE", [ids]);
    if (assets.length !== new Set(ids).size || assets.some((asset) => {
      const metadata = asset.video_metadata as Record<string, unknown> | null;
      const renditions = metadata?.renditions as Record<string, unknown> | undefined;
      return typeof metadata?.posterUrl !== "string" || typeof renditions?.desktop !== "string" || typeof renditions?.compact !== "string";
    })) throw new AdminClientError("publish_blocked");
  }
  await query("DELETE FROM cms_page_video_placements WHERE page_key = $1", [draft.id]);
  for (const [placementKey, video] of chosen) {
    const focal = Object.fromEntries(FOCAL_VIEWPORTS.map((viewport) => {
      const point = video.focalByViewport?.[viewport] ?? { x: .5, y: .5 };
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new AdminClientError("publish_blocked");
      return [viewport, { x: Math.min(1, Math.max(0, point.x)), y: Math.min(1, Math.max(0, point.y)) }];
    }));
    const scale = Object.fromEntries(FOCAL_VIEWPORTS.map((viewport) => {
      const value = video.scaleByViewport?.[viewport] ?? 1;
      if (!Number.isFinite(value)) throw new AdminClientError("publish_blocked");
      return [viewport, normalizeVideoScaleForViewport(viewport, value)];
    }));
    await query(
      `INSERT INTO cms_page_video_placements (page_key, placement_key, media_id, focal_by_viewport, scale_by_viewport)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)`,
      [draft.id, placementKey, Number(video.assetId), JSON.stringify(focal), JSON.stringify(scale)],
    );
  }
}

async function writePage(draft: PageDraft) {
  if (draft.id === "home") {
    await query(
      `UPDATE pages SET title=$1, seo_seo_title=$2, seo_seo_description=$3,
        home_hero_eyebrow=$4, home_hero_title=$5, home_hero_lead=$6,
        home_hero_primary_cta_label=$7, home_hero_primary_cta_href=$8,
        home_hero_secondary_cta_label=$9, home_hero_secondary_cta_href=$10,
        home_hero_metric_label=$11, home_hero_metric_text=$12,
        home_hero_image_id=$13, home_hero_image_alt=$14,
        home_shop_campaign_eyebrow=$15, home_shop_campaign_title=$16, home_shop_campaign_lead=$17,
        home_shop_campaign_image_id=$18, home_shop_campaign_image_alt=$19,
        home_shop_campaign_cta_label=$20, home_shop_campaign_cta_href=$21,
        home_directions_eyebrow=$22, home_directions_title=$23, home_directions_lead=$24,
        home_expertise_eyebrow=$25, home_expertise_title=$26, home_expertise_lead=$27,
        home_expertise_image_id=$28, home_expertise_image_alt=$29,
        home_expertise_cta_label=$30, home_expertise_cta_href=$31,
        home_branding_eyebrow=$32, home_branding_title=$33, home_branding_lead=$34,
        home_branding_cta_label=$35, home_branding_cta_href=$36,
        home_branding_before_caption=$37, home_branding_after_caption=$38,
        home_branding_before_image_id=$39, home_branding_before_image_alt=$40,
        home_branding_after_image_id=$41, home_branding_after_image_alt=$42,
        status='published', published_at=COALESCE(published_at, now()), updated_at=now()
       WHERE key='home'`,
      [
        draft.hero.title || "Главная Bizon",
        draft.seoTitle,
        draft.seoDescription,
        draft.hero.eyebrow,
        draft.hero.title,
        draft.hero.lead,
        draft.hero.primaryCta.label,
        draft.hero.primaryCta.href,
        draft.hero.secondaryCta.label,
        draft.hero.secondaryCta.href,
        draft.hero.metricLabel,
        draft.hero.metricText,
        draft.hero.image ? Number(draft.hero.image.assetId) : null,
        draft.hero.image?.alt || null,
        draft.shopCampaign.eyebrow,
        draft.shopCampaign.title,
        draft.shopCampaign.lead,
        draft.shopCampaign.image ? Number(draft.shopCampaign.image.assetId) : null,
        draft.shopCampaign.image?.alt || null,
        draft.shopCampaign.cta.label,
        draft.shopCampaign.cta.href,
        draft.directions.eyebrow,
        draft.directions.title,
        draft.directions.lead,
        draft.expertise.eyebrow,
        draft.expertise.title,
        draft.expertise.lead,
        draft.expertise.image ? Number(draft.expertise.image.assetId) : null,
        draft.expertise.image?.alt ?? "",
        draft.expertise.cta.label,
        draft.expertise.cta.href,
        draft.branding.eyebrow,
        draft.branding.title,
        draft.branding.lead,
        draft.branding.cta.label,
        draft.branding.cta.href,
        draft.branding.beforeCaption,
        draft.branding.afterCaption,
        draft.branding.beforeImage ? Number(draft.branding.beforeImage.assetId) : null,
        draft.branding.beforeImage?.alt ?? "",
        draft.branding.afterImage ? Number(draft.branding.afterImage.assetId) : null,
        draft.branding.afterImage?.alt ?? "",
      ],
    );
    await writePageVideos(draft);
    return;
  }
  if (draft.id === "shop-home") {
    const [page] = await query(`SELECT id FROM pages WHERE key='shop-home'`);
    if (page == null) return;
    const parentId = Number(page.id);
    await query(
      `UPDATE pages SET seo_seo_title=$1, seo_seo_description=$2, shop_hero_eyebrow=$3, shop_hero_title=$4, shop_hero_lead=$5, shop_hero_cta_label=$6, shop_hero_cta_href=$7, shop_hero_image_id=$8, shop_hero_image_alt=$9, shop_wheels_intro_eyebrow=$10, shop_wheels_intro_title=$11, shop_wheels_intro_lead=$12, shop_wheels_intro_kicker=$13, shop_vehicles_eyebrow=$14, shop_vehicles_title=$15, shop_vehicles_lead=$16, shop_vehicles_cta_label=$17, shop_vehicles_cta_href=$18, shop_catalog_eyebrow=$19, shop_catalog_title=$20, shop_catalog_lead=$21, shop_catalog_section_title=$22, shop_home_disk_carousel_caption=$23, status='published', published_at=COALESCE(published_at, now()), updated_at=now() WHERE key='shop-home'`,
      shopHomeParentValues(draft),
    );
    const children = shopHomeChildRows(parentId, draft);
    await query(`DELETE FROM pages_shop_order_steps WHERE _parent_id=$1`, [parentId]);
    for (const step of children.steps) {
      await query(
        `INSERT INTO pages_shop_order_steps (id, _parent_id, _order, title, description) VALUES ($1, $2, $3, $4, $5)`,
        [step.id, step.parentId, step.order, step.title, step.description],
      );
    }
    await query(`DELETE FROM pages_shop_category_carousel WHERE _parent_id=$1`, [parentId]);
    for (const slide of children.carousel) {
      await query(
        `INSERT INTO pages_shop_category_carousel (id, slide_id, _parent_id, _order, kicker, title, action, href, alt, desktop_image_id, mobile_image_id) VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          slide.id,
          slide.parentId,
          slide.order,
          slide.kicker,
          slide.title,
          slide.action,
          slide.href,
          slide.alt,
          slide.desktopImageId,
          slide.mobileImageId,
        ],
      );
    }
    await query(`DELETE FROM pages_shop_catalog_tiles WHERE _parent_id=$1`, [parentId]);
    for (const tile of children.catalogTiles) {
      await query(
        `INSERT INTO pages_shop_catalog_tiles (_parent_id, category_id, _order, title, visible, icon_media_id, image_media_id, carousel_image_media_id, carousel_visible, icon_alt, image_alt, carousel_image_alt, home_carousel_caption) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8, $9, '', $10, $11)`,
        [tile.parentId, tile.categoryId, tile.order, tile.title, tile.visible, tile.iconId, tile.carouselImageId, tile.carouselVisible, tile.iconAlt, tile.carouselImageAlt, tile.homeCarouselCaption],
      );
    }
    await query(`DELETE FROM pages_shop_vehicles_slides WHERE _parent_id=$1`, [parentId]);
    for (const slide of children.vehicles) {
      await query(
        `INSERT INTO pages_shop_vehicles_slides (id, _parent_id, _order, title, alt, image_id) VALUES ($1, $2, $3, $4, $5, $6)`,
        [slide.id, slide.parentId, slide.order, slide.title, slide.alt, slide.imageId],
      );
    }
    await writePageVideos(draft);
    return;
  }
  if (EDITORIAL_STUB_PAGE_KEYS.has(draft.id)) {
    const [parent] = await query("SELECT id FROM pages WHERE key=$1", [draft.id]);
    if (!parent) throw new AdminClientError("publish_blocked");
    await query(`UPDATE pages SET editorial_configured=$18, editorial_features_heading=$2, editorial_notice=$3, editorial_proof_title=$4, editorial_proof_text=$5, editorial_proof_image_id=$6, editorial_proof_image_alt=$7, editorial_cta_label=$8, editorial_cta_href=$9, editorial_secondary_label=$10, editorial_secondary_href=$11, editorial_heading_configured=$12, editorial_features_configured=$13, editorial_sections_configured=$14, editorial_notice_configured=$15, editorial_proof_configured=$16, editorial_cta_configured=$17 WHERE key=$1`, [draft.id, draft.featuresHeading ?? "", draft.notice?.body ?? "", draft.proof?.title ?? "", draft.proof?.text ?? "", draft.proof?.image ? Number(draft.proof.image.assetId) : null, draft.proof?.image?.alt ?? "", draft.cta?.label ?? "", draft.cta?.href ?? "", draft.cta?.secondaryLabel ?? "", draft.cta?.secondaryHref ?? "", draft.featuresHeading !== undefined, draft.features !== undefined, draft.sections !== undefined, draft.notice !== undefined, draft.proof !== undefined, draft.cta !== undefined, [draft.featuresHeading, draft.features, draft.sections, draft.notice, draft.proof, draft.cta].some((value) => value !== undefined)]);
    await query("DELETE FROM pages_editorial_features WHERE _parent_id=$1", [parent.id]);
    for (const [index, feature] of (draft.features ?? []).entries()) await query("INSERT INTO pages_editorial_features (id, _parent_id, _order, title, text) VALUES ($1,$2,$3,$4,$5)", [feature.id, parent.id, index, feature.title, feature.text]);
    await query("DELETE FROM pages_editorial_sections WHERE _parent_id=$1", [parent.id]);
    for (const [index, item] of (draft.sections ?? []).entries()) await query("INSERT INTO pages_editorial_sections (id, _parent_id, _order, heading, body) VALUES ($1,$2,$3,$4,$5)", [item.id, parent.id, index, item.heading, item.body]);
  }
  if (draft.id === "delivery") {
    const [parent] = await query("SELECT id FROM pages WHERE key='delivery'");
    if (!parent) throw new AdminClientError("publish_blocked");
    await query("DELETE FROM pages_recovery_carousel_slides WHERE _parent_id=$1", [parent.id]);
    for (const [index, slide] of (draft.recoveryCarousel ?? []).entries()) {
      await query(
        "INSERT INTO pages_recovery_carousel_slides (id, _parent_id, _order, title, alt, image_id) VALUES ($1,$2,$3,$4,$5,$6)",
        [slide.id, parent.id, index, slide.title.trim(), slide.image?.alt ?? "", slide.image ? Number(slide.image.assetId) : null],
      );
    }
  }
  if (draft.id === "contact" && draft.siteProfile) {
    const profile = draft.siteProfile;
    if (!siteChannelsAreValid(profile.channels)) throw new AdminClientError("publish_blocked");
    await writeSiteProfileContacts({ query }, profile);
    // The footer_* columns are no longer read; they keep the same values so an older reader does not drift.
    const enabledHref = (id: string) => profile.channels.find((channel) => channel.id === id && channel.enabled)?.href ?? "";
    await query(
      `UPDATE pages SET footer_phone=$2, footer_email=$3, footer_address=$4, footer_telegram=$5, footer_whatsapp=$6, footer_max=$7, footer_vk=$8, footer_instagram=$9 WHERE key=$1`,
      [
        draft.id,
        profile.phone,
        profile.email,
        profile.address,
        enabledHref("telegram"),
        enabledHref("whatsapp"),
        enabledHref("max"),
        enabledHref("vk"),
        enabledHref("instagram"),
      ],
    );
  }
  if (isPageFormKey(draft.id) && draft.form) {
    const fields = draft.form.fields.filter((field) => (FORM_FIELD_TYPES as readonly string[]).includes(field.type));
    if (!pageFormFieldsAreValid(fields)) throw new AdminClientError("publish_blocked");
    await writePageForm({ query }, draft.id, { ...draft.form, fields });
  }
  await query(
    `UPDATE pages SET seo_seo_title=$2, seo_seo_description=$3, stub_hero_eyebrow=$4, stub_hero_title=$5, stub_hero_lead=$6, stub_hero_image_id=$7, stub_hero_image_alt=$8, stub_hero_configured=true, status='published', published_at=COALESCE(published_at, now()), updated_at=now() WHERE key=$1`,
    [
      draft.id,
      draft.seoTitle,
      draft.seoDescription,
      draft.hero.eyebrow,
      draft.hero.title,
      draft.hero.lead,
      draft.hero.image ? Number(draft.hero.image.assetId) : null,
      draft.hero.image?.alt || null,
    ],
  );
  if ("documents" in draft) await replaceDocumentLinks("page", draft.id, draft.documents ?? []);
}

export async function catalogPublishGaps(account: AuthenticatedAccount): Promise<string[]> {
  const client = createPostgresAdminClient(account);
  const gaps: string[] = [];
  for (const item of await client.listTireModels()) {
    const record = await client.getTireModel(item.id);
    const blockers = tireModelPublishBlockers(record.draft, true);
    if (blockers.length > 0) gaps.push(`tire ${record.draft.name}: ${blockers.join(",")}`);
  }
  for (const item of await client.listWheelModels()) {
    const record = await client.getWheelModel(item.id);
    const blockers = wheelModelPublishBlockers(record.draft, true);
    if (blockers.length > 0) gaps.push(`wheel ${record.draft.name}: ${blockers.join(",")}`);
  }
  for (const item of await client.listTireDirections()) {
    const record = await client.getTireDirection(item.id);
    const blockers = tireDirectionPublishBlockers(record.draft);
    if (blockers.length > 0) gaps.push(`direction ${record.draft.name}: ${blockers.join(",")}`);
  }
  for (const item of await client.listWheelTypes()) {
    const blockers = wheelTypePublishBlockers(item.draft);
    if (blockers.length > 0) gaps.push(`wheel type ${item.draft.name}: ${blockers.join(",")}`);
  }
  for (const item of await client.listMaterials()) {
    const record = await client.getMaterial(item.id);
    const blockers = articlePublishBlockers(record.draft);
    if (blockers.length > 0) gaps.push(`material ${record.draft.title}: ${blockers.join(",")}`);
  }
  return gaps;
}
