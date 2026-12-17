import { describe, expect, it } from "vitest";

import type { TireCatalogModel, TireCatalogReadModel } from "./tireReadModel";
import { cardSubtitle, formatAxleLabels, formatCatalogModelName, pickAssortmentModels } from "./featuredAssortment";

const model = {
  selectionAxles: ["steer", "drive"],
  axlePosition: "",
  applicationTypes: ["long_haul"],
  tireTypeName: "TBR",
} as Pick<TireCatalogModel, "selectionAxles" | "axlePosition" | "applicationTypes" | "tireTypeName">;

describe("formatAxleLabels", () => {
  it("joins catalog axles", () => {
    expect(formatAxleLabels(model)).toBe("Рулевая / Ведущая");
  });

  it("collapses all three axles", () => {
    expect(formatAxleLabels({ ...model, selectionAxles: ["steer", "drive", "trailer"] })).toBe("Все оси");
  });
});

describe("cardSubtitle", () => {
  it("uses a single axle as the line under the name", () => {
    expect(cardSubtitle({ ...model, selectionAxles: ["trailer"] })).toBe("Прицепная");
  });

  it("falls back to universal when axles are mixed", () => {
    expect(cardSubtitle(model)).toBe("Магистральные");
    expect(cardSubtitle({ ...model, applicationTypes: ["unknown"] })).toBe("Универсальные");
  });
});

describe("pickAssortmentModels", () => {
  function makeModel(id: string, menuOrder: number, imageUrl?: string): TireCatalogModel {
    return {
      id,
      slug: id,
      name: id.toUpperCase(),
      tireTypeSlug: id.startsWith("o") ? "otr" : "tbr",
      tireTypeName: id.startsWith("o") ? "OTR" : "TBR",
      applicationTypes: [],
      brand: "BIZON",
      descriptionShort: "",
      descriptionLong: "",
      imageUrl,
      gallery: [],
      advantages: [],
      documents: [],
      selectionAxles: [],
      showInMenu: true,
      menuOrder,
      href: `/models/${id}`,
      sizes: [],
    };
  }

  it("keeps exactly the first three CMS-ordered models even when an early model has no image", () => {
    const catalog = {
      directions: [
        { slug: "tbr", models: [makeModel("third", 3, "/third.jpg"), makeModel("first", 1)] },
        { slug: "otr", models: [makeModel("second", 2, "/second.jpg"), makeModel("fourth", 4, "/fourth.jpg")] },
      ],
    } as unknown as TireCatalogReadModel;

    expect(pickAssortmentModels(catalog).map((item) => item.id)).toEqual(["first", "second", "third"]);
  });
});

describe("formatCatalogModelName", () => {
  it.each([
    ["BIZON", "DSR158", "BIZON DSR158"],
    ["BIZON", "BIZON DSR158", "BIZON DSR158"],
    ["BIZON", "DSR158 BIZON", "BIZON DSR158"],
  ])("displays brand %s once for model %s", (brand, name, expected) => {
    expect(formatCatalogModelName({ brand, name })).toBe(expected);
  });
});
