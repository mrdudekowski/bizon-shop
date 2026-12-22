export type VideoViewport = "desktop" | "tablet" | "mobile";

const MAX_VIDEO_SCALE = 3;
const MIN_NON_MOBILE_VIDEO_SCALE = 0.25;

export function videoScaleForViewport(viewport: VideoViewport, scale?: number): number {
  const minimum = viewport === "mobile" ? 1 : MIN_NON_MOBILE_VIDEO_SCALE;
  const safeScale = typeof scale === "number" && Number.isFinite(scale) ? scale : 1;
  return Math.min(MAX_VIDEO_SCALE, Math.max(minimum, safeScale));
}
