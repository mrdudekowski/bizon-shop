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

import { TireModelCard } from "./TireModelCard";
import type { TireCatalogModel } from "@/lib/catalog/tireReadModel";

const model: TireCatalogModel = {
  id: "model-1",
  slug: "dsr158",
  name: "BIZON DSR158",
  tireTypeSlug: "tbr",
  tireTypeName: "TBR",
  applicationTypes: ["long_haul", "regional"],
  brand: "BIZON",
  descriptionShort: "Промо описание с преимуществами модели",
  descriptionLong: "Подробное техническое описание",
  imageUrl: "/images/dsr158.webp",
  gallery: [],
  advantages: [],
  documents: [],
  selectionAxles: ["drive", "trailer"],
  showInMenu: true,
  menuOrder: 0,
  href: "/models/tbr/regional/dsr158",
  sizes: ["315/80R22.5", "385/65R22.5"],
};

describe("TireModelCard preview content", () => {
  it("renders the published mobile crop and legacy desktop fallback for non-truck tires", () => {
    const page = new DOMParser().parseFromString(
      renderToStaticMarkup(createElement(TireModelCard, { model: {
        ...model, name: "BIZON P1", tireTypeSlug: "pcr", tireTypeName: "PCR",
        imageFocalX: 0.25, imageFocalY: 0.75, imageFocalByViewport: { mobile: { x: 0, y: 1 } },
      } })),
      "text/html",
    );
    const image = page.querySelector("img");
    expect(image?.classList.contains("responsiveFocalImage")).toBe(true);
    expect(image?.style.getPropertyValue("--focal-mobile")).toBe("0% 100%");
    expect(image?.style.getPropertyValue("--focal-desktop")).toBe("25% 75%");
    expect(image?.alt).toBe("BIZON P1 — PCR");
  });

  it("shows image, brand and model once, application and axle without detail-page copy", () => {
    const markup = renderToStaticMarkup(createElement(TireModelCard, { model }));
    const page = new DOMParser().parseFromString(markup, "text/html");
    const card = page.querySelector("[data-tire-model-card]");

    expect(card?.querySelector("img")?.getAttribute("alt")).toBe("BIZON DSR158 — грузовая шина");
    expect(card?.querySelector("h2")?.textContent?.replace(/\s+/g, " ").trim()).toBe("BIZON DSR158");
    expect(card?.querySelector("h2")?.querySelectorAll("[data-brand]")).toHaveLength(1);
    expect(card?.textContent).toContain("Long Haul · Regional");
    expect(card?.textContent).toContain("Ведущая / Прицепная");
    expect(card?.textContent).not.toContain("Промо описание");
    expect(card?.textContent).not.toContain("Подробное техническое описание");
    expect(card?.textContent).not.toContain("315/80R22.5");
    expect(card?.textContent).not.toContain("385/65R22.5");
    expect(card?.querySelector("[data-brand]")?.textContent).toBe("BIZON");
  });

  it("adds the CMS brand when the model name contains only its code", () => {
    const page = new DOMParser().parseFromString(
      renderToStaticMarkup(createElement(TireModelCard, { model: { ...model, brand: "BIZON TBR", name: "DSR158" } })),
      "text/html",
    );

    expect(page.querySelector("[data-tire-model-card] h2")?.textContent?.replace(/\s+/g, " ").trim()).toBe("BIZON TBR DSR158");
  });

  it("does not duplicate a shared brand prefix from the CMS brand and model name", () => {
    const page = new DOMParser().parseFromString(
      renderToStaticMarkup(createElement(TireModelCard, { model: { ...model, brand: "BIZON TBR", name: "BIZON DSR158" } })),
      "text/html",
    );

    expect(page.querySelector("[data-tire-model-card] h2")?.textContent?.replace(/\s+/g, " ").trim()).toBe("BIZON DSR158");
  });

  it("links the image, title and action to the same runtime model", () => {
    const page = new DOMParser().parseFromString(
      renderToStaticMarkup(createElement(TireModelCard, { model })),
      "text/html",
    );
    const links = [...page.querySelectorAll<HTMLAnchorElement>("[data-tire-model-card] a")];

    expect(links.length).toBeGreaterThan(1);
    expect(new Set(links.map((link) => link.getAttribute("href")))).toEqual(
      new Set(["/models/view/?type=tbr&model=dsr158"]),
    );
  });

  it("keeps the brand inside the single model title", () => {
    const page = new DOMParser().parseFromString(
      renderToStaticMarkup(createElement(TireModelCard, { model: { ...model, name: "DSR158" } })),
      "text/html",
    );

    expect(page.querySelector("[data-tire-model-card] h2")?.textContent?.replace(/\s+/g, " ").trim()).toBe("BIZON DSR158");
    expect(page.querySelector("[data-tire-model-card] h2 [data-brand]")?.textContent).toBe("BIZON");
  });

  it("normalizes a brand suffix into the single display title", () => {
    const page = new DOMParser().parseFromString(
      renderToStaticMarkup(createElement(TireModelCard, { model: { ...model, name: "DSR158 BIZON" } })),
      "text/html",
    );
    const title = page.querySelector("[data-tire-model-card] h2")?.textContent ?? "";

    expect(title.replace(/\s+/g, " ").trim()).toBe("BIZON DSR158");
  });

  it("keeps category and axle fallbacks explicit when source values are missing", () => {
    const page = new DOMParser().parseFromString(
      renderToStaticMarkup(createElement(TireModelCard, {
        model: { ...model, applicationTypes: [], selectionAxles: [], sizes: [], axlePosition: undefined },
      })),
      "text/html",
    );
    const cardText = page.querySelector("[data-tire-model-card]")?.textContent ?? "";

    expect(cardText).toContain("Применение не указано");
    expect(cardText).toContain("Уточняется");
  });
});
