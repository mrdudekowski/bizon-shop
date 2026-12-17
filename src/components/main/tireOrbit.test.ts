import { expect, it } from "vitest";
import { clampOrbitElevation, DEFAULT_ORBIT_ELEVATION, MAX_ORBIT_ELEVATION, tireOrbitPosition } from "./tireOrbit";

it("keeps the initial composition and the same distance at every elevation and azimuth", () => {
  const distance = Math.hypot(3.1, .91);
  const initial = tireOrbitPosition(-.66, DEFAULT_ORBIT_ELEVATION, distance);
  expect(initial[1]).toBeCloseTo(.91);
  expect(Math.hypot(initial[0], initial[2])).toBeCloseTo(3.1);
  for (const elevation of [-MAX_ORBIT_ELEVATION, -.7, 0, .7, MAX_ORBIT_ELEVATION]) {
    for (const azimuth of [-Math.PI, -Math.PI / 2, 0, Math.PI / 2, Math.PI, 20]) {
      const position = tireOrbitPosition(azimuth, elevation, .7);
      expect(Math.hypot(...position)).toBeCloseTo(.7);
      expect(position.every(Number.isFinite)).toBe(true);
      expect(position[1]).toBeGreaterThanOrEqual(0);
    }
  }
});

it("stops at Y=0 and allows the upper hemisphere without flipping at the pole", () => {
  expect(clampOrbitElevation(100)).toBe(MAX_ORBIT_ELEVATION);
  expect(clampOrbitElevation(-100)).toBe(0);
  expect(Math.cos(MAX_ORBIT_ELEVATION)).toBeGreaterThan(0);
  expect(tireOrbitPosition(0, clampOrbitElevation(-100), 1)[1]).toBe(0);
  expect(tireOrbitPosition(0, -Math.PI / 2, 1)[1]).toBe(0);
});
