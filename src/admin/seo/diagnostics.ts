import type { PageKey, SeoCollection, SeoRow } from "@/admin/domain/types";
import { PAGE_LABELS } from "@/admin/pages/pageLabels";
import { pageListSurface } from "@/admin/pages/textPageDraft";
import { preview } from "./preview";

const editors: Record<SeoCollection, string> = {
  pages: "/pages/editor?key=",
  materials: "/materials/editor/?id=",
  "tire-iq-categories": "/materials/category/editor/?id=",
  "tire-directions": "/tires/directions/editor?id=",
  "tire-models": "/tires/editor?id=",
  "wheel-types": "/wheels/types/editor?id=",
  "wheel-models": "/wheels/editor?id=",
  "shop-categories": "/shop/category-editor?id=",
  "shop-products": "/shop/product-editor?id=",
};

export function editHref(row: SeoRow) {
  return editors[row.collection] + encodeURIComponent(row.id);
}

export function normalize(value: string) {
  return value.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("ru");
}

/** Compare final strings. Only CMS inputs go through the editor's title formatter. */
export function duplicateIndexes(values: string[]) {
  const groups = new Map<string, number[]>();
  values.forEach((value, index) => {
    const key = normalize(value);
    if (!key) return;
    const group = groups.get(key);
    if (group) group.push(index);
    else groups.set(key, [index]);
  });
  return new Set([...groups.values()].filter(group => group.length > 1).flat());
}

export type Version = "saved" | "published";

export function diagnose(rows: SeoRow[], version: Version) {
  const values = rows.flatMap(row => {
    const key = row.collection === "pages" ? row.id as PageKey : undefined;
    const surface = key ? pageListSurface(key) : undefined;
    if (surface === null) return [];
    const name = (key && PAGE_LABELS[key]) || row.name.trim() || row.id;
    const fields = row[version];
    if (!fields || (version === "published" && row.status !== "on_site")) return [];
    return [{ row: { ...row, name }, surface, ...preview(fields, {}) }];
  });

  const titles = duplicateIndexes(values.map(item => item.title ?? ""));
  const descriptions = duplicateIndexes(values.map(item => item.description ?? ""));
  const counts = { documents: values.length, automatic: 0, duplicate: titles.size + descriptions.size, long: 0, changed: 0 };
  const items = values.map((item, index) => {
    counts.automatic += Number(item.titleAuto) + Number(item.descriptionAuto);
    counts.long += Number(item.longTitle) + Number(item.longDescription);
    if (item.row.hasUnpublishedSeo) counts.changed++;
    return { ...item, titleDuplicate: titles.has(index), descriptionDuplicate: descriptions.has(index) };
  });
  return { items, counts };
}
