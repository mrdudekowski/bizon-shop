"use client";

import { useEffect, useRef, useState } from "react";
import type { VideoBackground as VideoBackgroundContent } from "@/lib/content/pages/types";
import { videoScaleForViewport } from "@/lib/content/videoScale";
import styles from "./BackgroundVideo.module.css";

export function BackgroundVideo({ video, className }: { video?: VideoBackgroundContent; className?: string }) {
  if (!video) return null;
  return <VideoPlayer key={JSON.stringify([video.desktopUrl, video.compactUrl])} video={video} className={className} />;
}

function VideoPlayer({ video, className }: { video: VideoBackgroundContent; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [failed, setFailed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const node = root.current;
    if (!node) return;
    let visible = false;
    const update = () => {
      const nextActive = visible && document.visibilityState === "visible" && !motion.matches;
      if (!nextActive) setIsPlaying(false);
      setActive(nextActive);
    };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }, { rootMargin: "160px" });
    observer.observe(node);
    const visibility = () => update();
    motion.addEventListener("change", visibility);
    document.addEventListener("visibilitychange", visibility);
    return () => { observer.disconnect(); motion.removeEventListener("change", visibility); document.removeEventListener("visibilitychange", visibility); };
  }, []);
  const focal = (viewport: "desktop" | "tablet" | "mobile") => video.focalByViewport?.[viewport] ?? { x: .5, y: .5 };
  const scale = (viewport: "desktop" | "tablet" | "mobile") => videoScaleForViewport(viewport, video.scaleByViewport?.[viewport]);
  const desktop = focal("desktop");
  const tablet = focal("tablet");
  const mobile = focal("mobile");
  const style = {
    "--video-d-x": `${desktop.x * 100}%`, "--video-d-y": `${desktop.y * 100}%`, "--video-d-scale": scale("desktop"),
    "--video-t-x": `${tablet.x * 100}%`, "--video-t-y": `${tablet.y * 100}%`, "--video-t-scale": scale("tablet"),
    "--video-m-x": `${mobile.x * 100}%`, "--video-m-y": `${mobile.y * 100}%`, "--video-m-scale": scale("mobile"),
  } as React.CSSProperties;
  return <div ref={root} className={`${styles.root} ${className ?? ""}`} style={style} aria-hidden="true" data-playing={isPlaying}>
    <img className={styles.poster} src={video.posterUrl} alt="" />
    {active && !failed ? <video className={styles.video} muted autoPlay loop playsInline poster={video.posterUrl} onLoadStart={() => setIsPlaying(false)} onPlaying={() => setIsPlaying(true)} onError={(event) => {
      // Chromium can signal an error on the desktop source when its media query doesn't match.
      if (event.target !== event.currentTarget && event.target !== event.currentTarget.lastElementChild) return;
      setIsPlaying(false);
      setFailed(true);
    }}>
      <source src={video.desktopUrl} type="video/mp4" media="(min-width: 1024px)" />
      <source src={video.compactUrl} type="video/mp4" />
    </video> : null}
  </div>;
}
