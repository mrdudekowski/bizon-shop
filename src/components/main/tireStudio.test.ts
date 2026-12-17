import { describe, expect, it } from "vitest";
import {
  Box3, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshStandardMaterial, Texture,
} from "three";

import { applyTreadRotation, applyWheelFinish, instanceRepeats } from "./tireStudio";

describe("tire studio", () => {
  it("invalidates the cached shadow whenever the tire rolls", () => {
    const tire = new Group();
    const shadowMap = { enabled: true, needsUpdate: false };

    expect(applyTreadRotation(tire, .3, shadowMap)).toBe(true);
    expect(tire.rotation.z).toBe(.3);
    expect(shadowMap.needsUpdate).toBe(true);

    shadowMap.needsUpdate = false;
    expect(applyTreadRotation(tire, .3, shadowMap)).toBe(false);
    expect(shadowMap.needsUpdate).toBe(false);
  });

  it("draws a row of linked blocks together without moving them or merging other compounds", () => {
    const tire = new Group();
    const geometry = new BoxGeometry(.06, .02, .04);
    const rubber = new MeshStandardMaterial();
    for (let i = 0; i < 48; i++) {
      const block = new Mesh(geometry, rubber);
      block.rotation.z = i * Math.PI / 24;
      block.position.set(Math.sin(block.rotation.z), Math.cos(block.rotation.z), 0);
      tire.add(block);
    }
    const trim = new Mesh(geometry, rubber.clone());
    tire.add(trim);
    const before = new Box3().setFromObject(tire);
    const batches = instanceRepeats(tire);
    expect(batches).toHaveLength(1);
    expect(batches[0]).toBeInstanceOf(InstancedMesh);
    expect(batches[0].count).toBe(48);
    expect(tire.children).toHaveLength(2);
    expect(tire.children).toContain(trim);
    const after = new Box3().setFromObject(tire);
    expect(before.min.distanceTo(after.min)).toBeLessThan(.000001);
    expect(before.max.distanceTo(after.max)).toBeLessThan(.000001);
  });

  it("adds a shared scuffed finish and usable UVs only to wheel metals", () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([
      -.1, 0, -.1, .1, 0, -.1, 0, 0, .1,
    ], 3));
    const steel = new MeshStandardMaterial({ name: "Spun steel", roughness: .29, metalness: .95 });
    const rubber = new MeshStandardMaterial({ name: "Sidewall" });
    const wheel = new Mesh(geometry, steel);
    const tire = new Mesh(new BoxGeometry(), rubber);
    const colorMap = new Texture();
    const surfaceMap = new Texture();

    applyWheelFinish([wheel, tire], colorMap, surfaceMap);

    expect(geometry.getAttribute("uv").count).toBe(geometry.getAttribute("position").count);
    expect(Array.from(geometry.getAttribute("uv").array).every(Number.isFinite)).toBe(true);
    expect(steel.map).toBe(colorMap);
    expect(steel.roughnessMap).toBe(surfaceMap);
    expect(steel.bumpMap).toBe(surfaceMap);
    expect(steel.roughness).toBe(.4);
    expect(rubber.map).toBeNull();
    expect(tire.material).toBe(rubber);
  });
});
