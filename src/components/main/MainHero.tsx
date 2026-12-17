"use client";

import type { HomeHeroContent } from "@/lib/content/pages/types";

import styles from "./MainHome.module.css";
import { HeroTire } from "./HeroTire";

export function MainHero({ content }: { content: HomeHeroContent }) {
  const hero = content;

  return (
    <section className={styles.hero} data-main-chrome-tone="dark" data-canvas-tone="dark">
      <div className={styles.inner}>
        <div className={styles.heroCopy}>
          {hero.eyebrow ? <p className={styles.eyebrow}>{hero.eyebrow}</p> : null}
          <h1>{hero.title}</h1>
          <p>{hero.lead}</p>
          {hero.metricLabel || hero.metricText ? (
            <div className={styles.heroMetric}>
              {hero.metricLabel ? <strong>{hero.metricLabel}</strong> : null}
              {hero.metricText ? <span>{hero.metricText}</span> : null}
            </div>
          ) : null}
        </div>
      </div>
      <HeroTire />
    </section>
  );
}
