import { expect, test } from "@playwright/test";
import { responseForBuildApiPath } from "../scripts/ciBuildApiFixture.js";

const poster = "Грузовая шина 12.00R20 с блочным протектором на стальном диске";
const model = "/models/truck-1200r20.glb";
const rubber = "/models/truck-rubber.png";
const powder = "/models/truck-snow.webp";
const powderNormal = "/models/truck-snow-normal.webp";
const powderRoughness = "/models/truck-snow-rough.webp";

test.beforeEach(async ({ page, baseURL }) => {
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/v1/") && url.hostname === "127.0.0.1") {
      const fixture = url.pathname.startsWith("/v1/cart")
        ? { status: 200, body: { items: [], hasSession: false, bizonItems: [], shopItems: [], unmappedItems: [] } }
        : responseForBuildApiPath(url.pathname);
      return route.fulfill({
        status: fixture.status, json: fixture.body, headers: {
          "Access-Control-Allow-Origin": new URL(baseURL!).origin,
          "Access-Control-Allow-Credentials": "true",
          "Access-Control-Allow-Headers": "content-type",
        },
      });
    }
    return url.origin === new URL(baseURL!).origin ? route.continue() : route.abort();
  });
});

test("3D spin ring fades in on hover and disappears when the pointer leaves", async ({ page }) => {
  await page.goto("/");
  const surface = page.getByRole("group", { name: /Шина 12.00R20/ });
  const ring = page.locator("svg[data-spin-ring]");
  const hitStroke = ring.locator("[data-spin-ring-hit]");
  await expect(surface).toBeVisible({ timeout: 20000 });
  await page.getByRole("button", { name: "Общий вид", exact: true }).click();
  await expect(ring).toHaveAttribute("data-visual-opacity", "0.00");

  const point = await hitStroke.evaluate(element => {
    const ellipse = element as SVGElement;
    const svg = ellipse.ownerSVGElement!;
    const bounds = svg.getBoundingClientRect();
    const view = svg.viewBox.baseVal;
    const cx = Number(ellipse.getAttribute("cx"));
    const cy = Number(ellipse.getAttribute("cy"));
    const rx = Number(ellipse.getAttribute("rx"));
    const ry = Number(ellipse.getAttribute("ry"));
    const angle = 2.45;
    return {
      x: bounds.left + (cx + rx * Math.cos(angle)) / view.width * bounds.width,
      y: bounds.top + (cy + ry * Math.sin(angle)) / view.height * bounds.height,
    };
  });
  await page.mouse.move(point.x, point.y);
  await expect(ring).toHaveAttribute("data-hover", "true");
  await expect.poll(async () => Number(await ring.getAttribute("data-visual-opacity"))).toBeGreaterThan(.35);

  await page.mouse.move(8, 8);
  await expect(ring).toHaveAttribute("data-hover", "false");
  await expect(ring).toHaveAttribute("data-visual-opacity", "0.00");
});

