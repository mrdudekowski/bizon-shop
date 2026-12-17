"use client";

import { DualPaneMenu } from "@/components/DualPaneMenu/DualPaneMenu";
import { BackToTop } from "@/components/BackToTop/BackToTop.jsx";
import { getBackToTopMode } from "@/components/BackToTop/backToTopMode";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { MainChrome } from "@/components/main/MainChrome";
import { ShopChrome } from "@/components/shop/ShopChrome";
import { ShopFooter } from "@/components/shop/ShopFooter";
import { Footer } from "@/components/Footer/Footer.jsx";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { useCart } from "@/hooks/useCart";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { useMenuToggle } from "@/hooks/useMenuToggle";
import { scrollToTop } from "@/lib/scroll";
import { useLenis } from "lenis/react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ROUTES } from "@/constants/navigation";
import { buildMainDualPaneMenuSections, buildShopDualPaneMenuSections } from "@/lib/content/buildDualPaneMenu";
import { fetchBrowserPublishedJson, fetchBrowserPublishedList } from "@/lib/content/browserPublishedClient";
import { readPublishedRevision } from "@/lib/content/readPublishedRevision";
import { SiteProfileProvider } from "@/components/forms/siteProfileContext";

/**
 * Client shell: header, burger menu, footer, scroll helpers.
 * Wraps all public site pages.
 */
