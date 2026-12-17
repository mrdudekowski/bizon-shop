import { Box3, Camera, Mesh, Object3D, TorusGeometry, Vector3 } from "three";

export type ProjectedTireEllipse = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
};

type Point = { x: number; y: number };

/** Projects an object's world-space footprint into canvas pixel coordinates. */
export function projectedTireEllipse(
  object: Object3D,
  camera: Camera,
  width: number,
  height: number,
  margin = 1.08,
): ProjectedTireEllipse | null {
  if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) return null;

  object.updateWorldMatrix(true, true);
  camera.updateWorldMatrix(true, false);

  // Only the centreline is interactive. The transparent stroke already covers
  // the tube thickness. Reuse a single vector instead of projecting every face.
  if (object instanceof Mesh && object.geometry instanceof TorusGeometry) {
    const { radius, tubularSegments } = object.geometry.parameters;
    const point = new Vector3();
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (let i = 0; i < tubularSegments; i++) {
      const a = i * 2 * Math.PI / tubularSegments;
      point.set(radius * Math.cos(a), radius * Math.sin(a), 0)
        .applyMatrix4(object.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      if (point.z >= 0) return null;
      point.applyMatrix4(camera.projectionMatrix);
      const x = (1 + point.x) * width / 2;
      const y = (1 - point.y) * height / 2;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return {
      cx: (left + right) / 2, cy: (top + bottom) / 2,
      rx: (right - left) * margin / 2, ry: (bottom - top) * margin / 2,
    };
  }
  const bounds = new Box3().setFromObject(object);
  if (bounds.isEmpty()) return null;

  const screenPoints: Point[] = [];
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        const point = new Vector3(x, y, z);
        point.project(camera);
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) return null;
        screenPoints.push({
          x: (point.x + 1) * width / 2,
          y: (1 - point.y) * height / 2,
        });
      }
    }
  }

  const xs = screenPoints.map(point => point.x);
  const ys = screenPoints.map(point => point.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const scale = Number.isFinite(margin) && margin > 0 ? margin : 1;

  return {
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
    rx: (right - left) * scale / 2,
    ry: (bottom - top) * scale / 2,
  };
}

/** Returns the shortest signed angular movement between two points on an ellipse. */
export function ringAngleDelta(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: Point,
  to: Point,
): number {
  if (rx <= 0 || ry <= 0) return 0;
  const fromAngle = Math.atan2((from.y - cy) / ry, (from.x - cx) / rx);
  const toAngle = Math.atan2((to.y - cy) / ry, (to.x - cx) / rx);
  let delta = toAngle - fromAngle;
  if (delta <= -Math.PI) delta += Math.PI * 2;
  else if (delta > Math.PI) delta -= Math.PI * 2;
  return delta;
}
