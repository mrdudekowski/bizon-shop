import { describe, expect, it } from "vitest";

import { filterTireModels, parseTireFilters } from "./tireFilters";

const models = [
  {
    slug: "regional-drive",
    applicationTypes: ["regional"],
    selectionAxles: ["drive"],
    sizes: ["315/80R22.5"],
  },
  {
    slug: "long-haul-steer",
    applicationTypes: ["long_haul"],
    selectionAxles: ["steer"],
    sizes: ["385/65R22.5"],
  },
] as const;

describe("tire catalog filters", () => {
  it("parses only known URL filters", () => {
    expect(
      parseTireFilters(
        new URLSearchParams("application=regional&axle=drive&junk=x"),
      ),
      ).toEqual({ application: ["regional"], axle: ["drive"] });
  });

  it("parses multiple selected applications while ignoring unknown values", () => {
    expect(parseTireFilters(new URLSearchParams("application=regional&application=long_haul&application=unknown&application=regional")))
      .toEqual({ application: ["regional", "long_haul"] });
  });

  it("accepts Winter as a visible application value in the URL", () => {
    expect(parseTireFilters(new URLSearchParams("application=winter&application=urban")))
      .toEqual({ application: ["winter", "urban"] });
  });

  it("ignores unknown and blank filter values", () => {
    expect(
      parseTireFilters(
        new URLSearchParams("application=unknown&axle=front&size=%20%20"),
      ),
    ).toEqual({});
  });

  it("combines application, axle and size filters", () => {
    expect(
      filterTireModels(models, {
        application: ["regional"],
        axle: ["drive"],
        size: "315/80R22.5",
      }).map((model) => model.slug),
    ).toEqual(["regional-drive"]);
  });

  it("matches any selected application and narrows by axle and size", () => {
    const multiCategoryModels = [
      { ...models[0], name: "Xregional-drive", applicationTypes: ["regional", "long_haul"] },
      models[1],
    ];
    expect(filterTireModels(multiCategoryModels, {
      application: ["regional", "long_haul"],
      axle: ["drive"],
      size: "315/80R22.5",
    }).map((model) => model.slug)).toEqual(["regional-drive"]);
  });

  it("does not filter by application when no application is selected", () => {
    expect(filterTireModels(models, {}).map((model) => model.slug)).toEqual([
      "regional-drive", "long-haul-steer",
    ]);
  });

  it("returns no tire models when the selected filters do not match", () => {
    expect(
      filterTireModels(models, {
        application: ["regional"],
        axle: ["steer"],
        size: "315/80R22.5",
      }),
    ).toEqual([]);
  });

  it("keeps all assigned tires for one normal application, including X models", () => {
    expect(filterTireModels([
      { name: "DSR158", applicationTypes: ["long_haul"], selectionAxles: [], sizes: [] },
      { name: "XST071", applicationTypes: ["long_haul"], selectionAxles: [], sizes: [] },
      { name: "Regional", applicationTypes: ["regional"], selectionAxles: [], sizes: [] },
    ], { application: ["long_haul"] }).map((model) => model.name)).toEqual(["DSR158", "XST071"]);
  });

  it("uses the hidden Hybrid rule for two or more normal applications", () => {
    const models = [
      { name: "DSR158", applicationTypes: ["long_haul", "regional"], selectionAxles: [], sizes: [] },
      { name: "XST071", applicationTypes: ["long_haul", "regional"], selectionAxles: [], sizes: [] },
      { name: "xRegional", applicationTypes: ["regional"], selectionAxles: [], sizes: [] },
      { name: "XUrban", applicationTypes: ["urban"], selectionAxles: [], sizes: [] },
      { name: "XOffroad", applicationTypes: ["off_road"], selectionAxles: [], sizes: [] },
    ];

    expect(filterTireModels(models, { application: ["long_haul", "regional"] }).map((model) => model.name))
      .toEqual(["XST071", "xRegional"]);
    expect(filterTireModels(models, { application: ["regional", "construction", "urban"] }).map((model) => model.name))
      .toEqual(["XST071", "xRegional", "XUrban"]);
  });

  it("gives Winter priority over normal applications and Off-Road priority over Construction", () => {
    const models = [
      { name: "Urban", applicationTypes: ["urban"], selectionAxles: [], sizes: [] },
      { name: "Winter Urban", applicationTypes: ["winter", "urban"], selectionAxles: [], sizes: [] },
      { name: "Winter only", applicationTypes: ["winter"], selectionAxles: [], sizes: [] },
      { name: "Construction", applicationTypes: ["construction"], selectionAxles: [], sizes: [] },
      { name: "Off-Road Construction", applicationTypes: ["off_road", "construction"], selectionAxles: [], sizes: [] },
    ];

    expect(filterTireModels(models, { application: ["urban", "winter"] }).map((model) => model.name))
      .toEqual(["Winter Urban", "Winter only"]);
    expect(filterTireModels(models, { application: ["off_road", "construction"] }).map((model) => model.name))
      .toEqual(["Off-Road Construction"]);
    expect(filterTireModels(models, { application: ["winter"] }).map((model) => model.name))
      .toEqual(["Winter Urban", "Winter only"]);
    expect(filterTireModels(models, { application: ["off_road"] }).map((model) => model.name))
      .toEqual(["Off-Road Construction"]);
  });

  it("returns no models when Winter and Off-Road are both selected", () => {
    const models = [
      { name: "Winter", applicationTypes: ["winter"], selectionAxles: [], sizes: [] },
      { name: "Off-Road", applicationTypes: ["off_road"], selectionAxles: [], sizes: [] },
      { name: "XLong Haul", applicationTypes: ["long_haul"], selectionAxles: [], sizes: [] },
    ];

    expect(filterTireModels(models, { application: ["winter", "off_road"] })).toEqual([]);
    expect(filterTireModels(models, { application: ["winter", "off_road", "long_haul"] })).toEqual([]);
  });

  it("keeps axle and size as additional AND filters after Hybrid selection", () => {
    const models = [
      { name: "XST071", applicationTypes: ["long_haul", "regional"], selectionAxles: ["steer"], sizes: ["315/80R22.5"] },
      { name: "XDT181", applicationTypes: ["regional"], selectionAxles: ["drive"], sizes: ["315/80R22.5"] },
    ];

    expect(filterTireModels(models, {
      application: ["long_haul", "regional"], axle: ["steer"], size: "315/80R22.5",
    }).map((model) => model.name)).toEqual(["XST071"]);
  });
});
