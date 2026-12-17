"use client";

import Image from "next/image";
import { useState } from "react";
import styles from "./RecoveryCarousel.module.css";

export type RecoveryCarouselSlide = {
  id: string;
  title: string;
  imageUrl: string;
  imageAlt: string;
};

export function RecoveryCarousel({ slides }: { slides: RecoveryCarouselSlide[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  if (slides.length === 0) return null;

  const visibleCount = Math.min(5, slides.length);
  const firstOffset = -Math.floor((visibleCount - 1) / 2);
  const visibleSlides = Array.from({ length: visibleCount }, (_, index) => {
    const offset = firstOffset + index;
    const slideIndex = (activeIndex + offset + slides.length) % slides.length;
    return { slide: slides[slideIndex], offset };
  });
  const activeSlide = slides[activeIndex];

  function move(direction: -1 | 1) {
    setActiveIndex((current) => (current + direction + slides.length) % slides.length);
  }

  return (
    <section className={styles.carousel} aria-label="Шины для восстановления и утилизации" aria-roledescription="карусель">
      {slides.length > 1 ? (
        <button type="button" className={styles.control} aria-label="Предыдущая модель" onClick={() => move(-1)}>
          ‹
        </button>
      ) : <span aria-hidden="true" />}
      <div className={styles.track} data-count={visibleCount}>
        {visibleSlides.map(({ slide, offset }) => (
          <div className={styles.slide} data-position={offset === 0 ? "center" : Math.abs(offset) === 1 ? "near" : "far"} style={{ gridColumn: offset + 3 }} key={`${slide.id}-${offset}`}>
            <div className={styles.imageFrame}>
              <Image src={slide.imageUrl} alt={slide.imageAlt} fill sizes="(max-width: 767px) 68vw, (max-width: 1279px) 34vw, 22vw" />
            </div>
          </div>
        ))}
      </div>
      {slides.length > 1 ? (
        <button type="button" className={styles.control} aria-label="Следующая модель" onClick={() => move(1)}>
          ›
        </button>
      ) : <span aria-hidden="true" />}
      <p className={styles.caption} aria-live="polite">
        <strong>{activeSlide.title}</strong>
        <span>{activeIndex + 1} / {slides.length}</span>
      </p>
    </section>
  );
}
