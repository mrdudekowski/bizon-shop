import { describe, expect, it } from "vitest";

import { videoScaleForViewport } from "./videoScale";

describe("videoScaleForViewport", () => {
  it("keeps mobile videos at cover scale or above", () => {
    expect(videoScaleForViewport("mobile", 0.42)).toBe(1);
    expect(videoScaleForViewport("mobile", 1.5)).toBe(1.5);
    expect(videoScaleForViewport("mobile", 4)).toBe(3);
  });

  it("preserves desktop and tablet scale behavior", () => {
    expect(videoScaleForViewport("desktop", 0.42)).toBe(0.42);
    expect(videoScaleForViewport("tablet", 0.1)).toBe(0.25);
    expect(videoScaleForViewport("mobile")).toBe(1);
  });
});
