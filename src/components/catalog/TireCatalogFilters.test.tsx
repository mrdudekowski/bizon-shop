// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children),
}));

import { TireCatalogFilters } from "./TireCatalogFilters";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("TireCatalogFilters", () => {
  let host: HTMLDivElement;
  let root: Root;

  afterEach(async () => {
    await act(async () => root?.unmount());
    host?.remove();
  });

  it("reports a size change immediately without a submit action", async () => {
    const onChange = vi.fn();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);

    await act(async () => {
      root.render(createElement(TireCatalogFilters, {
        filters: {},
        sizes: ["315/80R22.5"],
        models: [],
        onChange,
        onReset: vi.fn(),
      }));
    });

    const group = host.querySelector<HTMLElement>('[role="group"][aria-label="Фильтры каталога"]');
    const input = group?.querySelector('[name="size"]');
    if (!(input instanceof HTMLInputElement)) throw new Error("size input missing");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "315/80R22.5");
    await act(async () => input.dispatchEvent(new Event("input", { bubbles: true })));

    expect(onChange).toHaveBeenCalledWith({ size: "315/80R22.5" });
    expect(group?.querySelector('button[type="submit"]')).toBeNull();
  });

  it("keeps every application unchecked by default and reports multiple selections", async () => {
    const onChange = vi.fn();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const props = {
      filters: {},
      sizes: [],
      models: [],
      onChange,
      onReset: vi.fn(),
    };

    await act(async () => root.render(createElement(TireCatalogFilters, props)));
    const group = host.querySelector<HTMLElement>('[role="group"][aria-label="Фильтры каталога"]');
    const regional = group?.querySelector<HTMLInputElement>('[name="application"][value="regional"]');
    const longHaul = group?.querySelector<HTMLInputElement>('[name="application"][value="long_haul"]');
    expect(regional?.checked).toBe(false);
    expect(longHaul?.checked).toBe(false);

    if (!regional || !longHaul) throw new Error("application checkboxes missing");
    await act(async () => {
      regional.click();
    });
    expect(onChange).toHaveBeenLastCalledWith({ application: ["regional"] });

    await act(async () => root.render(createElement(TireCatalogFilters, { ...props, filters: { application: ["regional"] } })));
    const updatedLongHaul = host.querySelector<HTMLInputElement>('[role="group"][aria-label="Фильтры каталога"] [name="application"][value="long_haul"]');
    if (!updatedLongHaul) throw new Error("Long Haul checkbox missing after rerender");
    await act(async () => {
      updatedLongHaul.click();
    });
    expect(onChange).toHaveBeenLastCalledWith({ application: ["long_haul", "regional"] });
  });

  it("keeps the mobile filter sheet open after selecting an application", async () => {
    const onChange = vi.fn();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);

    await act(async () => root.render(createElement(TireCatalogFilters, {
      filters: {}, sizes: [], models: [], onChange, onReset: vi.fn(),
    })));
    const trigger = [...host.querySelectorAll("button")].find((button) => button.textContent?.startsWith("Фильтры"));
    if (!trigger) throw new Error("mobile filter trigger missing");
    await act(async () => trigger.click());

    const dialog = host.querySelector('[role="dialog"]');
    const regional = dialog?.querySelector<HTMLInputElement>('[name="application"][value="regional"]');
    if (!dialog || !regional) throw new Error("mobile filter sheet or application checkbox missing");
    await act(async () => regional.click());

    expect(onChange).toHaveBeenCalledWith({ application: ["regional"] });
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
