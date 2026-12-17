// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("next/image", () => ({
  default: ({ fill, priority, ...props }: Record<string, unknown>) => createElement("img", {
    ...props,
    "data-fill": fill ? "true" : undefined,
    "data-priority": priority ? "true" : undefined,
  }),
}));
vi.mock("@/lib/catalog/browserTireCatalog", () => ({
  fetchBrowserTireDirection: vi.fn(() => new Promise(() => {})),
}));

import { TireDirectionPage } from "./TireDirectionPage";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("TireDirectionPage responsive layout contract", () => {
  let host: HTMLDivElement;
  let root: Root;

  afterEach(async () => {
    await act(async () => root?.unmount());
    host?.remove();
    window.history.replaceState({}, "", "/");
  });

  it("places desktop filters before results and retains the mobile filter trigger", () => {
    const markup = renderToStaticMarkup(createElement(TireDirectionPage, {
      direction: {
        slug: "tbr",
        name: "TBR",
        description: "Грузовые шины",
        shortDescription: "",
        sortOrder: 0,
        showInMenu: true,
        models: [{
          id: "model-1",
          slug: "dsr158",
          name: "BIZON DSR158",
          tireTypeSlug: "tbr",
          tireTypeName: "TBR",
          applicationTypes: [],
          brand: "BIZON",
          descriptionShort: "",
          descriptionLong: "",
          gallery: [],
          advantages: [],
          documents: [],
          selectionAxles: [],
          showInMenu: true,
          menuOrder: 0,
          href: "/models/tbr/dsr158",
          sizes: ["315/80R22.5"],
        }],
      },
      filters: { size: "315/80R22.5" },
    }));
    const page = new DOMParser().parseFromString(markup, "text/html");
    const sidebar = page.querySelector("[data-filter-sidebar]");
    const results = page.querySelector("[data-filter-results]");

    expect(sidebar).not.toBeNull();
    expect(results).not.toBeNull();
    expect(sidebar && results && Boolean(sidebar.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(sidebar?.querySelector('[aria-label="Фильтры каталога"]')).not.toBeNull();
    expect(sidebar?.querySelector<HTMLInputElement>('[name="size"]')?.value).toBe("315/80R22.5");
    expect([...sidebar?.querySelectorAll("button") ?? []].some((button) => button.textContent?.startsWith("Фильтры"))).toBe(true);
    expect(results?.querySelector("[data-tire-result-count]")?.textContent).toBe("1 модель");
    expect(results?.querySelector("[data-tire-model-card]")).not.toBeNull();
  });

  it("does not preselect the category from the route", () => {
    const markup = renderToStaticMarkup(createElement(TireDirectionPage, {
      direction: {
        slug: "tbr",
        name: "TBR",
        description: "Грузовые шины",
        shortDescription: "",
        sortOrder: 0,
        showInMenu: true,
        models: [{
          id: "model-1", slug: "dsr158", name: "BIZON DSR158", tireTypeSlug: "tbr", tireTypeName: "TBR",
          applicationTypes: ["regional"], brand: "BIZON", descriptionShort: "", descriptionLong: "", gallery: [],
          advantages: [], documents: [], selectionAxles: [], showInMenu: true, menuOrder: 0, href: "/models/tbr/dsr158",
          sizes: ["315/80R22.5"],
        }],
      },
      filters: {},
      categorySlug: "regional",
    }));
    const page = new DOMParser().parseFromString(markup, "text/html");
    const regional = page.querySelector<HTMLInputElement>('[name="application"][value="regional"]');

    expect(regional).not.toBeNull();
    expect(regional?.checked).toBe(false);
  });

  it("keeps category names out of the tire catalog breadcrumbs", () => {
    const markup = renderToStaticMarkup(createElement(TireDirectionPage, {
      direction: {
        slug: "tbr",
        name: "TBR — грузовые шины",
        description: "Магистральные и региональные грузовые шины",
        shortDescription: "",
        sortOrder: 0,
        showInMenu: true,
        models: [],
      },
      filters: {},
      categorySlug: "long-haul",
    }));
    const page = new DOMParser().parseFromString(markup, "text/html");
    const breadcrumb = page.querySelector('nav[aria-label="Breadcrumb"]');

    expect([...breadcrumb?.querySelectorAll("li") ?? []].map((item) => item.textContent?.replaceAll("/", "").trim())).toEqual([
      "Главная",
      "Каталог",
      "TBR — грузовые шины",
    ]);
    expect(breadcrumb?.querySelector('[aria-current="page"]')?.textContent).toBe("TBR — грузовые шины");
  });

  it("restores URL selections on load and updates them after popstate", async () => {
    window.history.replaceState({}, "", "/models/tbr/regional?application=regional&application=long_haul");
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const direction = {
      slug: "tbr", name: "TBR", description: "Грузовые шины", shortDescription: "", sortOrder: 0, showInMenu: true,
      models: [{
        id: "model-1", slug: "dsr158", name: "BIZON DSR158", tireTypeSlug: "tbr", tireTypeName: "TBR",
        applicationTypes: ["regional", "long_haul"], brand: "BIZON", descriptionShort: "", descriptionLong: "", gallery: [],
        advantages: [], documents: [], selectionAxles: [], showInMenu: true, menuOrder: 0, href: "/models/tbr/dsr158",
        sizes: ["315/80R22.5"],
      }],
    };

    await act(async () => root.render(createElement(TireDirectionPage, { direction, filters: {}, categorySlug: "regional" })));
    expect(host.querySelector<HTMLInputElement>('[name="application"][value="regional"]')?.checked).toBe(true);
    expect(host.querySelector<HTMLInputElement>('[name="application"][value="long_haul"]')?.checked).toBe(true);

    window.history.replaceState({}, "", "/models/tbr/regional");
    await act(async () => window.dispatchEvent(new PopStateEvent("popstate")));
    expect(host.querySelector<HTMLInputElement>('[name="application"][value="regional"]')?.checked).toBe(false);
    expect(host.querySelector<HTMLInputElement>('[name="application"][value="long_haul"]')?.checked).toBe(false);
  });
});
