import Link from "next/link";

import { SiteArrow } from "@/components/SiteArrow/SiteArrow";
import { BrandingCompare } from "./BrandingCompare";
import { HOME_SHOP_ZONE_ENTER_ID } from "./homeShopZone";
import type { HomeBrandingContent } from "@/lib/content/pages/types";
import { ROUTES } from "@/constants/navigation";
import styles from "./MainHome.module.css";
import { BackgroundVideo } from "@/components/content/BackgroundVideo";

const HOMOLOGATION_TITLE = "Омологация";
const HOMOLOGATION_LEAD = "Адаптация под конкретные требования заказчика";
const LEGACY_BRANDING_COPY = /бренд|узнаваемост|торговую марку/i;

export function BrandingCampaign({ content }: { content: HomeBrandingContent }) {
  const hasComparison = Boolean(content.beforeImageUrl && content.afterImageUrl);
  const title = LEGACY_BRANDING_COPY.test(content.title) ? HOMOLOGATION_TITLE : content.title;
  const lead = LEGACY_BRANDING_COPY.test(content.lead) ? HOMOLOGATION_LEAD : content.lead;

  return (
    <section
      id={HOME_SHOP_ZONE_ENTER_ID}
      className={`section section--dark ${styles.branding}`}
      data-scroll-reveal-group=""
      data-main-chrome-tone="dark"
      data-canvas-tone="dark"
      aria-labelledby="branding-heading"
    >
      {content.video ? <BackgroundVideo video={content.video} /> : null}
      {!content.video ? <BrandingCompare
        beforeImageUrl={content.beforeImageUrl}
        beforeImageAlt={content.beforeImageAlt}
        afterImageUrl={content.afterImageUrl}
        afterImageAlt={content.afterImageAlt}
        beforeImageFocalX={content.beforeImageFocalX}
        beforeImageFocalY={content.beforeImageFocalY}
        beforeImageFocalByViewport={content.beforeImageFocalByViewport}
        afterImageFocalX={content.afterImageFocalX}
        afterImageFocalY={content.afterImageFocalY}
        afterImageFocalByViewport={content.afterImageFocalByViewport}
      /> : null}
      <div className={styles.brandingOverlay} aria-hidden="true" />
      <div className={styles.inner}>
        <div className={styles.brandingCopy} data-scroll-reveal="">
          {content.eyebrow ? <p>{content.eyebrow}</p> : null}
          <h2 id="branding-heading">{title}</h2>
          <p>{lead}</p>
          {content.cta.label ? <Link className={`btn-accent ${styles.brandingCta}`} href={ROUTES.homologation}>
            {content.cta.label} <SiteArrow />
          </Link> : null}
        </div>
        {hasComparison && !content.video ? <div className={styles.brandingCaptions} aria-hidden="true">
          <span className={styles.brandingCaption}>{content.beforeCaption}</span>
          <span className={styles.brandingCaptionAfter}>{content.afterCaption}</span>
        </div> : null}
      </div>
    </section>
  );
}
