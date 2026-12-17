import { describe, expect, it, vi } from "vitest";
import { MeshStandardMaterial, Texture } from "three";

import { setWinterAnisotropy, winterScene } from "./tireWinter";

describe("winter scene", () => {
  it("keeps the baked print while shading snow with packed normal and roughness maps", () => {
    const colour = new Texture();
    const normal = new Texture();
    const roughness = new Texture();
    const disposeColour = vi.spyOn(colour, "dispose");
    const disposeNormal = vi.spyOn(normal, "dispose");
    const disposeRoughness = vi.spyOn(roughness, "dispose");

    const scene = winterScene(colour, normal, roughness, true);
    const material = scene.bed.material as MeshStandardMaterial;

    expect(material.map).toBe(colour);
    expect(material.normalMap).toBe(normal);
    expect(material.roughnessMap).toBe(roughness);
    expect(material.transparent).toBe(true);
    expect(material.roughness).toBeGreaterThan(.8);
    expect(normal.colorSpace).toBe("");
    expect(roughness.colorSpace).toBe("");
    setWinterAnisotropy(material, 2);
    expect([colour.anisotropy, normal.anisotropy, roughness.anisotropy]).toEqual([2, 2, 2]);

    scene.dispose();
    expect(disposeColour).toHaveBeenCalledOnce();
    expect(disposeNormal).toHaveBeenCalledOnce();
    expect(disposeRoughness).toHaveBeenCalledOnce();
  });
});
