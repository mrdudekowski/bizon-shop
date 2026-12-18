import { describe, expect, it } from "vitest";

import type { CmsTireModel, CmsTireType } from "@/lib/content/types";

import { buildTireCatalogReadModel, getRuntimeModelHref, getTireDirectionAbbreviation } from "./tireReadModel";

const tbr = {
  slug: "tbr",
  name: "TBR",
  description: "Шины для грузового транспорта",
  shortDescription: "Грузовые шины",
  sortOrder: 1,
  showInMenu: true,
} as CmsTireType;

const otr = {
  ...tbr,
  slug: "otr",
  name: "OTR",
  showInMenu: false,
} as CmsTireType;

const model = {
  id: "42",
  slug: "dsr158",
  name: "DSR158",
  tireTypeSlug: "tbr",
  tireTypeName: "TBR",
  applicationTypes: ["regional"],
  brand: "DOUBLESTAR",
  descriptionShort: "Региональная ведущая шина",
  descriptionLong: "Для региональных маршрутов",
  gallery: [],
  advantages: [],
  documents: [],
  selectionAxles: ["drive"],
} as CmsTireModel;

describe("buildTireCatalogReadModel", () => {
  it("keeps empty directions and hydrates canonical model data", async () => {
    const catalog = await buildTireCatalogReadModel(
      [tbr, otr],
      async (slug) => (slug === "tbr" ? [model] : []),
      async (modelId) => (modelId === "42" ? ["315/80R22.5"] : []),
    );

    expect(catalog.directions.map((direction) => direction.slug)).toEqual([
      "tbr",
      "otr",
    ]);
    expect(catalog.directions[1].models).toEqual([]);
    expect(catalog.directions[0].models[0]).toMatchObject({
      slug: "dsr158",
      href: "/models/tbr/regional/dsr158",
      sizes: ["315/80R22.5"],
      selectionAxles: ["drive"],
    });
    expect(catalog.directions[0]).not.toHaveProperty("selectionVehicleTypes");
    expect(catalog.directions[0]).not.toHaveProperty("selectionConditions");
    expect(catalog.directions[0].models[0]).not.toHaveProperty("selectionVehicleTypes");
    expect(catalog.directions[0].models[0]).not.toHaveProperty("selectionConditions");
  });
});

describe("getRuntimeModelHref", () => {
  it("encodes the type and model slugs in the stable runtime route", () => {
    expect(getRuntimeModelHref({ tireTypeSlug: "tbr", slug: "d930" })).toBe(
      "/models/view/?type=tbr&model=d930",
    );
    expect(getRuntimeModelHref({ tireTypeSlug: "otr/special", slug: "model 1" })).toBe(
      "/models/view/?type=otr%2Fspecial&model=model+1",
    );
  });
});

describe("getTireDirectionAbbreviation", () => {
  it("keeps only the category code from a descriptive CMS slug", () => {
    expect([
      "tbr",
      "otr",
      "pcr-legkovye-shiny",
      "agr-selskohozyaystvennye-shiny",
      "mc-mototsikletnye-shiny",
      "bc-velosipednye-shiny",
    ].map(getTireDirectionAbbreviation)).toEqual(["TBR", "OTR", "PCR", "AGR", "MC", "BC"]);
  });
});