test("spin ring turns the tire independently from camera zoom and hides in tread mode", async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener("pointerdown", event => {
      if (!(event.target instanceof Element)) return;
      const ring = event.target.closest<SVGSVGElement>("svg[data-spin-ring]");
      if (ring) ring.dataset.lastPointerId = String(event.pointerId);
    }, true);
    document.addEventListener("pointerdown", event => {
      if (event.target instanceof HTMLCanvasElement) {
        const canvas = event.target;
        canvas.dataset.testPointerDowns = String(Number(canvas.dataset.testPointerDowns ?? 0) + 1);
      }
    }, true);
  });
  await page.goto("/");
  const surface = page.getByRole("group", { name: /Шина 12.00R20/ });
  const ring = page.locator("svg[data-spin-ring]");
  const hitStroke = ring.locator("[data-spin-ring-hit]");
  await expect(surface).toBeVisible({ timeout: 20000 });
  await page.getByRole("button", { name: "Общий вид", exact: true }).click();
  await expect(ring).toBeVisible();
  await expect(ring).toHaveAttribute("aria-hidden", "false");

  const radiusBeforeZoom = Number(await hitStroke.getAttribute("rx"));
  await page.getByRole("button", { name: "Приблизить" }).click();
  await expect.poll(async () => Number(await hitStroke.getAttribute("rx"))).toBeGreaterThan(radiusBeforeZoom + 2);
  const radiusAfterFirstZoom = Number(await hitStroke.getAttribute("rx"));
  await page.getByRole("button", { name: "Приблизить" }).click();
  await expect.poll(async () => Number(await hitStroke.getAttribute("rx"))).toBeGreaterThan(radiusAfterFirstZoom + 2);
  await page.waitForTimeout(500);

  const orbitBefore = Number(await hitStroke.getAttribute("rx"));
  const surfaceBox = await surface.boundingBox();
  expect(surfaceBox).not.toBeNull();
  await page.mouse.move(surfaceBox!.x + surfaceBox!.width / 2, surfaceBox!.y + surfaceBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(surfaceBox!.x + surfaceBox!.width - 5, surfaceBox!.y + surfaceBox!.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => Number(await hitStroke.getAttribute("rx"))).not.toBe(orbitBefore);
  await expect(ring).toHaveAttribute("aria-hidden", "false");
  const orbitHalfway = Number(await hitStroke.getAttribute("rx"));
  await page.mouse.move(surfaceBox!.x + surfaceBox!.width / 2, surfaceBox!.y + surfaceBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(surfaceBox!.x + surfaceBox!.width - 5, surfaceBox!.y + surfaceBox!.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => Number(await hitStroke.getAttribute("rx"))).not.toBe(orbitHalfway);

  await ring.focus();
  await page.waitForTimeout(300);
  const start = await hitStroke.evaluate(element => {
    const ellipse = element as SVGElement;
    const svg = ellipse.ownerSVGElement!;
    const bounds = svg.getBoundingClientRect();
    const view = svg.viewBox.baseVal;
    const cx = Number(ellipse.getAttribute("cx"));
    const cy = Number(ellipse.getAttribute("cy"));
    const rx = Number(ellipse.getAttribute("rx"));
    const ry = Number(ellipse.getAttribute("ry"));
    const angle = 2.45;
    return {
      x: bounds.left + (cx + rx * Math.cos(angle)) / view.width * bounds.width,
      y: bounds.top + (cy + ry * Math.sin(angle)) / view.height * bounds.height,
      endX: bounds.left + (cx + rx * Math.cos(angle + .42)) / view.width * bounds.width,
      endY: bounds.top + (cy + ry * Math.sin(angle + .42)) / view.height * bounds.height,
    };
  });
  const ringHitDiagnostic = await page.evaluate(({ x, y }) => {
    const target = document.elementFromPoint(x, y);
    const hit = document.querySelector<SVGElement>("[data-spin-ring-hit]")!;
    return {
      target: target?.tagName,
      targetClass: target?.getAttribute("class"),
      hitStyle: getComputedStyle(hit).pointerEvents,
      hitStroke: getComputedStyle(hit).stroke,
      hitBounds: hit.getBoundingClientRect().toJSON(),
    };
  }, start);
  expect(ringHitDiagnostic, JSON.stringify(ringHitDiagnostic)).toMatchObject({ target: "ellipse" });
  await page.mouse.move(start.x, start.y);
  await page.waitForTimeout(300);
  const beforeSpin = await surface.screenshot();
  const pointerDownsBeforeSpin = Number(await surface.getAttribute("data-test-pointer-downs") ?? 0);
  await page.mouse.down();
  await page.mouse.move(start.endX, start.endY, { steps: 8 });
  await expect(ring).toHaveAttribute("data-dragging", "true");
  const pointerId = await ring.getAttribute("data-last-pointer-id");
  await ring.evaluate((svg, id) => svg.dispatchEvent(new PointerEvent("pointercancel", {
    pointerId: Number(id), bubbles: true,
  })), pointerId);
  await expect(ring).toHaveAttribute("data-dragging", "false");
  await page.mouse.up();
  await page.waitForTimeout(700);
  expect((await surface.screenshot()).equals(beforeSpin)).toBe(false);
  expect(Number(await surface.getAttribute("data-test-pointer-downs") ?? 0)).toBe(pointerDownsBeforeSpin);

  const widthBeforeResize = Number(await ring.evaluate(svg => (svg as SVGSVGElement).viewBox.baseVal.width));
  const viewport = await page.evaluate(() => ({ width: innerWidth + 40, height: innerHeight }));
  await page.setViewportSize(viewport);
  await expect.poll(async () => ring.evaluate(svg => (svg as SVGSVGElement).viewBox.baseVal.width)).toBeGreaterThan(widthBeforeResize);
  await expect(hitStroke).toHaveAttribute("rx", /\d/);
  await page.getByRole("button", { name: "Протектор", exact: true }).click();
  await expect(ring).toHaveAttribute("aria-hidden", "true");
  await expect(ring).toHaveAttribute("tabindex", "-1");
  expect(await page.locator("html").evaluate(node => node.scrollWidth === node.clientWidth)).toBe(true);
});