export function SiteShell({ children, mainMenu, shopMenu, initialSiteProfile = null }) {
  const { menuOpen, closeMenu, toggleMenu } = useMenuToggle();
  const [runtimeMainMenu, setRuntimeMainMenu] = useState(mainMenu);
  const [runtimeShopMenu, setRuntimeShopMenu] = useState(shopMenu);
  const [menuRefreshed, setMenuRefreshed] = useState(false);
  const [publishedCategories, setPublishedCategories] = useState(null);
  const [publishedCategoryIcons, setPublishedCategoryIcons] = useState({});
  const [siteProfile, setSiteProfile] = useState(initialSiteProfile);
  const lenis = useLenis();
  const pathname = usePathname();
  const backToTopMode = getBackToTopMode(pathname);
  const backToTop = <BackToTop onScrollToTop={() => scrollToTop(lenis)} />;
  const isShop = pathname === ROUTES.shop || pathname.startsWith(`${ROUTES.shop}/`);
  const cartKind = isShop ? "shop" : "bizon";
  const cart = useCart(cartKind);
  const menu = isShop ? runtimeShopMenu : runtimeMainMenu;
  const categoryItems = runtimeShopMenu?.sections?.find((section) => section.id === "categories")?.items ?? [];
  const categoryLinks = publishedCategories ? [
    ...publishedCategories.filter((category) => category.showInMenu).sort((a, b) => a.sortOrder - b.sortOrder)
      .map((category) => ({ href: `${ROUTES.shop}/${category.slug}`, label: category.name })),
    { href: ROUTES.shopCategories, label: "Все категории" },
  ] : [
    ...categoryItems.filter((item) => item.id !== "all-categories"),
    ...categoryItems.filter((item) => item.id === "all-categories"),
  ].map((item) => ({ href: item.href, label: item.title }));
  const categoryMarks = categoryLinks.flatMap((link) => {
    const slug = link.href.startsWith("/shop/") ? link.href.slice("/shop/".length) : "";
    return slug && !slug.includes("/")
      ? [{ href: link.href, label: link.label, slug, iconUrl: publishedCategoryIcons[slug] }]
      : [];
  });
  useBodyScrollLock(cart.open, "cart-open");

  useEffect(() => {
    const controller = new AbortController();
    void fetchBrowserPublishedJson("/v1/pages/shop-home", controller.signal)
      .then((page) => {
        if (controller.signal.aborted || !page || typeof page !== "object") return;
        const tiles = page.catalog?.tiles;
        if (!Array.isArray(tiles)) return;
        setPublishedCategoryIcons(Object.fromEntries(
          tiles.flatMap((tile) =>
            tile && typeof tile.categorySlug === "string" && typeof tile.iconUrl === "string"
              ? [[tile.categorySlug, tile.iconUrl]]
              : [],
          ),
        ));
      })
      .catch(() => {});
    void readPublishedRevision(controller.signal)
      .then((refresh) => {
        if (!refresh || controller.signal.aborted) return;
        void fetchBrowserPublishedList("/v1/shop/categories", controller.signal)
          .then(setPublishedCategories)
          .catch((error) => {
            if (!controller.signal.aborted) console.warn("Could not refresh Shop footer categories; showing generated links.", error);
          });
        void fetchBrowserPublishedJson("/v1/pages/contact", controller.signal)
          .then((contactPatch) => {
            if (!controller.signal.aborted && contactPatch && typeof contactPatch === "object") {
              setSiteProfile(contactPatch.siteProfile ?? null);
            }
          })
          .catch(() => {});
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!menuOpen || menuRefreshed) return;
    const controller = new AbortController();
    void Promise.all([
      fetchBrowserPublishedList("/v1/tires/types", controller.signal),
      fetchBrowserPublishedList("/v1/articles", controller.signal),
      fetchBrowserPublishedList("/v1/shop/categories", controller.signal),
      fetchBrowserPublishedList("/v1/wheels/types", controller.signal),
      fetchBrowserPublishedJson("/v1/pages/shop-home", controller.signal),
    ]).then(async ([tireTypes, articles, categories, wheelTypes, shopHomePage]) => {
      const [wheelGroups, tireModelGroups] = await Promise.all([
        Promise.all(wheelTypes.map((type) =>
          fetchBrowserPublishedList(`/v1/wheels/types/${encodeURIComponent(type.slug)}/models`, controller.signal),
        )),
        Promise.all(tireTypes.map((type) =>
          fetchBrowserPublishedList(`/v1/tires/types/${encodeURIComponent(type.slug)}/models`, controller.signal),
        )),
      ]);
      if (controller.signal.aborted) return;
      const tiles = shopHomePage && typeof shopHomePage === "object" ? shopHomePage.catalog?.tiles : null;
      const categoryIcons = Array.isArray(tiles) ? Object.fromEntries(
        tiles.flatMap((tile) => tile && typeof tile.categorySlug === "string" && typeof tile.iconUrl === "string"
          ? [[tile.categorySlug, tile.iconUrl]]
          : []),
      ) : {};
      const modelCounts = Object.fromEntries(tireTypes.map((type, index) => [type.slug, tireModelGroups[index]?.length ?? 0]));
      setRuntimeMainMenu({ defaultSectionId: "models", sections: buildMainDualPaneMenuSections({ tireTypes, articles, modelCounts }) });
      setRuntimeShopMenu({ defaultSectionId: "wheels", sections: buildShopDualPaneMenuSections({ wheels: wheelGroups.flat(), categories, categoryIcons }) });
      setMenuRefreshed(true);
    }).catch((error) => {
      if (!controller.signal.aborted) console.warn("Could not refresh published menu content; showing generated menu.", error);
    });
    return () => controller.abort();
  }, [menuOpen, menuRefreshed]);

  return (
    <SiteProfileProvider value={siteProfile}>
    <>
      <div
        className={`page page--with-mobile-nav ${menuOpen ? "page--blurred" : ""}`}
        inert={menuOpen || cart.open ? true : undefined}
      >
        <a className="skip-link" href="#main">
          Перейти к контенту
        </a>

        {isShop ? (
          <ShopChrome
            menuOpen={menuOpen}
            onMenuToggle={toggleMenu}
            cartCount={cart.count}
            onCartOpen={() => cart.setOpen(true)}
            categoryLinks={categoryLinks}
            categoryMarks={categoryMarks}
          />
        ) : (
          <MainChrome
            menuOpen={menuOpen}
            onMenuToggle={toggleMenu}
          />
        )}

        <main id="main" className={isShop ? "main--shop" : undefined}>{children}</main>

        {isShop ? (
          <ShopFooter catalogLinks={categoryLinks} siteProfile={siteProfile} backToTop={backToTopMode === "near-footer" ? backToTop : null} />
        ) : (
          <Footer siteProfile={siteProfile} backToTop={backToTopMode === "near-footer" ? backToTop : null} />
        )}

        {backToTopMode === "floating" ? backToTop : null}
        <MobileBottomNav context={isShop ? "shop" : "main"} cartCount={cart.count} />
      </div>

      <DualPaneMenu
        isOpen={menuOpen}
        onClose={closeMenu}
        menu={menu}
        context={isShop ? "shop" : "main"}
        title={isShop ? "Меню BIZON Shop" : "Меню BIZON Tires"}
        homeHref={isShop ? ROUTES.shop : ROUTES.home}
        homeLabel={isShop ? "BIZON SHOP" : "BIZON"}
        featuredItem={isShop ? { name: "Выбрать диски", link: "/shop#wheels" } : null}
        cartItem={isShop ? {
          name: `Корзина${cart.count > 0 ? ` · ${cart.count}` : ""}`,
          link: ROUTES.shopCart,
        } : null}
      />

      <CartDrawer
        cartKind={cartKind}
        open={isShop && cart.open}
        items={cart.items}
        onClose={() => cart.setOpen(false)}
        onRemove={cart.removeItem}
        onQuantityChange={cart.setQuantity}
        onClear={cart.clear}
      />
    </>
    </SiteProfileProvider>
  );
}
