import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, Raycaster, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const glb = await readFile(process.argv[2] ?? new URL("../../public/models/truck-1200r20.glb", import.meta.url));
const { scene } = await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length), "");
assert.ok(!glb.includes("DOUBLE STAR"), "Old branding present");
scene.updateMatrixWorld();
const walls = scene.children.filter(m => m.material.name === "Sidewall");
assert.equal(walls.length, 2);
assert.ok(walls[0].geometry === walls[1].geometry, "Expected two instances of the same moulded wall");
assert.ok(!scene.children.some(m => /^(BIZON|DSR158|12.*R20|156|Long_Haul_badge|LONG_HAUL)/.test(m.name)),
  "Raised dies must not be visible on the moulded wall");
// Points in the original die outlines, measured in mm from the axle.
const strokes = {
  BIZON: [[-144.73,373.58],[-79.38,390.55],[-27.81,396.16],[42.75,397.09],[159.28,376.92]],
  DSR158: [[355.41,136.91],[396.23,64.18],[401.1,-31.24]],
  "12.00R20": [[-391.29,-86.69],[-383.53,-48.46],[-411.7,55.86]],
  "156 / 153 J 20 PR": [[81.15,-391.62],[4.43,-399.87],[-79.56,-391.7]],
  "LONG HAUL": [[-304.76,162.46],[-225.6,259.28]],
  badge: [[-345,251.05],[-310.38,252.6],[-298.96,237.67]],
};
for (const side of [-1, 1]) {
  function recess(x, y) {
    const ray = new Raycaster(new Vector3(side*x/1000, y/1000, side*.3), new Vector3(0,0,-side));
    const hit = ray.intersectObjects(walls)[0];
    assert.ok(hit && hit.point.z*side > .13, `Missing wall at ${x},${y} side ${side}`);
    const delta = Math.hypot(x, y)-399;
    return 157.5 - delta**2*(delta < 0 ? .00154 : .00143) - 1000*side*hit.point.z;
  }
  for (const [label, points] of Object.entries(strokes)) {
    for (const [x,y] of points) {
      const depth = recess(x,y);
      assert.ok(Math.abs(depth-1.05) < .1, `${label} side ${side} at ${x},${y}: ${depth} mm`);
    }
  }
  for (const [x,y] of [[-127.95,363.32],[-139.24,389.07],[69.79,378.77],[411.56,-32.29],[-397.13,55.85]]) {
    assert.ok(Math.abs(recess(x,y)) < .1, `Filled counter at ${x},${y}`);
  }
}
for (const name of ["Dish", "Lip", "Vents", "Hex_nuts"]) {
  const color = scene.getObjectByName(name).geometry.getAttribute("color");
  assert.ok(color && Array.from({ length: color.count }, (_, i) => color.getX(i)).some(x => x < .95), name);
}
const bounds = new Box3().setFromObject(scene, true);
const size = bounds.getSize(new Vector3()).multiplyScalar(1000);
const center = bounds.getCenter(new Vector3()).multiplyScalar(1000);
assert.ok(size.distanceTo(new Vector3(1125, 1125, 315)) < .05, JSON.stringify(size));
assert.ok(center.length() < .05, JSON.stringify(center));
let crown = 0;
let bed = 0;
let triangles = 0;
const pitches = new Set();
const point = new Vector3();
for (const mesh of scene.children) {
  const { position, normal, uv } = mesh.geometry.attributes;
  triangles += mesh.geometry.index.count / 3;
  const name = mesh.material.name;
  if (name === "Tread") pitches.add(mesh);
  if (name === "Tread" || name === "Sidewall") {
    assert.equal(uv.count, position.count);
    assert.ok(uv.array.every(Number.isFinite));
  }
  for (let i = 0; i < position.count; i++) {
    assert.ok(Math.abs(point.fromBufferAttribute(normal, i).length() - 1) < .001, mesh.name);
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    const radius = Math.hypot(point.x, point.y) * 1000;
    if (name === "Tread") crown = Math.max(crown, radius);
    if (name === "Carcass") bed = Math.max(bed, radius);
  }
}
assert.equal(pitches.size, 48);
assert.equal(new Set([...pitches].map((mesh) => mesh.geometry)).size, 1);
assert.ok(Math.abs(crown - bed - 18) < .05, String(crown - bed));
// Sample actual solid geometry using the unrolled pitch coordinates in mm.
function depthAt(width, travel) {
  const a = travel / 562.5;
  const ray = new Raycaster(new Vector3(.7 * Math.sin(a), .7 * Math.cos(a), width / 1000),
    new Vector3(-Math.sin(a), -Math.cos(a), 0));
  const hit = ray.intersectObjects([...pitches])[0];
  assert.ok(hit, `Missing tread at ${width},${travel}`);
  return crown - 1000 * Math.hypot(hit.point.x, hit.point.y);
}
assert.ok(depthAt(0, 0) > 6 && depthAt(0, 0) < 8, "Centre slot must have a floor");
assert.ok(depthAt(0, 24) < .2, "Centre slot must stop within the lug");
assert.ok(depthAt(110, 30) - depthAt(110, 19) > 6, "Shoulder chevron missing");
for (let i = 0; i < pitches.size; i++) {
  assert.ok(depthAt(0, 24 + i * Math.PI * 1125 / 48) < .2, "Broken pitch at " + i);
}
console.log({ bytes: glb.length, triangles, size, center, depth: crown - bed, pitches: pitches.size });
