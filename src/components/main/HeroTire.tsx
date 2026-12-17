"use client";

import Image from "next/image";
import Link from "next/link";
import { CircleDot, Grid3X3, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { BrandModelName } from "@/components/BrandModelName/BrandModelName";
import { getRuntimeModelHref } from "@/lib/catalog/tireReadModel";
import type { TireViewer } from "./tireViewer";
import styles from "./HeroTire.module.css";

export function HeroTire() {
  const stage = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const spinRing = useRef<SVGSVGElement>(null);
  const viewer = useRef<TireViewer | null>(null);
  const [ready, setReady] = useState(false);
  const [macro, setMacro] = useState(false);

  useEffect(() => {
    const canvas = surface.current;
    const ring = spinRing.current;
    const container = stage.current;
    if (!canvas || !ring || !container || !window.IntersectionObserver || !window.ResizeObserver) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let request: AbortController | undefined;
    let failed = false;

    function release() {
      request?.abort();
      request = undefined;
      viewer.current?.dispose();
      viewer.current = null;
    }

    function poster() {
      release();
      setReady(false);
      setMacro(false);
    }

    function fallback() {
      failed = true;
      poster();
    }

    async function update() {
      if (reduced.matches) return poster();
      const active = visible && !document.hidden;
      viewer.current?.setActive(active);
      if (!active || request || failed) return;
      const controller = new AbortController();
      request = controller;
      try {
        if (!canvas.getContext("webgl2", { alpha: true, antialias: true })) return fallback();
        const { createTireViewer } = await import("./tireViewer");
        if (controller.signal.aborted) return;
        const instance = await createTireViewer(canvas, ring, controller.signal, fallback);
        if (controller.signal.aborted) return instance.dispose();
        viewer.current = instance;
        instance.setActive(visible && !document.hidden);
        setReady(true);
      } catch {
        if (!controller.signal.aborted) fallback();
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      void update();
    });
    observer.observe(container);
    reduced.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    canvas.addEventListener("webglcontextlost", fallback);
    return () => {
      observer.disconnect();
      reduced.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      canvas.removeEventListener("webglcontextlost", fallback);
      release();
    };
  }, []);

  function changeView(next: boolean) {
    viewer.current?.setMacro(next);
    setMacro(next);
  }

  return (
    <div ref={stage} className={styles.stage} data-ready={ready} data-macro={macro}>
      <div className={styles.surface}>
        <Image
          src="/images/hero/truck-1200r20.webp"
          alt="Грузовая шина 12.00R20 с блочным протектором на стальном диске"
          fill priority sizes="(min-width: 768px) 52vw, 100vw"
          className={styles.poster}
          aria-hidden={ready}
        />
        <canvas
          ref={surface}
          tabIndex={ready ? 0 : -1}
          aria-hidden={!ready}
          aria-label="Шина 12.00R20. Перетаскивайте для вращения. Протектор: вверх и вниз. Общий вид: свободный обзор по горизонтали и вертикали. Масштаб: колесом мыши над шиной или двумя пальцами. Вне шины колесо мыши прокручивает страницу."
          role="group"
        />
        <svg
          ref={spinRing}
          className={styles.spinRing}
          data-spin-ring
          data-dragging="false"
          data-hover="false"
          aria-label="Вращение шины: проведите по кольцу"
          aria-hidden={!(ready && !macro)}
          role="group"
          tabIndex={ready && !macro ? 0 : -1}
          preserveAspectRatio="none"
        >
          <ellipse data-spin-ring-hit className={styles.spinRingHit} />
        </svg>
      </div>
      <Link
        className={styles.modelName}
        href={getRuntimeModelHref({ tireTypeSlug: "tbr", slug: "dsr158" })}
        data-model-caption
      >
        <BrandModelName name="BIZON DSR158" />
      </Link>
      {ready && (
        <div className={styles.controls} role="group" aria-label="Ракурс и масштаб шины">
          <button type="button" aria-label="Общий вид" aria-pressed={!macro} onClick={() => changeView(false)}>
            <CircleDot size={21} strokeWidth={1.8} aria-hidden />
          </button>
          <button type="button" aria-label="Протектор" aria-pressed={macro} onClick={() => changeView(true)}>
            <Grid3X3 size={21} strokeWidth={1.8} aria-hidden />
          </button>
          {!macro ? <>
            <button type="button" aria-label="Приблизить" onClick={() => viewer.current?.zoomOverall(1)}>
              <ZoomIn size={21} strokeWidth={1.8} aria-hidden />
            </button>
            <button type="button" aria-label="Отдалить" onClick={() => viewer.current?.zoomOverall(-1)}>
              <ZoomOut size={21} strokeWidth={1.8} aria-hidden />
            </button>
          </> : null}
        </div>
      )}
    </div>
  );
}
