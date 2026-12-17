import {
  CanvasTexture, Color, Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NoColorSpace, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, SRGBColorSpace, Texture,
  WebGLRenderer,
} from "three";

export function applyTreadRotation(
  tire: Group,
  rotation: number,
  shadowMap: Pick<WebGLRenderer["shadowMap"], "enabled" | "needsUpdate">,
) {
  if (tire.rotation.z === rotation) return false;
  tire.rotation.z = rotation;
  if (shadowMap.enabled) shadowMap.needsUpdate = true;
  return true;
}

/** Blender exports each linked copy as a sibling with its own local matrix. */
export function instanceRepeats(tire: Group) {
  const repeats = new Map<string, Mesh[]>();
  for (const mesh of tire.children) {
    if (!(mesh instanceof Mesh) || Array.isArray(mesh.material) || mesh.children.length) continue;
    const key = mesh.geometry.uuid + mesh.material.uuid;
    const group = repeats.get(key) ?? [];
    group.push(mesh);
    repeats.set(key, group);
  }

  const batches: InstancedMesh[] = [];
  for (const copies of repeats.values()) {
    if (copies.length < 2) continue;
    const first = copies[0];
    const batch = new InstancedMesh(first.geometry, first.material, copies.length);
    batch.name = first.name;
    copies.forEach((mesh, i) => {
      mesh.updateMatrix();
      batch.setMatrixAt(i, mesh.matrix);
      tire.remove(mesh);
    });
    tire.add(batch);
    batches.push(batch);
  }
  return batches;
}

export async function studioTexture(blob: Blob, tile = false) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const texture = new Texture(image);
    if (tile) {
      texture.flipY = false;
      texture.wrapS = texture.wrapT = RepeatWrapping;
    }
    texture.needsUpdate = true;
    return texture;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Shared finish maps for the entire wheel face. */
export function createWheelFinishTextures() {
  const size = 512;
  const colorCanvas = document.createElement("canvas");
  const surfaceCanvas = document.createElement("canvas");
  colorCanvas.width = colorCanvas.height = size;
  surfaceCanvas.width = surfaceCanvas.height = size;
  const colorContext = colorCanvas.getContext("2d");
  const surfaceContext = surfaceCanvas.getContext("2d");
  if (!colorContext || !surfaceContext) throw new Error("Could not create wheel finish maps");

  let seed = 0xb120;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  colorContext.fillStyle = "#fafaf8";
  colorContext.fillRect(0, 0, size, size);
  surfaceContext.fillStyle = "#d8d8d8";
  surfaceContext.fillRect(0, 0, size, size);

  // One wheel face, 560 mm across. Keep abrasion aligned with the actual
  // 125 mm bolt circle radius and the 267 mm lip as the wheel spins.
  const scale = size / 560;
  function scuff(x: number, y: number, radius: number, angle: number, span: number, width: number, strength: number) {
    for (const ctx of [colorContext, surfaceContext]) {
      ctx.strokeStyle = ctx === colorContext
        ? `rgba(65,53,45,${strength})` : `rgba(255,255,255,${strength * 2.8})`;
      ctx.lineWidth = width * scale;
      ctx.beginPath();
      ctx.arc(size/2 + x*scale, size/2 + y*scale, radius*scale, angle, angle+span);
      ctx.stroke();
    }
  }

  for (let i = 0; i < 320; i++) {
    scuff(0, 0, 94 + random()*175, random()*Math.PI*2, .08 + random()*1.5, .5, random()*.08);
  }
  for (let i = 0; i < 10; i++) {
    const angle = i*Math.PI/5;
    const x = 125*Math.sin(angle), y = -125*Math.cos(angle);
    for (let j = 0; j < 18; j++) {
      scuff(x, y, 16 + random()*7, random()*Math.PI*2, .25 + random()*1.3, .6 + random()*1.4, .08 + random()*.25);
    }
  }
  for (let i = 0; i < 14; i++) {
    const angle = random()*Math.PI*2;
    const radius = 261 + random()*8;
    for (let j = 0; j < 6; j++) {
      scuff(0, 0, radius + random()*3, angle + random()*.04, .01 + random()*.09, .7, .12 + random()*.32);
    }
  }

  const colorMap = new CanvasTexture(colorCanvas);
  colorMap.colorSpace = SRGBColorSpace;
  colorMap.wrapS = colorMap.wrapT = RepeatWrapping;
  const surfaceMap = new CanvasTexture(surfaceCanvas);
  surfaceMap.colorSpace = NoColorSpace;
  surfaceMap.wrapS = surfaceMap.wrapT = RepeatWrapping;
  return { colorMap, surfaceMap };
}

