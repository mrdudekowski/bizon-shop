"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronUp } from "lucide-react";
import { getBackToTopMode, shouldShowBackToTop } from "./backToTopMode";

/** Кнопка «наверх» в слоте по центру верхнего края подвала. */
export const BackToTop = ({ onScrollToTop }) => {
  const pathname = usePathname();
  const mode = getBackToTopMode(pathname);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (mode === "near-footer") {
      const footer = document.querySelector("[data-site-footer]");
      if (!footer) return undefined;

      const observer = new IntersectionObserver(([entry]) => {
        setIsVisible(entry.isIntersecting);
      });
      observer.observe(footer);
      return () => observer.disconnect();
    }

    const updateVisibility = () => setIsVisible(shouldShowBackToTop(pathname, window.scrollY));
    updateVisibility();
    window.addEventListener("scroll", updateVisibility, { passive: true });
    return () => window.removeEventListener("scroll", updateVisibility);
  }, [mode, pathname]);

  return (
    <button
      type="button"
      className={`back-to-top${isVisible ? " back-to-top--visible" : ""}`}
      aria-label="Прокрутить наверх"
      aria-hidden={!isVisible}
      tabIndex={isVisible ? 0 : -1}
      onClick={onScrollToTop}
    >
      <ChevronUp size={24} strokeWidth={2.5} aria-hidden="true" />
      <span>Наверх</span>
    </button>
  );
};
