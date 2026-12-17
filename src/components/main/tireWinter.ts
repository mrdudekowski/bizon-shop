import {
  BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, PlaneGeometry,
  Points, ShaderMaterial, SRGBColorSpace, Texture, NoColorSpace, RepeatWrapping, Vector2,
} from "three";

/** Blender XY maps to world X,-Z. The contact patch is 96 mm left of the bed centre. */
export function winterScene(texture: Texture, normal: Texture, roughness: Texture, compact: boolean) {
  texture.colorSpace = SRGBColorSpace;
  normal.colorSpace = NoColorSpace;
  roughness.colorSpace = NoColorSpace;
  for (const map of [normal, roughness]) {
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(2, 1.5);
  }
  const bed = new Mesh(new PlaneGeometry(1.728, 1.44), new MeshStandardMaterial({
    map: texture, normalMap: normal, roughnessMap: roughness,
    normalScale: new Vector2(.14, .14),
    color: 0xc3ccda,
    roughness: .92, metalness: 0, transparent: true, depthWrite: false,
  }));
  bed.rotation.x = -Math.PI / 2;
  bed.position.set(.096, -.551, 0);
  bed.name = "Powder and tyre print";

  // An annulus keeps flakes outside the casing, including when the camera orbits.
  const positions = [];
  const count = compact ? 190 : 350;
  for (let i = 0; i < count; i++) {
    const angle = i * 2.39996323;
    const r = .61 + .71 * Math.random();
    positions.push(r * Math.cos(angle), Math.random(), r * Math.sin(angle));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const uniforms = { seconds: { value: 0 }, pixels: { value: 1 }, visibility: { value: 1 }, focus: { value: 3.2 } };
  const flakes = new Points(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: `
      uniform float seconds, pixels, visibility, focus;
      varying float strength, blur;
      void main() {
        float seed = fract(position.x * 139.7 + position.z * 36.2);
        float phase = fract(position.y - seconds * (.044 + .052 * seed));
        float wobble = seconds * (.57 + seed * .51) + position.z * 11.;
        vec3 p = vec3(position.x + .028 * sin(wobble), phase * 1.86 - .55,
                      position.z + .017 * cos(wobble * 1.23));
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        float offset = focus + view.z;
        blur = smoothstep(.25, 1.19, max(offset, -.46 * offset));
        float size = .0018 + .005 * seed * seed + blur * .026;
        gl_PointSize = clamp(pixels * size / max(.3, -view.z), 1.3, 26.);
        strength = visibility * (.32 + .42 * seed) * (1. - .86 * blur)
                   * smoothstep(0., .045, phase) * (1. - smoothstep(.92, 1., phase));
      }`,
    fragmentShader: `
      varying float strength, blur;
      void main() {
        vec2 p = gl_PointCoord * 2. - 1.;
        float d = dot(p,p);
        float a = 1. - smoothstep(.22 * (1. - blur), 1., d);
        a *= 1. - blur * (1. - a);
        gl_FragColor = vec4(.89, .95, 1., strength * a);
      }`,
  }));
  flakes.frustumCulled = false;
  flakes.renderOrder = 1;
  return {
    bed, flakes,
    update(dt: number, zoom: number, pixels: number, focus = 3.2) {
      uniforms.focus.value = focus;
      bed.visible = zoom < .98;
      flakes.visible = zoom < .92;
      uniforms.visibility.value = Math.max(0, 1 - zoom / .92);
      uniforms.seconds.value += dt;
      uniforms.pixels.value = pixels;
    },
    dispose() {
      texture.dispose();
      normal.dispose();
      roughness.dispose();
      bed.geometry.dispose();
      bed.material.dispose();
      flakes.geometry.dispose();
      flakes.material.dispose();
    },
  };
}

export function setWinterAnisotropy(material: MeshStandardMaterial, value: number) {
  for (const map of [material.map, material.normalMap, material.roughnessMap]) {
    if (map) map.anisotropy = value;
  }
}
