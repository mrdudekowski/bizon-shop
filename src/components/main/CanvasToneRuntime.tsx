"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { getCanvasTone } from "./canvasToneState";

export function CanvasToneRuntime() {
  const pathname = usePathname();

  useEffect(() => {
    const normalizedPath = pathname?.replace(/\/+$/, "") || "/";
    const page = normalizedPath === "/" ? "home" : normalizedPath === "/shop" ? "shop" : null;
    if (!page) return undefined;

    const body = document.body;
    const homeShop = page === "home" ? document.getElementById("home-shop") : null;
    const categories = page === "shop" ? document.getElementById("categories") : null;
    const shopFooter = page === "shop" ? document.querySelector<HTMLElement>('[data-site-footer="shop"]') : null;
    const targets = page === "home" ? [homeShop] : [categories, shopFooter];

    body.dataset.canvasPage = page;

    const updateTone = () => {
      const tone = getCanvasTone(
        normalizedPath,
        {
          homeShop: homeShop?.getBoundingClientRect() ?? null,
          categories: categories?.getBoundingClientRect() ?? null,
          shopFooter: shopFooter?.getBoundingClientRect() ?? null,
        },
        window.innerHeight,
      );
      if (tone) body.dataset.canvasTone = tone;
    };

    updateTone();

    const observer = new IntersectionObserver(updateTone, {
      threshold: Array.from({ length: 21 }, (_, index) => index / 20),
    });
    targets.forEach((target) => {
      if (target) observer.observe(target);
    });

    return () => {
      observer.disconnect();
      if (body.dataset.canvasPage === page) {
        delete body.dataset.canvasPage;
        delete body.dataset.canvasTone;
      }
    };
  }, [pathname]);

  return null;
}
