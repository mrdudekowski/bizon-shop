import { SiteFooter } from "./SiteFooter";

export const Footer = ({ siteProfile, backToTop } = {}) => (
  <SiteFooter surface="main" siteProfile={siteProfile} backToTop={backToTop} />
);