/** Map metallic wheel surfaces once and add the shared finish maps. */
export function applyWheelFinish(meshes: Iterable<Mesh>, colorMap: Texture, surfaceMap: Texture) {
  const mapped = new Set<MeshStandardMaterial>();
  const uvGeometries = new Set<Mesh["geometry"]>();
  for (const mesh of meshes) {
    const material = mesh.material;
    if (!(material instanceof MeshStandardMaterial) || !["Spun steel", "Polished edges", "Recess"].includes(material.name)) continue;

    if (!uvGeometries.has(mesh.geometry)) {
      uvGeometries.add(mesh.geometry);
      const position = mesh.geometry.getAttribute("position");
      if (!mesh.geometry.getAttribute("uv") && position) {
        const uv = new Float32Array(position.count * 2);
        for (let i = 0; i < position.count; i++) {
          // A planar wheel-face projection avoids a hard texture seam at the rim.
          uv[i * 2] = .5 + position.getX(i) / .56;
          uv[i * 2 + 1] = .5 + position.getY(i) / .56;
        }
        mesh.geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
      }
    }

    if (mapped.has(material)) continue;
    mapped.add(material);
    material.map = colorMap;
    material.roughnessMap = surfaceMap;
    material.bumpMap = surfaceMap;
    material.roughness = material.name === "Spun steel" ? .4 : material.name === "Polished edges" ? .24 : .62;
    material.bumpScale = material.name === "Polished edges" ? .055 : .09;
    material.color.multiplyScalar(material.name === "Polished edges" ? .76 : .74);
    material.needsUpdate = true;
  }
}

/** Capture the studio cards once. Rough rubber sees broad light, chrome sees the strips. */
export function studioReflections(renderer: WebGLRenderer, compact: boolean) {
  const room = new Scene();
  const panel = new PlaneGeometry();
  const cards: MeshBasicMaterial[] = [];
  const pmrem = new PMREMGenerator(renderer);
  room.background = new Color(.012, .016, .024);
  function softbox(x: number, y: number, z: number, width: number, height: number, power: number, tint: number) {
    const material = new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(power) });
    cards.push(material);
    const mesh = new Mesh(panel, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, 1);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  }
  try {
    softbox(-1.8, 2.2, .95, 3.15, 1.55, 7, 0xfff7eb);
    softbox(1.3, .95, -.65, .38, 2.4, 9, 0xd4e8ff);
    softbox(1.34, 1.05, 1.6, .72, 2.24, 10, 0xfffaf5);
    softbox(1.85, -.48, 1.24, .16, 2.1, 4, 0xe6f4ff);
    softbox(-1.15, .55, -1.15, .48, 2.6, 14, 0xd2e5ff);
    softbox(-1.6, -.35, .58, 1.8, .22, 4.5, 0xfffafa);
    softbox(.15, 2.4, .5, 1.85, .36, 7, 0xffffff);
    softbox(0, -2, 0, 4, 4, .16, 0xe3e6ee);
    // The widened panels and roughness mip levels already soften reflections.
    // Skip the separate two-pass Gaussian blur at startup.
    return pmrem.fromScene(room, 0, .05, 8, { size: compact ? 64 : 128 });
  } finally {
    panel.dispose();
    for (const material of cards) material.dispose();
    pmrem.dispose();
  }
}
