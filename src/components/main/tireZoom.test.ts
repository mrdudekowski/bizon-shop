import { expect, it } from "vitest";
import { clampTireZoom, safeTireRadius } from "./tireZoom";

it("keeps the camera and near-plane corners outside the tire at every orbit angle", () => {
  for (const aspect of [.46, .75, 1, 1.8, 3]) {
    const sweptRadius = Math.hypot(1.125 / 2, .315 / 2);
    const corner = Math.hypot(.05, Math.tan(24 * Math.PI / 360) * .05 * Math.hypot(1, aspect));
    const minimum = safeTireRadius(1.125, .315, .05, 24, aspect);
    expect(minimum - corner).toBeGreaterThan(sweptRadius);
    for (const initial of [1.29, 3.1]) {
      const zoom = clampTireZoom(100, initial, minimum);
      expect(initial * Math.exp(-zoom)).toBeCloseTo(minimum);
      expect(clampTireZoom(-100, initial, minimum)).toBe(0);
      expect(clampTireZoom(zoom + .01, initial, minimum)).toBe(zoom);
    }
  }
});

it("supports continuous wheel and pinch distances instead of fixed zoom steps", () => {
  const first = clampTireZoom(.001, 3.1, .7);
  expect(first).toBe(.001);
  const pinch = clampTireZoom(first + Math.log(1.1), 3.1, .7);
  expect(Math.exp(pinch - first)).toBeCloseTo(1.1);
  expect(clampTireZoom(pinch + Math.log(1 / 1.1), 3.1, .7)).toBeCloseTo(first);
});
