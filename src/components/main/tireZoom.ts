/** Keep even the near-plane corners outside the tire's full swept volume. */
export function safeTireRadius(diameter: number, depth: number, near: number, fov: number, aspect: number) {
  const halfHeight = Math.tan(fov * Math.PI / 360) * near;
  const nearCorner = Math.hypot(near, halfHeight, halfHeight * aspect);
  return Math.hypot(diameter / 2, depth / 2) + nearCorner + .04;
}

/** Logarithmic distance makes wheel and pinch zoom continuous at every scale. */
export function clampTireZoom(value: number, defaultRadius: number, minimumRadius: number) {
  return Math.max(0, Math.min(Math.log(Math.max(1, defaultRadius / minimumRadius)), value));
}
