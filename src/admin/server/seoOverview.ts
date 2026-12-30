import { canEditorPerform } from "../domain/editorPermissions";
import { PAGE_LABELS } from "../domain/pageLabels";
import { documentStatus, PAGE_KEYS, type AdminSession, type PageKey, type SeoCollection, type SeoRow } from "../domain/types";
import type { Query } from "./adminAuth";

// Only these server-owned identifiers are interpolated. Permissions select branches
// before the query, so no documents from another section reach the result set.
const tables = {
  pages: "pages",
  materials: "tire_iq_articles",
  "tire-iq-categories": "tire_iq_categories",
  "tire-directions": "tire_types",
  "tire-models": "tire_models",
  "wheel-types": "wheel_types",
  "wheel-models": "wheel_models",
  "shop-categories": "shop_categories",
  "shop-products": "products",
} satisfies Record<SeoCollection, string>;

function isPageContent(collection: SeoCollection): boolean {
  return collection === "pages" || collection === "materials" || collection === "tire-iq-categories";
}

function selectCollection(collection: SeoCollection): string {
  const id = collection === "pages" ? "a.key::text" : collection === "materials" ? "'article-' || a.id::text" : "a.id::text";
  const name = collection === "pages" ? "a.key::text" : collection === "materials"
    ? "COALESCE(d.draft->>'title', a.title)"
    : "COALESCE(d.draft->>'name', a.name)";
  return `SELECT '${collection}' AS collection, ${id} AS id, ${name} AS name, a.status::text AS status,
      a.seo_seo_title AS base_title, a.seo_seo_description AS base_description,
      d.doc_id IS NOT NULL AS has_overlay,
      d.draft->>'seoTitle' AS draft_title, d.draft->>'seoDescription' AS draft_description
    FROM ${tables[collection]} a
    LEFT JOIN cms_drafts d ON d.collection = '${collection}' AND d.doc_id = (${id})
    ${collection === "pages" ? "WHERE a.key::text = ANY($1::text[])" : ""}`;
}

function projectRow(row: Record<string, unknown>): SeoRow {
  const collection = row.collection as SeoCollection;
  const id = String(row.id);
  const name = collection === "pages" ? PAGE_LABELS[id as PageKey] : String(row.name ?? id);
  const base = { seoTitle: String(row.base_title ?? ""), seoDescription: String(row.base_description ?? "") };
  const published = row.status === "published" ? base : null;
  const status = documentStatus({ hidden: row.status === "archived", publishedSnapshot: published });
  // As in present(), legacy pages and Tire IQ drafts inherit omitted fields.
  // Catalog overlays replace the document. An explicit empty string always clears.
  const fallback = !row.has_overlay || isPageContent(collection) ? base : null;
  const saved = {
    seoTitle: String(row.draft_title ?? fallback?.seoTitle ?? ""),
    seoDescription: String(row.draft_description ?? fallback?.seoDescription ?? ""),
  };
  const hasUnpublishedDraft = published !== null &&
    (saved.seoTitle !== published.seoTitle || saved.seoDescription !== published.seoDescription);
  return { collection, id, name, status, hasUnpublishedDraft, saved, published };
}

export async function readSeoOverview(query: Query, session: AdminSession): Promise<SeoRow[]> {
  const pages = canEditorPerform(session, "edit_site_pages");
  const catalog = canEditorPerform(session, "edit_catalog");
  const collections = (Object.keys(tables) as SeoCollection[]).filter((key) => isPageContent(key) ? pages : catalog);
  if (collections.length === 0) return [];
  const sql = collections.map(selectCollection).join("\nUNION ALL\n");
  const rows = await query(`${sql}\nORDER BY collection, id`, pages ? [PAGE_KEYS] : []);
  return rows.map(projectRow);
}
