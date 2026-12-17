import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, TorusGeometry } from "three";
import { describe, expect, it } from "vitest";

import { projectedTireEllipse, ringAngleDelta } from "./tireSpinRing";

describe("projectedTireEllipse", () => {
  it("projects the tire bounds into screen pixels with the requested margin", () => {
    const tire = new Group();
    tire.add(new Mesh(new BoxGeometry(2, 4, 0.5), new MeshBasicMaterial()));
    const camera = new PerspectiveCamera(60, 1.5, 0.1, 100);
    camera.position.set(0, 0, 8);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const ring = projectedTireEllipse(tire, camera, 300, 200, 1.1);

    expect(ring?.cx).toBeCloseTo(150, 6);
    expect(ring?.cy).toBeCloseTo(100, 6);
    expect(ring?.rx).toBeCloseTo(24.6, 0);
    expect(ring?.ry).toBeCloseTo(49.2, 0);
  });

  it("tracks the tire when the camera moves and zooms", () => {
    const tire = new Group();
    tire.rotation.y = 0.35;
    tire.add(new Mesh(new BoxGeometry(2, 4, 0.5), new MeshBasicMaterial()));
    const camera = new PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 8);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const initial = projectedTireEllipse(tire, camera, 200, 200)!;

    camera.position.set(0, 0, 4);
    camera.lookAt(0, 0, 0);
    camera.zoom = 2;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const zoomed = projectedTireEllipse(tire, camera, 200, 200)!;

    expect(zoomed.cx).toBeCloseTo(100, 6);
    expect(zoomed.cy).toBeCloseTo(100, 6);
    expect(zoomed.rx).toBeGreaterThan(initial.rx);
    expect(zoomed.ry).toBeGreaterThan(initial.ry);
  });

  it("returns null for an empty viewport or object bounds", () => {
    const camera = new PerspectiveCamera(60, 1, 0.1, 100);
    expect(projectedTireEllipse(new Group(), camera, 200, 200)).toBeNull();
    expect(projectedTireEllipse(new Group(), camera, 0, 200)).toBeNull();
  });

  it("projects a torus surface tightly instead of inflating its world-space box", () => {
    const ring = new Mesh(new TorusGeometry(2, .08, 8, 64), new MeshBasicMaterial());
    const camera = new PerspectiveCamera(50, 1, .1, 100);
    camera.position.set(3.5, 1.2, 7);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const projected = projectedTireEllipse(ring, camera, 400, 400)!;
    expect(projected.rx).toBeLessThan(125);
    expect(projected.ry).toBeLessThan(125);
  });
});

describe("ringAngleDelta", () => {
  it("converts tangent movement around an ellipse to signed radians", () => {
    expect(ringAngleDelta(100, 100, 40, 80, { x: 140, y: 100 }, { x: 100, y: 180 }))
      .toBeCloseTo(Math.PI / 2, 8);
  });

  it("takes the short angular path across the -π/π boundary", () => {
    const ellipse = { cx: 100, cy: 100, rx: 40, ry: 80 };
    const from = { x: ellipse.cx + ellipse.rx * Math.cos(3.1), y: ellipse.cy + ellipse.ry * Math.sin(3.1) };
    const to = { x: ellipse.cx + ellipse.rx * Math.cos(-3.1), y: ellipse.cy + ellipse.ry * Math.sin(-3.1) };

    expect(ringAngleDelta(ellipse.cx, ellipse.cy, ellipse.rx, ellipse.ry, from, to)).toBeCloseTo(0.0831853, 6);
  });
});
