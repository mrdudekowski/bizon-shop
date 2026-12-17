"use client";

import Link from "next/link";

import { ChromeSiteSwitcher, ChromeWordmark, FloatingChrome } from "@/components/chrome/FloatingChrome";
import { ROUTES } from "@/constants/navigation";

type MainChromeProps = {
  menuOpen: boolean;
  onMenuToggle(open: boolean): void;
};

export function MainChrome({
  menuOpen,
  onMenuToggle,
}: MainChromeProps) {
  return (
    <FloatingChrome
      ariaLabel="Навигация BIZON Tires"
      menuOpen={menuOpen}
      onMenuToggle={onMenuToggle}
      menuLabel
      action={<ChromeSiteSwitcher />}
      brand={
        <Link href={ROUTES.home} aria-label="Bizon Tires — на главную">
          <ChromeWordmark />
        </Link>
      }
      toneAttribute="data-main-chrome-tone"
      fallbackTone="dark"
      surface="main"
    />
  );
}
