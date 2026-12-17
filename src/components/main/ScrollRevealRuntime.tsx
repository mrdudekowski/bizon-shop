"use client";

import { useEffect } from "react";

/** Reveals marked homepage content once as it enters the viewport. */
export function ScrollRevealRuntime() {
  useEffect(() => {
    const items = Array.from(document.querySelectorAll<HTMLElement>("[data-scroll-reveal]"));
    if (items.length === 0) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion || typeof IntersectionObserver === "undefined") {
      items.forEach((item) => item.setAttribute("data-scroll-reveal-state", "visible"));
      return;
    }

    const groupIndexes = new Map<Element, number>();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const item = entry.target as HTMLElement;
        item.setAttribute("data-scroll-reveal-state", "visible");
        observer.unobserve(item);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });

    items.forEach((item) => {
      const group = item.closest("[data-scroll-reveal-group]") ?? item.parentElement ?? item;
      const index = groupIndexes.get(group) ?? 0;
      groupIndexes.set(group, index + 1);
      item.style.setProperty("--scroll-reveal-order", String(index));
      item.setAttribute("data-scroll-reveal-state", "pending");
      observer.observe(item);
    });

    return () => observer.disconnect();
  }, []);

  return null;
}
