import { expect, it } from "vitest";
import type { SeoRow } from "@/admin/domain/types";
import { diagnose, duplicateIndexes, editHref } from "./diagnostics";

function record(id: string, seoTitle: string, seoDescription: string): SeoRow {
  const saved = { seoTitle, seoDescription };
  return {
    collection: "tire-models", id, name: id, saved, published: saved,
    status: "on_site", hasUnpublishedSeo: false,
  };
}

it("marks every occurrence, including NFC and spacing variants, but ignores blanks", () => {
  expect([...duplicateIndexes([" Уход ", "УХОД", "", "  ", "Шины"])]).toEqual([0, 1]);
  expect(duplicateIndexes(["е\u0308ж\t на", "Ёж на", "ёж  на", "еж на"])).toEqual(new Set([0, 1, 2]));
  // HTML values are final. The duplicate detector must never append a brand.
  expect(duplicateIndexes(["Уход", "Уход | Bizon Tires"])).toEqual(new Set());
});

it("formats only manual CMS titles, compares descriptions separately, and counts fields", () => {
  const rows = [
    record("1", " Уход ", "Протектор"),
    record("2", "УХОД | Bizon Tires", "Протектор | Bizon Tires"),
    record("3", "", " ПРОТЕКТОР "),
    record("4", " ", ""),
    record("5", "а".repeat(53), "😀".repeat(171)),
  ];
  const { items, counts } = diagnose(rows, "saved");
  expect(items.map(item => item.titleDuplicate)).toEqual([true, true, false, false, false]);
  expect(items.map(item => item.descriptionDuplicate)).toEqual([true, false, true, false, false]);
  expect(items[2].title).toBeNull();
  expect(items[4]).toMatchObject({ longTitle: true, longDescription: true });
  expect(counts).toEqual({ documents: 5, automatic: 3, duplicate: 4, long: 2, changed: 0 });
});

it("excludes retired aliases before all diagnostics and uses the CMS page label", () => {
  const page = { ...record("warranty", "Шины", ""), collection: "pages" as const };
  const { items, counts } = diagnose([
    page, { ...page, id: "delivery-geography", hasUnpublishedSeo: true },
    { ...page, id: "shop-delivery-returns", hasUnpublishedSeo: true },
  ], "saved");
  expect(items.map(item => item.row.name)).toEqual(["Гарантия и возврат"]);
  expect(counts).toEqual({ documents: 1, automatic: 1, duplicate: 0, long: 0, changed: 0 });
});

it("uses only active snapshots in published diagnostics, even with a stale hidden snapshot", () => {
  const page = record("1", "Старый", "Первый");
  const rows: SeoRow[] = [
    { ...page, saved: { seoTitle: "Новый", seoDescription: "Первый" }, hasUnpublishedSeo: true },
    { ...page, id: "2", status: "hidden" },
    { ...page, id: "3", status: "draft", published: null },
    { ...page, id: "4", published: null },
  ];
  const { items, counts } = diagnose(rows, "published");
  expect(items.map(item => item.title)).toEqual(["Старый | Bizon Tires"]);
  expect(counts).toEqual({ documents: 1, automatic: 0, duplicate: 0, long: 0, changed: 1 });
  expect(diagnose(rows, "saved").items[0].title).toBe("Новый | Bizon Tires");
});

it("encodes the full editor key, without extra query parameters or fragments", () => {
  expect(editHref({ ...record("article-7 &?/я#", "", ""), collection: "materials" }))
    .toBe("/materials/editor/?id=article-7%20%26%3F%2F%D1%8F%23");
});
