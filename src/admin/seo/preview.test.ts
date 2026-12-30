import { describe, expect, it } from "vitest";

import { preview } from "./preview";
import { formatTitle } from "./formatTitle";

describe("preview", () => {
  it("counts the effective title and description without writing fallbacks to the draft", () => {
    const draft = { seoTitle: "  ", seoDescription: "" };
    expect(preview(draft, { title: " Уход ", description: " Анонс " })).toEqual({
      title: "Уход | Bizon Tires",
      description: "Анонс",
      titleAuto: true,
      descriptionAuto: true,
      titleLength: 18,
      descriptionLength: 5,
      longTitle: false,
      longDescription: false,
    });
    expect(draft).toEqual({ seoTitle: "  ", seoDescription: "" });
  });

  it("keeps a manual title and leaves an unknown description unresolved", () => {
    expect(preview({ seoTitle: " FAQ | Bizon Tires " }, { title: "Уход" })).toMatchObject({
      title: "FAQ | Bizon Tires",
      titleAuto: false,
      description: null,
      descriptionLength: 0,
      descriptionAuto: true,
    });
  });

  it("uses a manual description independently of the title", () => {
    expect(preview({ seoDescription: " Текст " }, { title: " ", description: "Анонс" })).toMatchObject({
      title: null,
      titleLength: 0,
      titleAuto: true,
      description: "Текст",
      descriptionAuto: false,
    });
  });

  it("uses the homepage default only when no title is supplied", () => {
    expect(preview({}, { home: true }).title).toBe("Bizon Tires — Премиальная большегрузная резина");
    expect(preview({ seoTitle: "Шины" }, { home: true }).title).toBe("Шины | Bizon Tires");
  });

  it.each([
    [51, 170, false, false],
    [52, 170, true, false],
    [51, 171, false, true],
  ] as const)("counts Unicode code points with the suffix and flags only excess length (%i, %i)", (size, count, longTitle, longDescription) => {
    const seoTitle = "🚚".repeat(size);
    const seoDescription = "🚚".repeat(count);
    expect(preview({ seoTitle, seoDescription }, {})).toMatchObject({
      title: `${seoTitle} | Bizon Tires`,
      description: seoDescription,
      titleLength: size + 14,
      descriptionLength: count,
      longTitle,
      longDescription,
    });
  });
});

// These examples also run through createPageMetadata in the public site's metadata.test.ts.
it.each([
  ["Каталог | Bizon Tires", "Каталог | Bizon Tires"],
  ["Каталог | BIZON TIRES | Bizon Tires", "Каталог | Bizon Tires"],
  ["  Каталог|bizon tires  ", "Каталог | Bizon Tires"],
  ["Шины BIZON", "Шины BIZON | Bizon Tires"],
  ["BIZON Shop", "BIZON Shop | Bizon Tires"],
  ["Каталог | Bizon Tires | Шины", "Каталог | Bizon Tires | Шины | Bizon Tires"],
  ["Bizon Tires", "Bizon Tires"],
  ["", "Bizon Tires"],
  [undefined, "Bizon Tires — Премиальная большегрузная резина"],
])("formats %s like the public site", (title, expected) => {
  expect(formatTitle(title)).toBe(expected);
});
