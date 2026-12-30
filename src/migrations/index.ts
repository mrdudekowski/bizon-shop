import { pageEditorialContentMigration } from "./0010-page-editorial-content";
import { shopVariantMediaMigration } from "./0011-shop-variant-media";
import { cmsDocumentLinksMigration } from "./0012-cms-document-links";
import { articleImageIntentMigration } from "./0013-article-image-intent";
import { approvedTireBenefitCopyMigration } from "./0014-approved-tire-benefit-copy";
import { stubHeroContentMigration } from "./0015-stub-hero-content";
import { legalPagesCmsContentMigration } from "./0016-legal-pages-cms-content";
import { shopDeliveryEditorialContentMigration } from "./0017-shop-delivery-editorial-content";
import { imageFocalPositionsMigration } from "./0018-image-focal-position";
import { syncTireWheelCharacteristicsMigration } from "./0019-sync-tire-wheel-characteristics";
import { productLevelAvailabilityMigration } from "./0020-product-level-availability";
import { shopProductSpecsAndSortOrderMigration } from "./0021-shop-product-specs-and-sort-order";
import { restoreServicePagesAndFooterContactsMigration } from "./0022-restore-service-pages-and-footer-contacts";
import { siteProfileMigration } from "./0023-site-profile";
import { customerProseMigration } from "./0024-customer-prose";
import { pageFormsMigration } from "./0025-page-forms";
import { deliveryGeographyEnumValueMigration } from "./0026-delivery-geography-page";
import { deliveryGeographyPageMigration } from "./0027-delivery-geography-page";
import { requestSourceFormDeliveryQuoteMigration } from "./0028-request-source-form-delivery-quote";
import { dropFormFilesAndProcessHeadingsMigration } from "./0029-drop-form-files-and-process-headings";
import { pageTwinEnumValueMigration } from "./0030-page-twin-keys";
import { pageTwinPagesMigration } from "./0031-page-twin-pages";
import { pageFormSubmitLabelMigration } from "./0032-page-form-submit-label";
import { requestSourceFormShopMigration } from "./0033-request-source-form-shop";
import { copyPageFormsMigration } from "./0034-copy-page-forms";
import { publishedPageCopyMigration } from "./0035-published-page-copy";
import { pageSeoTitlesMigration } from "./0036-page-seo-titles";
import { contactSurfaceMigration } from "./0037-contact-surface";
import { homeShopCarouselCopyMigration } from "./0038-home-shop-carousel-copy";
import { responsiveImageFocalPositionsMigration } from "./0039-responsive-image-focal-positions";
import { articleImageAltMigration } from "./0040-article-image-alt";
import { requestEmailOutboxMigration } from "./0041-request-email-outbox";
import { requestSourceFormCartMigration } from "./0042-request-source-form-cart";
import { requestTelegramOutboxMigration } from "./0043-request-telegram-outbox";
import { bizonCenterPageKeyMigration } from "./0044-bizon-center-page-key";
import { bizonCenterPageMigration } from "./0045-bizon-center-page";
import { requestSourceFormBizonCenterMigration } from "./0046-request-source-form-bizon-center";
import { recoveryCarouselMigration } from "./0047-recovery-carousel";
import { bizonCenterTemporaryCopyMigration } from "./0048-bizon-center-temporary-copy";
import { tireIqCategoriesMigration } from "./0049-tire-iq-categories";
import { videoMediaUploadMigration } from "./0050-video-media-upload";
import { pageVideoPlacementsMigration } from "./0051-page-video-placements";
import { tireIqSeoMigration } from "./0052-tire-iq-seo";
import type { Migration } from "../migrationRunner";
import { cmsEditorSchemaMigration } from "./0001-cms-editor-schema";
import { shopCategoryCarouselMigration } from "./0002-shop-category-carousel";
import { shopSubcategoriesMigration } from "./0003-shop-subcategories";
import { mediaObjectMetadataMigration } from "./0004-media-object-metadata";
import { mediaDeletionHistoryMigration } from "./0005-media-deletion-history";
import { mediaReplacementsMigration } from "./0006-media-replacements";
import { passwordResetHistoryMigration } from "./0007-password-reset-history";
import { shopCatalogShowcaseMigration } from "./0008-shop-catalog-showcase";
import { homepageEditorialContentMigration } from "./0009-homepage-editorial-content";

export const MIGRATIONS: readonly Migration[] = [
  cmsEditorSchemaMigration,
  shopCategoryCarouselMigration,
  shopSubcategoriesMigration,
  mediaObjectMetadataMigration,
  mediaDeletionHistoryMigration,
  mediaReplacementsMigration,
  passwordResetHistoryMigration,
  shopCatalogShowcaseMigration,
  homepageEditorialContentMigration,
  pageEditorialContentMigration,
  shopVariantMediaMigration,
  cmsDocumentLinksMigration,
  articleImageIntentMigration,
  approvedTireBenefitCopyMigration,
  stubHeroContentMigration,
  legalPagesCmsContentMigration,
  shopDeliveryEditorialContentMigration,
  imageFocalPositionsMigration,
  syncTireWheelCharacteristicsMigration,
  productLevelAvailabilityMigration,
  shopProductSpecsAndSortOrderMigration,
  restoreServicePagesAndFooterContactsMigration,
  siteProfileMigration,
  customerProseMigration,
  pageFormsMigration,
  deliveryGeographyEnumValueMigration,
  deliveryGeographyPageMigration,
  requestSourceFormDeliveryQuoteMigration,
  dropFormFilesAndProcessHeadingsMigration,
  pageTwinEnumValueMigration,
  pageTwinPagesMigration,
  pageFormSubmitLabelMigration,
  requestSourceFormShopMigration,
  copyPageFormsMigration,
  publishedPageCopyMigration,
  pageSeoTitlesMigration,
  contactSurfaceMigration,
  homeShopCarouselCopyMigration,
  responsiveImageFocalPositionsMigration,
  articleImageAltMigration,
  requestEmailOutboxMigration,
  requestSourceFormCartMigration,
  requestTelegramOutboxMigration,
  bizonCenterPageKeyMigration,
  bizonCenterPageMigration,
  requestSourceFormBizonCenterMigration,
  recoveryCarouselMigration,
  bizonCenterTemporaryCopyMigration,
  tireIqCategoriesMigration,
  videoMediaUploadMigration,
  pageVideoPlacementsMigration,
  tireIqSeoMigration,
];

export const CURRENT_SCHEMA_VERSION = MIGRATIONS.at(-1)?.version ?? "0";
