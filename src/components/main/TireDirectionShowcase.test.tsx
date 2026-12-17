// @vitest-environment happy-dom
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("next/image", () => ({
  default: ({ fill, priority, ...props }: Record<string, unknown>) => createElement("img", {
    ...props,
    "data-fill": fill ? "true" : undefined,
    "data-priority": priority ? "true" : undefined,
  }),
}));

import type { TireCatalogReadModel } from "@/lib/catalog/tireReadModel";
import { TireDirectionShowcase } from "./TireDirectionShowcase";

const catalog = {
  directions: [{
    slug: "tbr",
    name: "TBR",
    description: "Грузовые шины",
    shortDescription: "",
    sortOrder: 0,
    showInMenu: true,
    models: ["DSR158", "DSR177", "DSR188"].map((code, index) => ({
      id: code,
      slug: code.toLowerCase(),
      name: `BIZON ${code}`,
      tireTypeSlug: "tbr",
      tireTypeName: "TBR",
      applicationTypes: [],
      brand: "BIZON",
      descriptionShort: "",
      descriptionLong: "",
      imageUrl: `/images/${code.toLowerCase()}.webp`,
      gallery: [],
      advantages: [],
      documents: [],
      selectionAxles: [],
      showInMenu: true,
      menuOrder: index,
      href: `/models/tbr/${code.toLowerCase()}`,
      sizes: [],
    })),
  }],
} as TireCatalogReadModel;

describe("TireDirectionShowcase", () => {
  it("renders only the original tire cards, with three desktop slots", () => {
    const markup = renderToStaticMarkup(createElement(TireDirectionShowcase, {
      catalog,
    }));
    const page = new DOMParser().parseFromString(markup, "text/html");

    expect(page.body.textContent).not.toContain("ПОДБОР ПО ЗАДАЧЕ");
    expect(page.body.textContent).not.toContain("Перейти в каталог");
    expect(page.querySelectorAll('[aria-roledescription="carousel"] [data-slot]')).toHaveLength(3);
    expect(page.querySelectorAll('[aria-roledescription="carousel"] a')).toHaveLength(3);
  });
});
