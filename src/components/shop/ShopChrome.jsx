"use client";

import Link from "next/link";
import { useRef } from "react";

import { CartHeaderButton } from "@/components/cart/CartHeaderButton";
import { ChromeNavIcon } from "@/components/chrome/ChromeNavIcon";
import { ChromeSiteSwitcher, ChromeWordmark, FloatingChrome } from "@/components/chrome/FloatingChrome";
import { SiteArrow } from "@/components/SiteArrow/SiteArrow";
import { ROUTES } from "@/constants/navigation";

import styles from "./ShopChrome.module.css";

function CatalogGridIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.2" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.2" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.2" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.2" />
    </svg>
  );
}

export function ShopChrome({ menuOpen, onMenuToggle, cartCount, onCartOpen }) {
  const rootRef = useRef(null);

  return (
    <FloatingChrome
      ariaLabel="Навигация BIZON Shop"
      menuOpen={menuOpen}
      onMenuToggle={onMenuToggle}
      menuLabel
      rootRef={rootRef}
      brand={(
        <span className={styles.brandSlot}>
          <Link
            className={styles.wordmarkLink}
            href="/shop"
            aria-label="BIZON Shop — на главную"
          >
            <ChromeWordmark />
          </Link>
        </span>
      )}
      startNavigation={
        <>
          <Link data-shop-catalog-link href={ROUTES.shopCategories}>
            <ChromeNavIcon name="catalog" />
            <span>Каталог</span>
          </Link>
          <Link href={ROUTES.shopForgedWheels}>
            <ChromeNavIcon name="disk" />
            <span>Диски</span>
          </Link>
        </>
      }
      navigation={
        <>
          <Link data-shop-request href="/contact?subject=wheel-selection">
            Заявка
          </Link>
          <Link href={ROUTES.shopDelivery}>
            <ChromeNavIcon name="delivery" />
            <span>Доставка</span>
          </Link>
        </>
      }
      utility={(
        <Link data-shop-home-link href={ROUTES.home}>
          <span className={styles.desktopHomeIcon}><ChromeNavIcon name="home" /></span>
          <span className={styles.homeBrand}>BIZON</span>
          <SiteArrow direction="ne" className={styles.compactHomeArrow} />
        </Link>
      )}
      action={(
        <>
          <Link
            className={styles.mobileCatalogToggle}
            href={ROUTES.shopCategories}
            aria-label="Каталог BIZON Shop"
          >
            <CatalogGridIcon />
            <span>Каталог</span>
          </Link>
          <span className={styles.cartSlot}>
            <CartHeaderButton count={cartCount} onOpen={onCartOpen} />
          </span>
          <ChromeSiteSwitcher />
        </>
      )}
      toneAttribute="data-shop-chrome-tone"
      fallbackTone="dark"
      surface="shop"
    />
  );
}
