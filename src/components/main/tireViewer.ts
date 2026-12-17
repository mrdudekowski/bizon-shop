import {
  ACESFilmicToneMapping, Box3, DirectionalLight, MathUtils, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, TorusGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import {
  applyTreadRotation, applyWheelFinish, createWheelFinishTextures, instanceRepeats, studioTexture, studioReflections,
} from "./tireStudio";
import { projectedTireEllipse, ringAngleDelta } from "./tireSpinRing";
import { setWinterAnisotropy, winterScene } from "./tireWinter";
import { stepTreadMotion } from "./tireMotion";
import { clampTireZoom, safeTireRadius } from "./tireZoom";
import { clampOrbitElevation, DEFAULT_ORBIT_ELEVATION, tireOrbitPosition } from "./tireOrbit";

export type TireViewer = {
  setActive(value: boolean): void;
  setMacro(value: boolean): void;
  zoomOverall(direction: number): void;
  dispose(): void;
};

export async function createTireViewer(
  canvas: HTMLCanvasElement,
  ring: SVGSVGElement,
  signal: AbortSignal,
  onError: () => void,
): Promise<TireViewer> {
  async function asset(name: string) {
    const response = await fetch(`/models/${name}`, { signal });
    if (!response.ok) throw new Error(`Cannot load ${name}`);
    return response;
  }
  async function loadMap(name: string, tile = true) {
    const response = await asset(name);
    return studioTexture(await response.blob(), tile);
  }
  // Decode each image as soon as its bytes arrive, in parallel with GLTF parsing.
  const [{ scene: tire }, grain, snowColor, snowNormals, snowRough] = await Promise.all([
    asset("truck-1200r20.glb").then(r => r.arrayBuffer()).then(bytes => new GLTFLoader().parseAsync(bytes, "")),
    loadMap("truck-rubber.png"), loadMap("truck-snow.webp", false),
    loadMap("truck-snow-normal.webp"), loadMap("truck-snow-rough.webp"),
  ]);
  signal.throwIfAborted();
  const batches = instanceRepeats(tire);
  let wheelFinish: ReturnType<typeof createWheelFinishTextures> | undefined;
  let winter: ReturnType<typeof winterScene>;
  const cleanup = new AbortController();
  const options = { signal: cleanup.signal };
  const meshes = new Set<Mesh>();
  tire.traverse((child) => {
    if (child instanceof Mesh) meshes.add(child);
  });
  const scene = new Scene();
  const camera = new PerspectiveCamera(24, 1, .05, 8);
  const key = new DirectionalLight(0xfff5e9, 2.35);
  const fill = new DirectionalLight(0xecf1ff, .31);
  const rim = new DirectionalLight(0xcfe3ff, 1.85);
  key.position.set(-2.6, 3.25, 2.45);
  fill.position.set(.8, .45, 3);
  rim.position.set(1.7, 1.35, -3);
  scene.add(tire, key, rim, fill);
  let renderer: WebGLRenderer;
  let frame = 0;
  let active = false;
  let lastTime = 0;
  let hover = canvas.matches(":hover") && matchMedia("(hover: hover)").matches;
  let focused = false;
  let drag: { id: number; x: number; y: number; time: number; speed: number } | null = null;
  let ringDrag: { id: number; point: { x: number; y: number }; time: number; speed: number } | null = null;
  let azimuth = -.66;
  let elevation = DEFAULT_ORBIT_ELEVATION;
  let velocity = 0;
  let macro = false;
  let zoom = 0;
  let treadAngle = -Math.PI / 2;
  let treadRotation = 0;
  let treadTarget = 0;
  let treadSpin = 0;
  let treadSpeed = 0;
  let overallZoom = 0;
  let overallTarget = 0;
  const baseTireRotation = tire.rotation.z;
  const ringHit = ring.querySelector<SVGEllipseElement>("[data-spin-ring-hit]");
  const ringBounds = new Box3().setFromObject(tire);
  const ringCenter = tire.worldToLocal(ringBounds.getCenter(new Vector3()));
  const tireSize = ringBounds.getSize(new Vector3());
  const inputSurface = canvas.parentElement ?? canvas;
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const touchPoints = new Map<number, { x: number; y: number }>();
  let pinchDistance = 0;

  function minimumRadius() {
    return safeTireRadius(Math.max(tireSize.x, tireSize.y), tireSize.z, camera.near, camera.fov, camera.aspect);
  }

  function changeZoom(delta: number) {
    overallTarget = clampTireZoom(overallTarget + delta, macro ? 1.29 : 3.1, minimumRadius());
    schedule();
  }

  function hitsTire(x: number, y: number) {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return false;
    pointer.set((x - bounds.left) / bounds.width * 2 - 1, -(y - bounds.top) / bounds.height * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects([...meshes], false).length > 0;
  }
  // Give the hoop enough clearance to remain visible around the tire at every
  // orbit angle. Centering it through the tire depth keeps it world-space
  // concentric instead of making it disappear behind the carcass from the rear.
  const ringRadius = Math.max(tireSize.x, tireSize.y) * .56;
  const ringGeometry = new TorusGeometry(ringRadius, ringRadius * .008, 8, 128);
  const ringMaterial = new MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const ringMesh = new Mesh(ringGeometry, ringMaterial);
  ringMesh.name = "BIZON spin ring";
  ringMesh.position.copy(ringCenter);
  ringMesh.renderOrder = 2;
  tire.add(ringMesh);
  const resize = new ResizeObserver(resizeCanvas);

  function cancelRingDrag() {
    const pointerId = ringDrag?.id;
    ringDrag = null;
    ring.dataset.dragging = "false";
    if (pointerId !== undefined && ring.hasPointerCapture(pointerId)) ring.releasePointerCapture(pointerId);
  }

  function dispose() {
    active = false;
    cancelRingDrag();
    cancelAnimationFrame(frame);
    cleanup.abort();
    resize.disconnect();
    ringGeometry.dispose();
    ringMaterial.dispose();
    for (const geometry of new Set([...meshes].map((mesh) => mesh.geometry))) geometry.dispose();
    for (const material of new Set([...meshes].flatMap((mesh) => mesh.material))) material.dispose();
    for (const batch of batches) batch.dispose();
    grain?.dispose();
    wheelFinish?.colorMap.dispose();
    wheelFinish?.surfaceMap.dispose();
    winter?.dispose();
    key.shadow.dispose();
    renderer?.dispose();
  }

  function schedule() {
    if (active && !frame) frame = requestAnimationFrame(draw);
  }

  function resizeCanvas() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, width < 500 ? 1.25 : 1.75, 1400 / Math.max(width, height)));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    overallTarget = clampTireZoom(overallTarget, macro ? 1.29 : 3.1, minimumRadius());
    schedule();
  }

  function draw(time: number) {
    frame = 0;
    const dt = lastTime ? Math.min((time - lastTime) / 1000, .1) : 0;
    lastTime = time;
    const auto = !hover && !focused && !drag && !ringDrag && !macro && !touchPoints.size;
    velocity = drag || ringDrag ? 0 : MathUtils.damp(velocity, auto ? -.105 : 0, 9, dt);
    if (Math.abs(velocity) < .002) velocity = 0;
    azimuth += velocity * dt;
    zoom = MathUtils.damp(zoom, macro ? 1 : 0, 5.2, dt);
    if (Math.abs(zoom - (macro ? 1 : 0)) < .001) zoom = macro ? 1 : 0;
    overallZoom = MathUtils.damp(overallZoom, overallTarget, 8, dt);
    if (Math.abs(overallZoom - overallTarget) < .001) overallZoom = overallTarget;
    const treadIdle = macro && !hover && !focused && !drag && !ringDrag && !touchPoints.size;
    if (macro) {
      const motion = stepTreadMotion({ angle: treadRotation, target: treadTarget, speed: treadSpeed }, dt, treadIdle);
      treadRotation = motion.angle;
      treadTarget = motion.target;
      treadSpeed = motion.speed;
    } else {
      treadRotation = MathUtils.damp(treadRotation, treadTarget, 7.5, dt);
      treadSpin = MathUtils.damp(treadSpin, 0, .82, dt);
      if (Math.abs(treadSpin) < .002) treadSpin = 0;
      if (!drag && !ringDrag && treadSpin) treadRotation += treadSpin * dt;
    }
    applyTreadRotation(tire, baseTireRotation + treadRotation, renderer.shadowMap);
    const t = MathUtils.smoothstep(zoom, 0, 1);
    const angle = MathUtils.lerp(azimuth, treadAngle, t);
    // Rake light across the shoulder approached by the macro camera.
    const keyX = MathUtils.lerp(-2.6, Math.sign(Math.sin(treadAngle)) * 2.3, t);
    if (key.position.x !== keyX) {
      key.position.x = keyX;
      key.position.y = MathUtils.lerp(3.25, 4.1, t);
      renderer.shadowMap.needsUpdate = true;
    }
    const distance = Math.max(minimumRadius(), MathUtils.lerp(Math.hypot(3.1, .91), Math.hypot(1.29, .38), t) * Math.exp(-overallZoom));
    const pitch = MathUtils.lerp(elevation, Math.atan2(.38, 1.29), t);
    camera.position.set(...tireOrbitPosition(angle, pitch, distance));
    camera.lookAt(.048 * (1-t), -.047 * (1-t), 0);
    camera.zoom = MathUtils.lerp(Math.min(1, camera.aspect), Math.min(1.24, camera.aspect * 1.03), t);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const opacityTarget = ringDrag ? .68 : ring.dataset.hover === "true" || focused ? .62 : 0;
    ringMaterial.opacity = MathUtils.damp(ringMaterial.opacity, opacityTarget, 12, dt);
    if (Math.abs(ringMaterial.opacity - opacityTarget) < .005) ringMaterial.opacity = opacityTarget;
    ringMesh.visible = !macro && ringMaterial.opacity > 0;
    const opacityLabel = ringMaterial.opacity.toFixed(2);
    if (ring.dataset.visualOpacity !== opacityLabel) ring.dataset.visualOpacity = opacityLabel;
    const projection = !macro && projectedTireEllipse(ringMesh, camera, canvas.clientWidth, canvas.clientHeight, 1.02);
    if (ringHit && projection) {
      ring.setAttribute("viewBox", `0 0 ${canvas.clientWidth} ${canvas.clientHeight}`);
      ringHit.setAttribute("cx", String(projection.cx));
      ringHit.setAttribute("cy", String(projection.cy));
      ringHit.setAttribute("rx", String(projection.rx));
      ringHit.setAttribute("ry", String(projection.ry));
    }
    winter.update(dt, t, canvas.height * camera.projectionMatrix.elements[5] * .5, camera.position.length());
    try {
      renderer.render(scene, camera);
    } catch {
      onError();
      return;
    }
    if (treadIdle || (!macro && !ringDrag) || velocity || zoom !== (macro ? 1 : 0) || overallZoom !== overallTarget || treadRotation !== treadTarget || treadSpin || treadSpeed) schedule();
  }

  function rotate(delta: number) {
    if (macro) {
      treadTarget += delta;
    } else {
      azimuth -= delta;
    }
    velocity = 0;
    schedule();
  }

  function ringPointerPoint(event: PointerEvent) {
    const bounds = ring.getBoundingClientRect();
    const view = ring.viewBox.baseVal;
    if (!bounds.width || !bounds.height || !view.width || !view.height) return null;
    return {
      x: (event.clientX - bounds.left) * view.width / bounds.width,
      y: (event.clientY - bounds.top) * view.height / bounds.height,
    };
  }

  function startRingDrag(event: PointerEvent) {
    if (macro || event.target !== ringHit || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    const point = ringPointerPoint(event);
    if (!point) return;
    event.preventDefault();
    focused = false;
    ringDrag = { id: event.pointerId, point, time: performance.now(), speed: 0 };
    ring.dataset.dragging = "true";
    ring.setPointerCapture(event.pointerId);
    schedule();
  }

  function moveRingDrag(event: PointerEvent) {
    if (ringDrag?.id !== event.pointerId || !ringHit) return;
    const point = ringPointerPoint(event);
    if (!point) return;
    event.preventDefault();
    const rx = Number(ringHit.getAttribute("rx"));
    const ry = Number(ringHit.getAttribute("ry"));
    const cx = Number(ringHit.getAttribute("cx"));
    const cy = Number(ringHit.getAttribute("cy"));
    const delta = ringAngleDelta(cx, cy, rx, ry, ringDrag.point, point);
    const now = performance.now();
    const elapsed = Math.max(8, now - ringDrag.time);
    const speed = delta * 1000 / elapsed;
    ringDrag.speed = MathUtils.damp(ringDrag.speed, speed, 4.5, elapsed / 1000);
    treadTarget += MathUtils.clamp(delta, -.42, .42);
    treadSpin = MathUtils.clamp(ringDrag.speed * .42, -.85, .85);
    ringDrag.point = point;
    ringDrag.time = now;
    schedule();
  }

  function endRingDrag(event: PointerEvent) {
    if (ringDrag?.id !== event.pointerId) return;
    ringDrag = null;
    ring.dataset.dragging = "false";
    const ringHovered = event.pointerType === "mouse" && ring.matches(":hover");
    ring.dataset.hover = String(ringHovered);
    hover = ringHovered || canvas.matches(":hover");
    schedule();
  }

  function endDrag(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    hover = event.pointerType === "mouse" && canvas.matches(":hover");
    schedule();
  }

  function moveCanvasDrag(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    const delta = event.clientY - drag.y;
    if (macro) {
      treadTarget = treadRotation + MathUtils.clamp(treadTarget - treadRotation + delta * .0014, -.12, .12);
    } else {
      elevation = clampOrbitElevation(elevation + delta / canvas.clientHeight * Math.PI);
      rotate((event.clientX - drag.x) / canvas.clientWidth * Math.PI);
    }
    schedule();
    drag.x = event.clientX;
    drag.y = event.clientY;
  }

  function touchDistance() {
    const [a, b] = [...touchPoints.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  try {
    signal.throwIfAborted();
    if (!meshes.size) throw new Error("Empty tire model");
    const compact = canvas.clientWidth < 500 || navigator.hardwareConcurrency <= 4;
    winter = winterScene(snowColor, snowNormals, snowRough, compact);
    scene.add(winter.bed, winter.flakes);
    signal.throwIfAborted();
    const context = canvas.getContext("webgl2");
    if (!context || context.isContextLost()) throw new Error("WebGL unavailable");
    renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    renderer.debug.onShaderError = () => { throw new Error("Shader compilation failed"); };
    renderer.toneMapping = ACESFilmicToneMapping;
    const environment = studioReflections(renderer, compact);
    scene.environment = environment.texture;
    scene.environmentIntensity = .82;
    cleanup.signal.addEventListener("abort", () => environment.dispose());
    grain.anisotropy = Math.min(compact ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
    setWinterAnisotropy(winter.bed.material, grain.anisotropy);
    wheelFinish = createWheelFinishTextures();
    wheelFinish.colorMap.anisotropy = grain.anisotropy;
    wheelFinish.surfaceMap.anisotropy = grain.anisotropy;
    applyWheelFinish(meshes, wheelFinish.colorMap, wheelFinish.surfaceMap);
    key.castShadow = renderer.shadowMap.enabled = !compact;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -.62, right: .62, bottom: -.62, top: .62, near: 3, far: 6 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = .001;
    for (const mesh of meshes) {
      mesh.castShadow = mesh.receiveShadow = true;
      const mat = mesh.material;
      if (mat instanceof MeshStandardMaterial && ["Carcass", "Emboss"].includes(mat.name)) {
        mat.envMap = environment.texture;
        mat.envMapIntensity = mat.name === "Emboss" ? .48 : .19;
      }
      if (mat instanceof MeshStandardMaterial && ["Tread", "Sidewall", "Carcass"].includes(mat.name)) {
        mat.bumpMap = grain;
        mat.roughnessMap = grain;
        mat.bumpScale = mat.name === "Tread" ? .78 : .38;
        if (mat.name === "Sidewall") {
          mat.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader.replace("#include <roughnessmap_fragment>", `
              #include <roughnessmap_fragment>
              // Broad variations in the mould finish, anchored to wheel-face UVs.
              float bloom = texture2D(roughnessMap, vRoughnessMapUv * .21, 2.).g - .91;
              roughnessFactor = clamp(roughnessFactor + bloom - .045, .45, .68);
              diffuseColor.rgb *= 1. + 2.2 * bloom;
            `);
          };
        }
        if (mat.name === "Tread") {
          // Blender's Depth layer follows a white COLOR_0 in the original GLB.
          const depth = mesh.geometry.getAttribute("color_1");
          if (depth) mesh.geometry.setAttribute("color", depth);
          // Shift both packed channels together on each linked tread segment.
          mat.onBeforeCompile = shader => {
            shader.vertexShader = "varying float shoulder;\n" + shader.vertexShader.replace("#include <uv_vertex>", `
              #include <uv_vertex>
              shoulder = smoothstep(.074, .139, abs(position.z));
              #ifdef USE_INSTANCING
                vec2 phase = fract(float(gl_InstanceID) * vec2(.618034, .414214));
                vBumpMapUv += phase;
                vRoughnessMapUv += phase;
              #endif
            `);
            // Reuse the grain sample and baked visibility. Dust sits just
            // inside cuts, while the exposed contact faces polish with use.
            shader.fragmentShader = "varying float shoulder;\n" + shader.fragmentShader
              .replace("#include <color_fragment>", `
                float exposureMask = vColor.r;
                float contact = smoothstep(.78, 1., exposureMask);
                float dust = (1. - contact) * smoothstep(.02, .38, exposureMask);
                diffuseColor.rgb *= mix(.28, 1., exposureMask);
              `)
              .replace("#include <roughnessmap_fragment>", `
                #include <roughnessmap_fragment>
                diffuseColor.rgb += vec3(.009, .0076, .0057) * dust * texelRoughness.r;
                // Larger patches break up the contact sheen without magnifying pores.
                float finish = texture2D(roughnessMap, vRoughnessMapUv * .37, 2.).g - .91;
                float polish = contact * (1. - .68 * shoulder);
                diffuseColor.rgb *= 1. + contact * (2.6 * finish + .065 * shoulder);
                roughnessFactor = clamp(roughnessFactor + .08 * dust - .105 * polish + finish, .49, .85);
              `)
              .replace("#include <aomap_fragment>", `
                #include <aomap_fragment>
                reflectedLight.indirectSpecular *= mix(.16, 1., exposureMask);
                reflectedLight.indirectDiffuse *= mix(.36, 1., exposureMask);
              `);
          };
        }
      }
    }
    resizeCanvas();
    resize.observe(canvas);
    ring.addEventListener("pointerdown", startRingDrag, options);
    ring.addEventListener("pointermove", moveRingDrag, options);
    ring.addEventListener("pointerenter", (event) => {
      const ringHovered = event.pointerType === "mouse";
      ring.dataset.hover = String(ringHovered);
      if (ringHovered) hover = true;
      schedule();
    }, options);
    ring.addEventListener("pointerleave", (event) => {
      if (ringDrag) return;
      ring.dataset.hover = "false";
      hover = event.pointerType === "mouse" && canvas.matches(":hover");
      schedule();
    }, options);
    ring.addEventListener("focus", () => { focused = true; schedule(); }, options);
    ring.addEventListener("blur", () => { focused = canvas.matches(":focus-visible"); schedule(); }, options);
    ring.addEventListener("keydown", (event) => {
      if (macro || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
      event.preventDefault();
      treadTarget += event.key === "ArrowLeft" ? -.15 : .15;
      schedule();
    }, options);
    canvas.addEventListener("pointerenter", (event) => {
      hover = event.pointerType === "mouse";
      schedule();
    }, options);
    canvas.addEventListener("pointerleave", () => { hover = false; schedule(); }, options);
    canvas.addEventListener("focus", () => { focused = canvas.matches(":focus-visible"); schedule(); }, options);
    canvas.addEventListener("blur", () => { focused = false; schedule(); }, options);
    canvas.addEventListener("keydown", (event) => {
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        if (macro) treadTarget += event.key === "ArrowDown" ? .24 : -.24;
        else elevation = clampOrbitElevation(elevation + (event.key === "ArrowUp" ? .1 : -.1));
        schedule();
        return;
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      focused = true;
      rotate(event.key === "ArrowLeft" ? -.15 : .15);
    }, options);
    canvas.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch") return;
      if (!event.isPrimary || event.button !== 0) return;
      focused = false;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(), speed: 0 };
      canvas.setPointerCapture(event.pointerId);
      schedule();
    }, options);
    canvas.addEventListener("pointermove", moveCanvasDrag, options);
    inputSurface.addEventListener("wheel", (event) => {
      if (!hitsTire(event.clientX, event.clientY)) return;
      event.preventDefault();
      event.stopPropagation();
      hover = true;
      const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? event.deltaY * canvas.clientHeight : event.deltaY;
      changeZoom(-MathUtils.clamp(pixels, -240, 240) * .0015);
    }, { ...options, passive: false });
    inputSurface.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "touch") return;
      if (!touchPoints.size && !hitsTire(event.clientX, event.clientY)) return;
      event.preventDefault();
      event.stopPropagation();
      touchPoints.set(event.pointerId, { x: event.clientX, y: event.clientY });
      inputSurface.setPointerCapture(event.pointerId);
      focused = false;
      drag = touchPoints.size === 1
        ? { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(), speed: 0 } : null;
      pinchDistance = touchDistance();
      schedule();
    }, { ...options, capture: true });
    inputSurface.addEventListener("pointermove", (event) => {
      if (!touchPoints.has(event.pointerId)) return;
      event.preventDefault();
      event.stopPropagation();
      touchPoints.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPoints.size >= 2) {
        const distance = touchDistance();
        if (pinchDistance > 0 && distance > 0) changeZoom(Math.log(distance / pinchDistance));
        pinchDistance = distance;
      } else moveCanvasDrag(event);
    }, { ...options, capture: true });
    for (const name of ["pointercancel", "pointerup", "lostpointercapture"] as const) {
      inputSurface.addEventListener(name, (event) => {
        if (!touchPoints.delete(event.pointerId)) return;
        event.stopPropagation();
        endDrag(event);
        pinchDistance = 0;
        schedule();
      }, { ...options, capture: true });
    }
    for (const name of ["pointercancel", "pointerup", "lostpointercapture"] as const) {
      canvas.addEventListener(name, endDrag, options);
      ring.addEventListener(name, endRingDrag, options);
    }
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    setActive(value) {
      active = value;
      if (!value) {
        cancelRingDrag();
        drag = null;
        touchPoints.clear();
        pinchDistance = 0;
        cancelAnimationFrame(frame);
        frame = lastTime = 0;
      } else schedule();
    },
    setMacro(value) {
      if (value !== macro) overallTarget = 0;
      if (!frame) lastTime = 0;
      if (value && !macro) cancelRingDrag();
      if (value && !macro) treadSpin = 0;
      if (value && !macro && zoom === 0) {
        // Face the tread square-on. Keep the camera aligned to either side
        // of the tire's rotation so the contact pattern stays centred.
        const frontal = -Math.PI / 2;
        treadAngle = frontal + Math.round((azimuth - frontal) / Math.PI) * Math.PI;
      }
      macro = value;
      ringMesh.visible = !value;
      if (!value) {
        treadTarget = treadRotation;
        treadSpin = 0;
        treadSpeed = 0;
      }
      schedule();
    },
    zoomOverall(direction) {
      changeZoom(Math.sign(direction) * .14);
    },
    dispose,
  };
}
