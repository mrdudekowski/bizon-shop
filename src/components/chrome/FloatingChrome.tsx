"use client";

import type { MouseEventHandler, ReactNode, Ref } from "react";
import { useEffect, useRef, useState } from "react";

import BurgerToggle from "@/components/BurgerToggle/BurgerToggle";
import { ChromeNavIcon } from "@/components/chrome/ChromeNavIcon";

import { nextChromeVisibility, type ChromeVisibility } from "./chromeVisibility";
import styles from "./FloatingChrome.module.css";
import { useAdaptiveChrome, type ChromeTone } from "./useAdaptiveChrome";

type FloatingChromeProps = {
  ariaLabel: string;
  menuOpen: boolean;
  onMenuToggle(open: boolean): void;
  menuLabel?: boolean;
  brand: ReactNode;
  startNavigation?: ReactNode;
  navigation?: ReactNode;
  utility?: ReactNode;
  action?: ReactNode;
  toneAttribute: string;
  fallbackTone: ChromeTone;
  surface: "main" | "shop";
  rootRef?: Ref<HTMLDivElement>;
  onMouseLeave?: MouseEventHandler<HTMLDivElement>;
};

export function ChromeWordmark() {
  return (
    <span className={styles.wordmark}>
      <img
        data-on="light"
        src="/brand/logo-navbar-black.png"
        alt=""
        width={300}
        height={69}
      />
      <img
        data-on="dark"
        src="/brand/logo-navbar-white.png"
        alt=""
        width={300}
        height={69}
      />
    </span>
  );
}

export function ChromeSiteSwitcher() {
  return (
    <button
      type="button"
      className={styles.siteSwitcher}
      aria-label="Переключение между BIZON и BIZON SHOP"
    >
      <ChromeNavIcon name="globe" />
    </button>
  );
}

export function FloatingChrome({
  ariaLabel,
  menuOpen,
  onMenuToggle,
  menuLabel = false,
  brand,
  startNavigation,
  navigation,
  utility,
  action,
  toneAttribute,
  fallbackTone,
  surface,
  rootRef,
  onMouseLeave,
}: FloatingChromeProps) {
  const { tone } = useAdaptiveChrome(toneAttribute, fallbackTone);
  const [visibility, setVisibility] = useState<ChromeVisibility>("shown");
  const previousScroll = useRef(0);

  useEffect(() => {
    const syncVisibility = () => {
      const scrollY = window.scrollY;
      setVisibility((current) =>
        nextChromeVisibility(
          current,
          scrollY,
          previousScroll.current,
          window.innerHeight / 3,
        ),
      );
      previousScroll.current = scrollY;
    };
    const resetToCurrentPosition = () => {
      previousScroll.current = window.scrollY;
      setVisibility(window.scrollY <= window.innerHeight / 3 ? "shown" : "hidden");
    };
    resetToCurrentPosition();
    window.addEventListener("scroll", syncVisibility, { passive: true });
    window.addEventListener("resize", resetToCurrentPosition, { passive: true });
    return () => {
      window.removeEventListener("scroll", syncVisibility);
      window.removeEventListener("resize", resetToCurrentPosition);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={styles.chrome}
      data-tone={tone}
      data-visibility={visibility}
      inert={visibility === "hidden" || undefined}
      data-main-chrome={surface === "main" ? "" : undefined}
      data-shop-chrome={surface === "shop" ? "" : undefined}
      onMouseLeave={onMouseLeave}
    >
      <nav className={styles.bar} aria-label={ariaLabel}>
        <div className={styles.start}>
          <div className={styles.burgerButton}>
            <BurgerToggle
              isOpen={menuOpen}
              onToggle={onMenuToggle}
              inverted={tone === "dark"}
              showLabel={menuLabel}
            />
          </div>
          {startNavigation ? <div className={`${styles.navigation} ${styles.startNavigation}`}>{startNavigation}</div> : null}
        </div>
        <div className={styles.brand}>{brand}</div>
        <div className={styles.end}>
          {navigation ? <div className={styles.navigation}>{navigation}</div> : null}
          {utility ? <div className={styles.utility}>{utility}</div> : null}
          <div className={styles.action}>{action}</div>
        </div>
      </nav>
    </div>
  );
}
