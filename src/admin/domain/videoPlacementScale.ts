import type { FocalViewport } from "./types";

const MAX_VIDEO_SCALE = 3;
const MIN_NON_MOBILE_VIDEO_SCALE = 0.25;

export function normalizeVideoScaleForViewport(viewport: FocalViewport, scale: number): number {
  const minimum = viewport === "mobile" ? 1 : MIN_NON_MOBILE_VIDEO_SCALE;
  return Math.min(MAX_VIDEO_SCALE, Math.max(minimum, scale));
}
