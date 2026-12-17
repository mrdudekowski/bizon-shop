export const DEFAULT_ORBIT_ELEVATION = Math.atan2(.91, 3.1);
export const MAX_ORBIT_ELEVATION = Math.PI / 2 - .04;

export function clampOrbitElevation(angle: number) {
  return Math.max(0, Math.min(MAX_ORBIT_ELEVATION, angle));
}

/** Preserve camera clearance and keep the orbit above the floor, including transitions. */
export function tireOrbitPosition(azimuth: number, elevation: number, distance: number): [number, number, number] {
  const pitch = clampOrbitElevation(elevation);
  const horizontal = distance * Math.cos(pitch);
  return [Math.sin(azimuth) * horizontal, Math.sin(pitch) * distance, Math.cos(azimuth) * horizontal];
}
