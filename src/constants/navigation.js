/**
 * Canonical public routes — single source of truth for navigation.
 */
export const ROUTES = {
  home: "/",
  models: "/models",
  shop: "/shop",
  shopForgedWheels: "/shop/wheels/forged",
  tireIq: "/tire-iq",
  bizonCenter: "/bizon-center",
  contact: "/contact",
  warranty: "/warranty",
  about: "/about",
  supplier: "/become-a-supplier",
  recovery: "/recovery",
  payment: "/payment",
  homologation: "/homologation",
  privacyPolicy: "/privacy-policy",
  personalDataConsent: "/personal-data-consent",
  cart: "/cart",
  shopCart: "/shop/cart",
  shopCategories: "/shop/categories",
  shopDelivery: "/shop/delivery",
  shopPayment: "/shop/payment",
  shopWarranty: "/shop/warranty",
  shopSupplier: "/shop/become-a-supplier",
  shopDeliveryAndReturns: "/shop/delivery-and-returns",
};

/** Primary header navigation */
export const HEADER_NAV = [
  { label: "Модели", href: ROUTES.models },
  { label: "Магазин", href: ROUTES.shop },
  { label: "Контакты", href: ROUTES.contact },
];

/** Static routes always in sitemap (listing hubs with Payload-backed children). */
export const SITEMAP_STATIC_ROUTES = [
  ROUTES.home,
  ROUTES.models,
  ROUTES.shop,
  ROUTES.contact,
  ROUTES.warranty,
  ROUTES.about,
  ROUTES.bizonCenter,
  ROUTES.supplier,
  ROUTES.recovery,
  ROUTES.payment,
  ROUTES.homologation,
  ROUTES.privacyPolicy,
  ROUTES.personalDataConsent,
  ROUTES.shopCategories,
  ROUTES.shopDelivery,
  ROUTES.shopPayment,
  ROUTES.shopWarranty,
  ROUTES.shopSupplier,
];

/** Content list routes — add to sitemap only when published items exist. */
export const SITEMAP_CONTENT_LIST_ROUTES = {
  tireIq: ROUTES.tireIq,
};
