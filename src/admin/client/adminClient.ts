import type {
  AdminSession,
  AdminUser,
  ArticleDraft,
  SeoValues,
  SeoRow,
  SeoBuildResult,
  TireIqCategoryDraft,
  ChangeSet,
  ChangeSetStatus,
  PublicationDraftRef,
  DocumentStatus,
  EditorCapability,
  EntityRecord,
  LeadRequestRecord,
  LeadRequestStatus,
  MediaListItem,
  MediaDeletionHistoryItem,
  OrderableCatalogEntity,
  PasswordResetHistoryItem,
  PageDraft,
  PageKey,
  ShopCategoryDraft,
  ShopProductDraft,
  ShopSubcategoryDraft,
  StatusEntity,
  TireDirection,
  TireDirectionDraft,
  TireModelDraft,
  TireModelListItem,
  TireModelRecord,
  WheelModelDraft,
  WheelTypeDraft,
} from "@/admin/domain/types";

export type AdminClient = {
  retrySiteDeploy(): Promise<SiteDeployResult>;
  getSiteDeployStatus(deploymentId: string, expectedRevision: string | null): Promise<SiteDeployLookup>;
  changeDocumentStatus(entity: StatusEntity, id: string, status: DocumentStatus): Promise<unknown>;
  login(login: string, password: string): Promise<AdminSession>;
  logout(): Promise<void>;
  getSession(): Promise<AdminSession>;
  getSeoOverview(): Promise<SeoRow[]>;
  getSeoBuildReport(): Promise<SeoBuildResult>;
  listTireDirections(): Promise<TireDirection[]>;
  createTireDirection(input: { name: string }): Promise<EntityRecord<TireDirectionDraft>>;
  getTireDirection(id: string): Promise<EntityRecord<TireDirectionDraft>>;
  saveTireDirection(id: string, draft: TireDirectionDraft): Promise<EntityRecord<TireDirectionDraft>>;
  publishTireDirection(id: string): Promise<EntityRecord<TireDirectionDraft>>;
  hideTireDirection(id: string): Promise<EntityRecord<TireDirectionDraft>>;
  deleteTireDirection(id: string): Promise<void>;
  createAsset(file: { name: string; mimeType: string; body?: Blob; dataUrl?: string }): Promise<{ id: string }>;
  uploadVideo(file: File, onProgress: (sent: number, total: number) => void, onStatus: (status: "uploading" | "processing" | "ready" | "failed") => void, signal?: AbortSignal): Promise<{ id: string }>;
  replaceAsset(id: string, file: { name: string; mimeType: string; body?: Blob; dataUrl?: string }): Promise<{ id: string; replacementAssetId: string }>;
  cancelAssetReplacement(id: string): Promise<void>;
  listTireModels(): Promise<TireModelListItem[]>;
  getTireModel(id: string): Promise<TireModelRecord>;
  createTireModel(input: { name: string; directionId: string }): Promise<TireModelRecord>;
  saveTireModel(id: string, draft: TireModelDraft): Promise<TireModelRecord>;
  publishTireModel(id: string): Promise<TireModelRecord>;
  hideTireModel(id: string): Promise<TireModelRecord>;
  deleteTireModel(id: string): Promise<void>;
  listWheelTypes(): Promise<EntityRecord<WheelTypeDraft>[]>;
  getWheelType(id: string): Promise<EntityRecord<WheelTypeDraft>>;
  createWheelType(input: { name: string }): Promise<EntityRecord<WheelTypeDraft>>;
  saveWheelType(id: string, draft: WheelTypeDraft): Promise<EntityRecord<WheelTypeDraft>>;
  publishWheelType(id: string): Promise<EntityRecord<WheelTypeDraft>>;
  hideWheelType(id: string): Promise<EntityRecord<WheelTypeDraft>>;
  deleteWheelType(id: string): Promise<void>;
  listWheelModels(): Promise<
    { id: string; name: string; typeName: string; wheelTypeId: string; imageAssetId: string | null; status: DocumentStatus; hasUnpublishedDraft: boolean; menuOrder?: number }[]
  >;
  createWheelModel(input: { name: string; wheelTypeId: string }): Promise<EntityRecord<WheelModelDraft>>;
  getWheelModel(id: string): Promise<EntityRecord<WheelModelDraft>>;
  saveWheelModel(id: string, draft: WheelModelDraft): Promise<EntityRecord<WheelModelDraft>>;
  publishWheelModel(id: string): Promise<EntityRecord<WheelModelDraft>>;
  hideWheelModel(id: string): Promise<EntityRecord<WheelModelDraft>>;
  deleteWheelModel(id: string): Promise<void>;
  listShopCategories(): Promise<EntityRecord<ShopCategoryDraft>[]>;
  getShopCategory(id: string): Promise<EntityRecord<ShopCategoryDraft>>;
  createShopCategory(input: { name: string }): Promise<EntityRecord<ShopCategoryDraft>>;
  saveShopCategory(id: string, draft: ShopCategoryDraft): Promise<EntityRecord<ShopCategoryDraft>>;
  publishShopCategory(id: string): Promise<EntityRecord<ShopCategoryDraft>>;
  hideShopCategory(id: string): Promise<EntityRecord<ShopCategoryDraft>>;
  deleteShopCategory(id: string): Promise<void>;
  listTireIqCategories(): Promise<TireIqCategoryDraft[]>;
  createTireIqCategory(input: { name: string; slug?: string; sortOrder?: number } & SeoValues): Promise<TireIqCategoryDraft>;
  saveTireIqCategory(id: string, draft: TireIqCategoryDraft): Promise<TireIqCategoryDraft>;
  publishTireIqCategory(id: string): Promise<TireIqCategoryDraft>;
  hideTireIqCategory(id: string): Promise<TireIqCategoryDraft>;
  deleteTireIqCategory(id: string): Promise<void>;
  listShopSubcategories(categoryId: string): Promise<ShopSubcategoryDraft[]>;
  createShopSubcategory(input: { categoryId: string; name: string; slug: string }): Promise<ShopSubcategoryDraft>;
  saveShopSubcategory(id: string, input: { name: string; slug: string }): Promise<ShopSubcategoryDraft>;
  deleteShopSubcategory(id: string): Promise<void>;
  listShopProducts(): Promise<
    { id: string; name: string; categoryName: string; categoryId: string; categoryPublished: boolean; isPublished: boolean; subcategoryId?: string; imageAssetId: string | null; status: DocumentStatus; hasUnpublishedDraft: boolean; sortOrder?: number }[]
  >;
  createShopProduct(input: { name: string; categoryId: string }): Promise<EntityRecord<ShopProductDraft>>;
  getShopProduct(id: string): Promise<EntityRecord<ShopProductDraft>>;
  saveShopProduct(id: string, draft: ShopProductDraft): Promise<EntityRecord<ShopProductDraft>>;
  publishShopProduct(id: string): Promise<EntityRecord<ShopProductDraft>>;
  hideShopProduct(id: string): Promise<EntityRecord<ShopProductDraft>>;
  deleteShopProduct(id: string): Promise<void>;
  listPages(): Promise<EntityRecord<PageDraft>[]>;
  getPage(key: PageKey): Promise<EntityRecord<PageDraft>>;
  savePage(key: PageKey, draft: PageDraft): Promise<EntityRecord<PageDraft>>;
  saveSiteProfileSlice(patch: {
    legalSummary?: string;
    requisites?: { id: string; label: string; value: string }[];
  }): Promise<EntityRecord<PageDraft>>;
  publishPage(key: PageKey): Promise<EntityRecord<PageDraft>>;
  resetPage(key: PageKey): Promise<EntityRecord<PageDraft>>;
  listMaterials(): Promise<
    {
      id: string;
      title: string;
      kind: "article";
      imageAssetId: string | null;
      status: DocumentStatus;
      hasUnpublishedDraft: boolean;
      menuOrder?: number;
      categoryId?: string | null;
    }[]
  >;
  getMaterial(id: string): Promise<EntityRecord<ArticleDraft>>;
  createMaterial(input: { title: string; kind: "article"; categoryId?: string | null }): Promise<EntityRecord<ArticleDraft>>;
  saveMaterial(id: string, draft: ArticleDraft): Promise<EntityRecord<ArticleDraft>>;
  publishMaterial(id: string): Promise<EntityRecord<ArticleDraft>>;
  hideMaterial(id: string): Promise<EntityRecord<ArticleDraft>>;
  deleteMaterial(id: string): Promise<void>;
  listAssets(): Promise<MediaListItem[]>;
  detachAssetUsage(assetId: string, usageId: string): Promise<void>;
  deleteAsset(id: string): Promise<void>;
  listMediaDeletionHistory(): Promise<MediaDeletionHistoryItem[]>;
  listUsers(): Promise<AdminUser[]>;
  createUser(input: { login: string; role: AdminUser["role"]; password: string; capabilities?: EditorCapability[] }): Promise<AdminUser>;
  disableUser(id: string): Promise<AdminUser>;
  enableUser(id: string): Promise<AdminUser>;
  setUserRole(id: string, role: AdminUser["role"]): Promise<AdminUser>;
  setUserCapabilities(userId: string, capabilities: EditorCapability[]): Promise<AdminUser>;
  resetUserPassword(userId: string, password: string): Promise<void>;
  listPasswordResetHistory(): Promise<PasswordResetHistoryItem[]>;
  listChangeSets(filter?: { status?: ChangeSetStatus; authorUserId?: string }): Promise<ChangeSet[]>;
  listPublicationDrafts(): Promise<PublicationDraftRef[]>;
  publishSavedDrafts(drafts: PublicationDraftRef[]): Promise<void>;
  restoreSavedDrafts(drafts: PublicationDraftRef[]): Promise<void>;
  getChangeSet(id: string): Promise<ChangeSet>;
  submitChangeSet(id: string): Promise<ChangeSet>;
  publishChangeSet(id: string): Promise<ChangeSet>;
  returnChangeSet(id: string, comment: string): Promise<ChangeSet>;
  cancelChangeSet(id: string): Promise<ChangeSet>;
  decidePageEntry(changeSetId: string, entryId: string, decision: "accept" | "reject"): Promise<ChangeSet>;
  listRequests(): Promise<LeadRequestRecord[]>;
  listRequestPage(filters: { page: number; search: string; status: string; source: string }): Promise<{
    rows: LeadRequestRecord[]; total: number; newCount: number; inProgressCount: number;
    matches: number; page: number; pages: number;
  }>;
  countNewRequests(): Promise<number>;
  updateRequestStatus(id: string, status: LeadRequestStatus): Promise<LeadRequestRecord>;
  retryRequestEmailNotification(id: string): Promise<void>;
  retryRequestTelegramNotification(id: string): Promise<void>;
  updateCatalogOrder(entity: OrderableCatalogEntity, orderedIds: string[]): Promise<void>;
  storageNotice(): Promise<string | null>;
};

export type SiteDeployResult = {
  status: "started" | "failed" | "not_configured";
  message: string;
  deploymentId?: string;
};

export type TimewebDeployStatus =
  | "created"
  | "started"
  | "preparing_environment"
  | "cloning_code"
  | "installing_dependencies"
  | "building_code"
  | "checking_ssl_certs"
  | "cleaning_up"
  | "running_container"
  | "stopping"
  | "stopped"
  | "failure"
  | "success"
  | "access_error";

export type SiteDeployLookup =
  | { status: "found"; deploy: { deploymentId: string; status: TimewebDeployStatus; commitSha: string | null; startedAt: string | null; endedAt: string | null }; contentStatus: "pending" | "matches" | "mismatch" | "unavailable" }
  | { status: "not_found" | "unavailable" | "not_configured" };