test("hero loads a real wheel, switches views by keyboard and releases WebGL on reduced motion", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const deleted = gl.deleteBuffer;
    gl.deleteBuffer = function(buffer) {
      if (this.canvas instanceof HTMLCanvasElement) {
        this.canvas.dataset.freed = String(Number(this.canvas.dataset.freed ?? 0) + 1);
      }
      deleted.call(this, buffer);
    };
  });
  const response = page.waitForResponse(r => r.url().endsWith(model));
  const compound = page.waitForResponse(r => r.url().endsWith(rubber));
  const ground = page.waitForResponse(r => r.url().endsWith(powder));
  const normal = page.waitForResponse(r => r.url().endsWith(powderNormal));
  const roughness = page.waitForResponse(r => r.url().endsWith(powderRoughness));
  await page.goto("/");
  expect((await response).ok()).toBe(true);
  expect((await compound).ok()).toBe(true);
  expect((await ground).ok()).toBe(true);
  expect((await normal).ok()).toBe(true);
  expect((await roughness).ok()).toBe(true);
  const surface = page.getByRole("group", { name: /Шина 12.00R20/ });
  await expect(surface).toBeVisible({ timeout: 20000 });
  const modelName = page.locator("[data-model-caption]");
  await expect(modelName).toBeVisible();
  const canvasBox = await surface.boundingBox();
  const modelBox = await modelName.boundingBox();
  expect(canvasBox).not.toBeNull();
  expect(modelBox).not.toBeNull();
  expect(modelBox!.y).toBeGreaterThanOrEqual(canvasBox!.y + canvasBox!.height);
  expect(await modelName.locator("[data-brand]").evaluate(node => getComputedStyle(node).fontFamily)).toContain("Bounded");
  expect(await modelName.locator("[data-model]").evaluate(node => getComputedStyle(node).color)).toBe("rgb(228, 84, 51)");
  const controls = page.getByRole("group", { name: "Ракурс и масштаб шины" });
  await expect(controls.getByRole("button", { name: "Общий вид", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(controls.getByRole("button", { name: "Протектор", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(controls.locator("button")).toHaveCount(4);
  await expect(controls).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(controls.locator("button").first()).toHaveAttribute("aria-label", "Общий вид");
  await expect(controls.locator("button").nth(1)).toHaveAttribute("aria-label", "Протектор");
  await expect(controls.locator("button").nth(2)).toHaveAttribute("aria-label", "Приблизить");
  await expect(controls.locator("button").nth(3)).toHaveAttribute("aria-label", "Отдалить");
  expect(await controls.locator("button").evaluateAll(buttons => buttons.every(button => !button.hasAttribute("title")))).toBe(true);
  if (await page.evaluate(() => matchMedia("(hover: hover)").matches)) {
    const zoomIn = controls.getByRole("button", { name: "Приблизить" });
    await zoomIn.hover();
    await expect(zoomIn).toHaveCSS("color", "rgb(228, 84, 51)");
  }
  const layout = await surface.evaluate(canvas => {
    const title = document.querySelector("h1")!.parentElement!.getBoundingClientRect();
    const box = canvas.getBoundingClientRect();
    return {
      overlap: box.left < title.right && box.top < title.bottom,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  expect(layout).toEqual({ overlap: false, overflow: false });
  await surface.focus();
  await page.keyboard.press("ArrowRight");
  const macro = page.getByRole("button", { name: "Протектор", exact: true });
  const overall = page.getByRole("button", { name: "Общий вид", exact: true });
  await macro.focus();
  await page.keyboard.press("Enter");
  await expect(macro).toHaveAttribute("aria-pressed", "true");
  await overall.click();
  await expect(overall).toHaveAttribute("aria-pressed", "true");
  const before = Number(await surface.getAttribute("data-freed"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.getByAltText(poster)).toHaveCSS("opacity", "1");
  await expect.poll(async () => Number(await page.locator("canvas[aria-label]").getAttribute("data-freed"))).toBeGreaterThan(before);
  await expect(macro).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("snow falls while orbit is idle and stops in tread mode", async ({ page }) => {
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const draw = gl.drawArrays;
    gl.drawArrays = function(mode, first, count) {
      if (mode === this.POINTS && this.canvas instanceof HTMLCanvasElement) {
        this.canvas.dataset.snowFrames = String(Number(this.canvas.dataset.snowFrames ?? 0) + 1);
      }
      draw.call(this, mode, first, count);
    };
  });
  await page.goto("/");
  const surface = page.getByRole("group", { name: /Шина 12.00R20/ });
  await surface.focus();
  const frames = async () => Number(await surface.getAttribute("data-snow-frames"));
  const waitFrames = () => page.evaluate(async () => {
    for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
  });
  await page.getByRole("button", { name: "Общий вид", exact: true }).click();
  await expect.poll(frames).toBeGreaterThan(2);
  await page.getByRole("button", { name: "Протектор", exact: true }).click();
  await expect.poll(async () => {
    const current = await frames();
    await waitFrames();
    return await frames() - current;
  }).toBe(0);
});

test("a vertical tread drag rolls the tire without moving the scene", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  const surface = page.getByRole("group", { name: /Шина 12.00R20/ });
  await expect(surface).toBeVisible({ timeout: 20000 });
  await page.getByRole("button", { name: "Протектор", exact: true }).click();
  await page.waitForTimeout(450);
  const before = await surface.screenshot();
  const box = await surface.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2 + 120, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(900);
  const after = await surface.screenshot();
  expect(after.equals(before)).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)).toBe(true);
  expect(errors).toEqual([]);
});

for (const map of [rubber, powder, powderNormal, powderRoughness]) {
  for (const timing of ["before", "after"] as const) {
    test(`a broken ${map} ${timing} GLB completion keeps the studio poster usable`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript(() => {
        const decode = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = async function() {
          try {
            await decode.call(this);
          } catch (error) {
            if (this.src.startsWith("blob:")) document.documentElement.dataset.brokenMap = "true";
            throw error;
          }
        };
      });
      // All five fetches share a signal. An early decode error cancels the GLB.
      const early = timing === "before";
      if (early) await page.route("**" + model, () => { /* Keep pending until the viewer aborts. */ });
      const downloaded = early ? null : page.waitForResponse(r => r.url().endsWith(model));
      const cancelled = early ? page.waitForEvent("requestfailed", r => r.url().endsWith(model)) : null;
      await page.route("**" + map, async route => {
        if (downloaded) await (await downloaded).finished();
        await route.fulfill({ contentType: "application/octet-stream", body: "bad image" });
      });
      const texture = page.waitForResponse(r => r.url().endsWith(map));
      await page.goto("/");
      await (await texture).finished();
      if (cancelled) expect((await cancelled).failure()?.errorText).toContain("ABORTED");
      if (downloaded) expect((await downloaded).ok()).toBe(true);
      await expect(page.locator("html")).toHaveAttribute("data-broken-map", "true");
      await expect(page.getByAltText(poster)).toHaveCSS("opacity", "1");
      await expect(page.getByRole("group", { name: "Ракурс шины" })).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }
}

for (const reason of ["reduced motion", "no WebGL", "invalid GLB"]) {
  test(`hero preserves the poster and copy with ${reason}`, async ({ page }) => {
    let requests = 0;
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    if (reason === "reduced motion") await page.emulateMedia({ reducedMotion: "reduce" });
    if (reason === "no WebGL") await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
        value(type: string, ...args: unknown[]) {
          if (type !== "webgl2") return Reflect.apply(get, this, [type, ...args]);
          this.dataset.webglUnavailable = "true";
          return null;
        },
      });
    });
    await page.route("**" + model, route => {
      requests++;
      return route.fulfill({ contentType: "model/gltf-binary", body: "corrupt" });
    });
    // The poster is already in server HTML. Wait for the actual client-side
    // trigger, independent of other homepage traffic or speculative preloads.
    const hydrated = page.waitForResponse(r => r.url().endsWith("/v1/content/revision"));
    const glb = reason === "invalid GLB" ? page.waitForResponse(r => r.url().endsWith(model)) : null;
    await page.goto("/");
    await hydrated;
    if (glb) await (await glb).finished();
    if (reason === "no WebGL") await expect(page.locator("canvas[data-webgl-unavailable]")).toHaveCount(1);
    expect(requests).toBe(reason === "invalid GLB" ? 1 : 0);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const image = page.getByAltText(poster);
    await expect(image).toHaveCSS("opacity", "1");
    await image.evaluate(node => (node as HTMLImageElement).decode());
    await expect(page.getByRole("group", { name: "Ракурс шины" })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}


test("tread slowly rolls until hovered, resumes on leave, and wheel zoom is restricted to the tire", async ({ page }) => {
  await page.goto("/");
  const surface = page.getByRole("group", { name: /Шина 12.00R20/ });
  await expect(surface).toBeVisible({ timeout: 20000 });
  await page.getByRole("button", { name: "Протектор", exact: true }).click();
  await expect(page.getByRole("button", { name: "Протектор", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("svg[data-spin-ring]")).toHaveAttribute("aria-hidden", "true");
  await page.waitForTimeout(1600);
  await page.mouse.move(0, 0);
  const idle = await surface.screenshot();
  await page.waitForTimeout(500);
  expect((await surface.screenshot()).equals(idle)).toBe(false);
  const hoverBox = await surface.boundingBox();
  await page.mouse.move(hoverBox!.x + hoverBox!.width / 2, hoverBox!.y + hoverBox!.height / 2);
  await page.waitForTimeout(100);
  const paused = await surface.screenshot();
  await page.waitForTimeout(500);
  expect((await surface.screenshot()).equals(paused)).toBe(true);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  expect((await surface.screenshot()).equals(paused)).toBe(false);
  await surface.evaluate(canvas => {
    const gl = WebGL2RenderingContext.prototype;
    const render = gl.drawElementsInstanced;
    gl.drawElementsInstanced = function(...args) {
      if (this.canvas === canvas) canvas.setAttribute("data-test-draws", String(Number(canvas.getAttribute("data-test-draws") ?? 0) + 1));
      return render.apply(this, args);
    };
  });
  const box = await surface.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.waitForTimeout(300);
  const before = await surface.getAttribute("data-test-draws");
  const scrollBefore = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, -160);
  await expect.poll(async () => Number(await surface.getAttribute("data-test-draws"))).toBeGreaterThan(Number(before));
  expect(await page.evaluate(() => scrollY)).toBe(scrollBefore);
  await page.mouse.move(0, 0);
  await page.mouse.wheel(0, 160);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scrollBefore + 40);
});
