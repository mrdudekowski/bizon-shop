import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, Raycaster, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const glb = await readFile(new URL("../../public/models/truck-1200r20.glb", import.meta.url));
const { scene } = await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length), "");
assert.ok(!glb.includes("DOUBLE STAR"), "Old branding present");
const marking = scene.children.find(m => m.name.startsWith("BIZON"));
assert.ok(marking && marking.geometry.attributes.position.count > 100, "Missing moulded BIZON mark");
const logoSize = new Box3().setFromObject(marking, true).getSize(new Vector3());
assert.ok(logoSize.x > .25 && logoSize.y > .05 && logoSize.z > .001);
scene.updateMatrixWorld();
for (const name of ["Long_Haul_badge", "LONG_HAUL", "DSR158"]) {
  const marks = scene.children.filter(mesh => mesh.name.startsWith(name));
  assert.equal(marks.length, 2, name);
  assert.equal(marks[0].geometry, marks[1].geometry);
  const sides = marks.map(mesh => {
    assert.equal(mesh.material.name, "Emboss");
    const box = new Box3().setFromObject(mesh, true);
    return Math.sign(box.getCenter(new Vector3()).z);
  });
  assert.equal(sides[0]*sides[1], -1, name);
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
