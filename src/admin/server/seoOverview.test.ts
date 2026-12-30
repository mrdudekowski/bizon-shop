import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dispatchAdminCall } from "../../adminDispatch";
import { PAGE_KEYS } from "../domain/types";
import type { AuthenticatedAccount } from "./adminAuth";
import { createPostgresAdminClient } from "./postgresAdmin";

const query = vi.hoisted(() => vi.fn());
vi.mock("pg", () => ({ Pool: class { query = query; } }));

const editor: AuthenticatedAccount = { id: "1", login: "editor", role: "editor", capabilities: [] };
const admin: AuthenticatedAccount = { id: "2", login: "admin", role: "admin", capabilities: [] };
const pages = ["pages", "tire_iq_articles", "tire_iq_categories"];
const catalog = ["tire_types", "tire_models", "wheel_types", "wheel_models", "shop_categories", "products"];

beforeEach(() => {
  vi.stubEnv("DATABASE_URI", "postgres://seo-test.invalid/db");
  query.mockResolvedValue({ rows: [] });
});

afterEach(() => {
  vi.unstubAllEnvs();
  query.mockReset();
});

describe("getSeoOverview through the admin dispatcher", () => {
  it.each(["viewer", "sales_manager"] as const)("rejects %s before touching PostgreSQL", async (role) => {
    const response = await dispatchAdminCall({ method: "getSeoOverview", args: [] },
      { ...editor, role, capabilities: ["edit_site_pages"] }, "denied");
    expect(response).toEqual({ status: 403, body: { ok: false, code: "forbidden" } });
    expect(query).not.toHaveBeenCalled();
  });

  it.each<[string, AuthenticatedAccount, boolean]>([
    ["basic editor", editor, false],
    ["catalog creator", { ...editor, capabilities: ["create_catalog_items"] }, false],
    ["page editor", { ...editor, capabilities: ["edit_site_pages"] }, true],
    ["admin", admin, true],
  ])("reads only the permitted tables in one statement for %s", async (_, account, includePages) => {
    const response = await dispatchAdminCall({ method: "getSeoOverview", args: [] }, account, "summary");
    expect(response).toEqual({ status: 200, body: { ok: true, result: [] } });
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0];
    const tables = [...sql.matchAll(/\bFROM\s+(\w+)/gi)].map((match) => match[1]);
    expect(tables.sort()).toEqual([...(includePages ? pages : []), ...catalog].sort());
    expect(params).toEqual(includePages ? [PAGE_KEYS] : []);
    expect(sql).not.toMatch(/\*|\b(content|body|history|media)\b/i);
    if (includePages) {
      expect(sql).toContain("key::text = ANY($1::text[])");
      expect(sql).toContain("'article-' ||");
    }
  });

  it("ignores a caller's attempt to select a different group", async () => {
    const response = await dispatchAdminCall({ method: "getSeoOverview", args: ["pages"] }, editor, "scope");
    expect(response.status).toBe(200);
    expect(query.mock.calls[0][0]).not.toMatch(/\b(pages|tire_iq_articles|tire_iq_categories)\b/);
  });
});

