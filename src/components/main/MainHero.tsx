"use client";

import type { HomeHeroContent } from "@/lib/content/pages/types";
import Image from "next/image";

import styles from "./MainHome.module.css";
import { BackgroundVideo } from "@/components/content/BackgroundVideo";

export function MainHero({ content }: { content: HomeHeroContent }) {
  const hero = content;

  return (
    <section className={styles.hero} data-main-chrome-tone="dark" data-canvas-tone="dark">
      {hero.video ? <BackgroundVideo video={hero.video} className={styles.heroImage} /> : <Image className={styles.heroImage} src="/images/hero/truck-1200r20.webp" alt="" fill priority sizes="100vw" />}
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
    </section>
  );
}
