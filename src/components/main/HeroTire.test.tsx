// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { HeroTire } from "./HeroTire";
import { createTireViewer } from "./tireViewer";

vi.mock("./tireViewer", () => ({ createTireViewer: vi.fn() }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("loads only in view, suspends offscreen and releases the viewer on unmount", async () => {
  let intersect: (visible: boolean) => void;
  const observers: ((entries: { isIntersecting: boolean }[]) => void)[] = [];
  const disconnect = vi.fn();
  vi.stubGlobal("IntersectionObserver", class {
    target?: Element;
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      observers.push(callback);
      intersect = (isIntersecting) => observers.forEach((observer) => observer([{ isIntersecting }]));
    }
    observe(target: Element) { this.target = target; }
    unobserve() {}
    disconnect() { if (this.target instanceof HTMLDivElement) disconnect(); }
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as WebGL2RenderingContext);
  const viewer = { setActive: vi.fn(), setMacro: vi.fn(), zoomOverall: vi.fn(), dispose: vi.fn() };
  vi.mocked(createTireViewer).mockResolvedValue(viewer);
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(createElement(HeroTire)));
  expect(createTireViewer).not.toHaveBeenCalled();
  await act(async () => {
    intersect(true);
    await vi.dynamicImportSettled();
  });
  expect(viewer.setActive).toHaveBeenLastCalledWith(true);
  intersect(false);
  expect(viewer.setActive).toHaveBeenLastCalledWith(false);
  await act(async () => root.unmount());
  expect(disconnect).toHaveBeenCalledOnce();
  expect(viewer.dispose).toHaveBeenCalledOnce();
  expect(vi.mocked(createTireViewer).mock.calls[0][2].aborted).toBe(true);
});

it("links the full tire model label beneath the scene to its model page", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(createElement(HeroTire)));
  expect(host.textContent).toContain("BIZON DSR158");
  const modelLink = host.querySelector<HTMLAnchorElement>("a[data-model-caption]");
  expect(modelLink?.getAttribute("href")).toBe("/models/view?type=tbr&model=dsr158");
  expect(modelLink?.textContent?.replace(/\s+/g, " ").trim()).toBe("BIZON DSR158");
  await act(async () => root.unmount());
});

it("keeps the spin ring focusable in the general view and disables it in tread view", async () => {
  let intersect: (visible: boolean) => void;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      intersect = (isIntersecting) => callback([{ isIntersecting }]);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as WebGL2RenderingContext);
  const viewer = { setActive: vi.fn(), setMacro: vi.fn(), zoomOverall: vi.fn(), dispose: vi.fn() };
  vi.mocked(createTireViewer).mockResolvedValue(viewer);
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(createElement(HeroTire)));
  await act(async () => {
    intersect(true);
    await vi.dynamicImportSettled();
  });

  const ring = host.querySelector<SVGSVGElement>("svg[data-spin-ring]");
  expect(host.firstElementChild?.getAttribute("data-macro")).toBe("false");
  expect(host.querySelector('button[aria-label="Общий вид"]')?.getAttribute("aria-pressed")).toBe("true");
  expect(host.querySelector('button[aria-label="Протектор"]')?.getAttribute("aria-pressed")).toBe("false");
  expect(viewer.setMacro).not.toHaveBeenCalled();
  expect(ring?.getAttribute("aria-hidden")).toBe("false");
  expect(ring?.getAttribute("tabindex")).toBe("0");
  expect(vi.mocked(createTireViewer).mock.calls.at(-1)?.[1]).toBe(ring);
  const controls = [...host.querySelectorAll<HTMLButtonElement>("button")];
  expect(controls.map(button => button.getAttribute("aria-label"))).toEqual([
    "Общий вид", "Протектор", "Приблизить", "Отдалить",
  ]);
  expect(controls.every(button => !button.title && button.textContent === "")).toBe(true);

  const tread = [...host.querySelectorAll("button")].find(button => button.getAttribute("aria-label") === "Протектор");
  await act(async () => tread?.click());
  expect(viewer.setMacro).toHaveBeenLastCalledWith(true);
  expect(host.firstElementChild?.getAttribute("data-macro")).toBe("true");
  expect(ring?.getAttribute("aria-hidden")).toBe("true");
  expect(ring?.getAttribute("tabindex")).toBe("-1");
  expect(host.querySelectorAll("button")).toHaveLength(2);
  expect(host.textContent).not.toContain("Прокрутите");

  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Общий вид"]')?.click());
  expect(viewer.setMacro).toHaveBeenLastCalledWith(false);
  expect(host.firstElementChild?.getAttribute("data-macro")).toBe("false");
  expect(host.querySelectorAll("button")).toHaveLength(4);

  await act(async () => root.unmount());
});
