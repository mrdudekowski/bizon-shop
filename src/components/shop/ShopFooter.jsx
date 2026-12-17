import { SiteFooter } from "@/components/Footer/SiteFooter";

export function ShopFooter({ catalogLinks, siteProfile, backToTop } = {}) {
  return <SiteFooter surface="shop" catalogLinks={catalogLinks} siteProfile={siteProfile} backToTop={backToTop} />;
}
