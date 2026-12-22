"use client";

import Image from "next/image";
import Link from "next/link";

import type { ShopVehiclesContent } from "@/lib/content/pages/types";

import styles from "./ShopVehicleBento.module.css";

type Props = Pick<ShopVehiclesContent, "eyebrow" | "title" | "lead" | "cta" | "slides">;

export function ShopVehicleBento({ eyebrow, title, lead, cta, slides }: Props) {
  return (
    <section
      className={styles.section}
      data-shop-section="vehicles"
      data-shop-chrome-tone="light"
      aria-labelledby="vehicles-title"
    >
      <div className={styles.inner}>
        <div className={styles.header}>
          <div className={styles.intro}>
            <p className={styles.eyebrow}>{eyebrow}</p>
            <h2 id="vehicles-title">{title}</h2>
            <p className={styles.lead}>{lead}</p>
          </div>
          {cta.href.trim() ? (
            <Link className={styles.action} href={cta.href}>{cta.label}</Link>
          ) : null}
        </div>

        <div className={styles.gallery}>
          {slides.map((story, index) => (
            <figure className={index < 2 ? styles.feature : styles.card} key={`${story.image}-${index}`}>
              <Image
                className={styles.panelImage}
                src={story.image}
                alt={story.alt}
                fill
                priority={index < 2}
                sizes={index < 2 ? "(max-width: 767px) 100vw, 50vw" : "(max-width: 767px) 100vw, 33vw"}
              />
              <figcaption className={styles.caption}>{story.title}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
