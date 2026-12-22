import { describe, expect, it } from "vitest";

import { normalizeVideoScaleForViewport } from "./videoPlacementScale";

describe("normalizeVideoScaleForViewport", () => {
  it("keeps mobile videos at cover scale or above", () => {
    expect(normalizeVideoScaleForViewport("mobile", 0.42)).toBe(1);
    expect(normalizeVideoScaleForViewport("mobile", 1.5)).toBe(1.5);
    expect(normalizeVideoScaleForViewport("mobile", 4)).toBe(3);
  });

  it("preserves the current desktop and tablet zoom range", () => {
    expect(normalizeVideoScaleForViewport("desktop", 0.42)).toBe(0.42);
    expect(normalizeVideoScaleForViewport("tablet", 0.1)).toBe(0.25);
  });
});
