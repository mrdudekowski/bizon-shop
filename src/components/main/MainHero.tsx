"use client";

import type { HomeHeroContent } from "@/lib/content/pages/types";
import Image from "next/image";
import { responsiveFocalStyle } from "@/lib/content/responsiveFocalPosition";

import styles from "./MainHome.module.css";
import { BackgroundVideo } from "@/components/content/BackgroundVideo";

export function MainHero({ content }: { content: HomeHeroContent }) {
  const hero = content;

  return (
    <section className={styles.hero} data-main-chrome-tone="dark" data-canvas-tone="dark">
      {hero.video ? (
        <BackgroundVideo video={hero.video} className={styles.heroImage} />
      ) : hero.imageUrl ? (
        <Image
          className={`${styles.heroImage} responsiveFocalImage`}
          src={hero.imageUrl}
          alt=""
          fill
          priority
          sizes="100vw"
          style={responsiveFocalStyle(hero.imageFocalByViewport, hero.imageFocalX, hero.imageFocalY)}
        />
      ) : null}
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
