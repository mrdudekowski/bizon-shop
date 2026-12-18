// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("lenis/react", () => ({
  ReactLenis: ({ options }: { options: Record<string, unknown> }) =>
    createElement("div", { "data-lenis-options": JSON.stringify(options) }),
}));

import { SmoothScrollRoot } from "./SmoothScrollRoot";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("SmoothScrollRoot", () => {
  let host: HTMLDivElement;
  let root: Root;
  let originalMatchMedia: typeof window.matchMedia;

  afterEach(async () => {
    await act(async () => root?.unmount());
    host?.remove();
    if (originalMatchMedia) window.matchMedia = originalMatchMedia;
  });

  it("keeps wheel input native while Lenis remains available for programmatic scrolling", async () => {
    originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn(() => ({
      matches: true,
      media: "(hover: hover) and (pointer: fine)",
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })) as unknown as typeof window.matchMedia;

    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root.render(createElement(SmoothScrollRoot)));

    const lenisRoot = host.querySelector<HTMLElement>("[data-lenis-options]");
    expect(lenisRoot).not.toBeNull();
    expect(JSON.parse(lenisRoot!.dataset.lenisOptions!).smoothWheel).toBe(false);
    expect(JSON.parse(lenisRoot!.dataset.lenisOptions!).anchors).toBe(true);
  });
});