describe("SEO projection", () => {
  const published = { seoTitle: "Заголовок", seoDescription: "Описание" };
  const base = {
    collection: "materials", id: "article-4", name: "Давление", status: "published",
    base_title: published.seoTitle, base_description: published.seoDescription,
    has_overlay: false, draft_title: null, draft_description: null,
  };

  it("keeps just the two SEO pairs and the document identity, distinguishing blanks, absent keys and resets", async () => {
    query.mockResolvedValueOnce({ rows: [
      { ...base, body: "private" },
      { ...base, id: "article-5", has_overlay: true, draft_title: "", name: "Переименовано" },
      { ...base, id: "article-6", has_overlay: true, draft_title: published.seoTitle, draft_description: published.seoDescription },
      { ...base, id: "article-7", has_overlay: true, name: "Изменено только название" },
      { ...base, id: "home", collection: "pages", has_overlay: true, draft_description: "Изменено" },
    ] });
    const rows = await createPostgresAdminClient(admin).getSeoOverview();
    const original = {
      collection: "materials", id: "article-4", name: "Давление", status: "on_site",
      saved: published, published, hasUnpublishedSeo: false,
    };
    expect(rows).toEqual([
      original,
      { ...original, id: "article-5", name: "Переименовано", saved: { ...published, seoTitle: "" }, hasUnpublishedSeo: true },
      { ...original, id: "article-6" },
      { ...original, id: "article-7", name: "Изменено только название" },
      { ...original, id: "home", collection: "pages", name: "Главная", saved: { ...published, seoDescription: "Изменено" }, hasUnpublishedSeo: true },
    ]);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("keeps saved values on drafts and archived records without claiming a live version", async () => {
    query.mockResolvedValueOnce({ rows: [
      { ...base, status: "draft", base_title: null, base_description: null },
      { ...base, status: "archived", has_overlay: true, draft_title: "После снятия" },
    ] });
    expect(await createPostgresAdminClient(admin).getSeoOverview()).toMatchObject([
      { status: "draft", saved: { seoTitle: "", seoDescription: "" }, published: null, hasUnpublishedSeo: false },
      { status: "hidden", saved: { ...published, seoTitle: "После снятия" }, published: null, hasUnpublishedSeo: false },
    ]);
  });

  it("matches present: catalog overlays replace drafts, legacy Tire IQ overlays extend them", async () => {
    query.mockResolvedValueOnce({ rows: [
      { ...base, collection: "wheel-types", id: "8", has_overlay: true, draft_title: "Диски" },
      { ...base, collection: "tire-iq-categories", id: "9", has_overlay: true, draft_title: "Уход" },
    ] });
    expect(await createPostgresAdminClient(admin).getSeoOverview()).toMatchObject([
      { saved: { seoTitle: "Диски", seoDescription: "" }, published, hasUnpublishedSeo: true },
      { saved: { seoTitle: "Уход", seoDescription: published.seoDescription }, published, hasUnpublishedSeo: true },
    ]);
  });

  it("keeps a title-only draft in the material list without reporting unpublished SEO", async () => {
    const client = createPostgresAdminClient(admin);
    const title = "Новый заголовок статьи";
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("UNION ALL")) return { rows: [{ ...base, name: title, has_overlay: true }] };
      if (sql.includes("FROM tire_iq_articles")) return { rows: [{
        id: 4, title: base.name, status: base.status, seo_seo_title: base.base_title, seo_seo_description: base.base_description,
      }] };
      if (sql.includes("FROM cms_drafts")) return { rows: [{ draft: { title } }] };
      return { rows: [] };
    });
    const [list] = await client.listMaterials();
    const [overview] = await client.getSeoOverview();
    expect(list).toMatchObject({ title, status: "on_site", hasUnpublishedDraft: true });
    expect(list).not.toHaveProperty("hasUnpublishedSeo");
    expect(overview).toEqual({
      collection: "materials", id: list.id, name: title, status: "on_site", saved: published, published, hasUnpublishedSeo: false,
    });
  });

  it.each([
    ["draft", "Черновик", false],
    ["published", null, false],
    ["published", "Другое значение", true],
    ["published", "", true],
    ["published", published.seoTitle, false],
    ["archived", "Скрытая запись", false],
  ])("agrees with the article editor and list for %s, saved SEO title %s", async (status, title, changed) => {
    const client = createPostgresAdminClient(admin);
    const article = {
      id: 4, title: base.name, status, seo_seo_title: base.base_title, seo_seo_description: base.base_description,
    };
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("UNION ALL")) return { rows: [{ ...base, status, draft_title: title, has_overlay: title !== null }] };
      if (sql.includes("FROM tire_iq_articles")) return { rows: [article] };
      if (sql.includes("FROM cms_drafts") && title !== null) return { rows: [{ draft: { seoTitle: title } }] };
      return { rows: [] };
    });
    const [overview] = await client.getSeoOverview();
    const [list] = await client.listMaterials();
    const record = await client.getMaterial(overview.id);
    expect(list.hasUnpublishedDraft).toBe(changed);
    expect(overview).toMatchObject({ id: list.id, name: list.title, status: list.status, hasUnpublishedSeo: changed });
    expect(record.savedDraft).toMatchObject(overview.saved);
    if (overview.published) expect(record.publishedSnapshot).toMatchObject(overview.published);
    else expect(record.publishedSnapshot).toBeNull();
  });
});
