import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dispatchAdminCall } from "../../adminDispatch";
import type { AuthenticatedAccount } from "./adminAuth";
import { createPostgresAdminClient } from "./postgresAdmin";

const query = vi.hoisted(() => vi.fn());
vi.mock("pg", () => ({
  Pool: class {
    query = query;
    async connect() { return { query, release() {} }; }
  },
}));

const admin: AuthenticatedAccount = { id: "1", login: "admin", role: "admin", capabilities: [] };
const editor: AuthenticatedAccount = { id: "2", login: "editor", role: "editor", capabilities: ["edit_site_pages"] };
const client = createPostgresAdminClient(admin);
const category = { id: "3", name: "Уход", slug: "care", sortOrder: 2 };
const published = { seoTitle: "Заголовок", seoDescription: "Описание" };
const columns = { seo_seo_title: published.seoTitle, seo_seo_description: published.seoDescription };
const categoryRow = { id: 3, name: "Уход", slug: "care", sort_order: 2, status: "published", ...columns };
const articleRow = { id: 4, title: "Давление", slug: "pressure", content: "Текст", tire_iq_category_id: 3, status: "published", ...columns };

// Only the pg boundary is stubbed. Inspect outgoing values separately from the supplied RETURNING row.
function stubRows({ overlay, status = "published", returning = [categoryRow] }: {
  overlay?: object;
  status?: string;
  returning?: object[];
} = {}) {
  let pack: object | undefined;
  query.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes("FROM tire_iq_categories")) {
      if (sql.includes("status='published'") && status !== "published") return { rows: [] };
      return { rows: [{ ...categoryRow, status }] };
    }
    if (sql.includes("SELECT tire_iq_articles.*")) return { rows: [articleRow] };
    if (sql.startsWith("SELECT pack FROM cms_change_sets")) return { rows: pack ? [{ pack }] : [] };
    if (sql.startsWith("INSERT INTO cms_change_sets")) pack = JSON.parse(String(params[1]));
    if (sql.startsWith("SELECT collection, doc_id FROM cms_drafts")) {
      return { rows: overlay ? [{ collection: "materials", doc_id: "article-4" }] : [] };
    }
    if (sql.startsWith("SELECT draft FROM cms_drafts")) return { rows: overlay ? [{ draft: overlay }] : [] };
    if (sql.startsWith("INSERT INTO cms_drafts")) overlay = JSON.parse(String(params[2]));
    if (sql.startsWith("DELETE FROM cms_drafts")) overlay = undefined;
    if (/^(INSERT INTO|UPDATE) tire_iq_categories/.test(sql)) return { rows: returning };
    return { rows: [] };
  });
}

beforeEach(() => {
  vi.stubEnv("DATABASE_URI", "postgres://test.invalid/bizon");
  stubRows();
});

afterEach(() => {
  vi.unstubAllEnvs();
  query.mockReset();
});

describe("Tire IQ category SEO", () => {
  it("accepts both fields on creation and returns the normalized draft", async () => {
    stubRows({ returning: [{ ...categoryRow, status: "draft" }] });
    const created = await createPostgresAdminClient(editor).createTireIqCategory({
      name: category.name, slug: category.slug, sortOrder: 2, seoTitle: " Заголовок ", seoDescription: " Описание ",
    });
    expect(query).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO tire_iq_categories"), ["Уход", "care", 2, "Заголовок", "Описание"]);
    expect(created).toMatchObject({ ...category, ...published, status: "draft" });
  });

  it("merges an old overlay in database key order without reporting a false edit", async () => {
    stubRows({ overlay: { id: "3", slug: "care", name: "Уход", sortOrder: 2 } });
    expect(await client.listTireIqCategories()).toEqual([{ ...category, ...published, status: "on_site", hasUnpublishedDraft: false }]);
  });

  it("keeps omitted draft values, clears explicit blanks and writes only the overlay until approval", async () => {
    stubRows({ overlay: { ...category, seoTitle: "Черновик" } });
    const saved = await createPostgresAdminClient(editor).saveTireIqCategory("3", { ...category, status: "on_site", seoDescription: "  " });
    expect(saved).toMatchObject({ seoTitle: "Черновик", seoDescription: "", hasUnpublishedDraft: true });
    expect(query).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO cms_drafts"), ["tire-iq-categories", "3", expect.any(String)]);
    expect(query).not.toHaveBeenCalledWith(expect.stringContaining("UPDATE tire_iq_categories"), expect.anything());
    expect(await client.listTireIqCategories()).toEqual([saved]);
    await client.publishTireIqCategory("3");
    expect(query).toHaveBeenCalledWith(expect.stringContaining("UPDATE tire_iq_categories"), [3, "Уход", "care", 2, "Черновик", ""]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("DELETE FROM cms_drafts"), ["tire-iq-categories", "3"]);
  });

  it("returns saved search values on hide", async () => {
    stubRows({ overlay: { ...category, seoTitle: "Черновик" }, returning: [{ ...categoryRow, status: "archived" }] });
    expect(await client.hideTireIqCategory("3")).toMatchObject({ seoTitle: "Черновик", seoDescription: "Описание", status: "hidden" });
  });

  it("removes an obsolete overlay after saving a hidden category, in the same transaction", async () => {
    stubRows({ status: "archived", overlay: { ...category, seoTitle: "Старый" }, returning: [{ ...categoryRow, status: "archived" }] });
    const saved = await client.saveTireIqCategory("3", { ...category, status: "hidden", seoTitle: " Заголовок " });
    expect(saved).toMatchObject({ ...published, status: "hidden", hasUnpublishedDraft: false });
    expect(query).toHaveBeenCalledWith(expect.stringContaining("UPDATE tire_iq_categories"), [3, "Уход", "care", 2, "Заголовок", "Описание"]);
    const writes = query.mock.calls.map(([sql]) => sql).filter((sql) => !sql.startsWith("SELECT"));
    expect(writes).toEqual(["BEGIN", expect.stringContaining("UPDATE tire_iq_categories"), expect.stringContaining("DELETE FROM cms_drafts"), "COMMIT"]);
    await client.publishTireIqCategory("3");
    expect(query).toHaveBeenCalledWith(expect.stringContaining("status='published'"), [3, "Уход", "care", 2, "Заголовок", "Описание"]);
  });

  it("does not remove a hidden overlay when the row was not updated", async () => {
    stubRows({ status: "archived", overlay: { ...category, seoTitle: "Старый" }, returning: [] });
    await expect(client.saveTireIqCategory("3", { ...category, status: "hidden", seoTitle: "Новый" })).rejects.toThrow("not_found");
    expect(query).not.toHaveBeenCalledWith(expect.stringContaining("DELETE FROM cms_drafts"), expect.anything());
    expect(query).toHaveBeenLastCalledWith("ROLLBACK");
  });

  it("does not copy a malformed overlay into a hidden row when an older editor omits SEO", async () => {
    stubRows({ status: "archived", overlay: { ...category, seoDescription: 5 } });
    await expect(client.saveTireIqCategory("3", { ...category, status: "hidden" })).rejects.toThrow("publish_blocked");
    expect(query).not.toHaveBeenCalledWith(expect.stringContaining("UPDATE tire_iq_categories"), expect.anything());
    expect(query).toHaveBeenLastCalledWith("ROLLBACK");
  });
});

describe("Tire IQ article SEO", () => {
  it("retains unpublished values for an old client and keeps the published snapshot separate", async () => {
    stubRows({ overlay: { seoTitle: "Черновик" } });
    const { draft } = await client.getMaterial("article-4");
    const { seoTitle, seoDescription, ...legacy } = draft;
    const response = await dispatchAdminCall({ method: "saveMaterial", args: ["article-4", legacy, draft] }, editor, "legacy");
    expect(response.body.result).toMatchObject({
      savedDraft: { seoTitle: "Черновик", seoDescription: "Описание" },
      publishedSnapshot: published,
    });
    expect(query).not.toHaveBeenCalledWith(expect.stringContaining("UPDATE tire_iq_articles"), expect.anything());
  });

  it("records labeled SEO-only changes and publishes them on pack approval", async () => {
    const { draft } = await client.getMaterial("article-4");
    const next = { ...draft, seoTitle: " Новая версия ", seoDescription: " " };
    const response = await dispatchAdminCall({ method: "saveMaterial", args: ["article-4", next, draft] }, editor, "diff");
    expect(response.body.result).toMatchObject({ savedDraft: { seoTitle: "Новая версия", seoDescription: "" } });
    const [pack] = await client.listChangeSets();
    const changes = pack.entries[0].fieldChanges;
    expect(changes).toHaveLength(2);
    expect(changes).toEqual(expect.arrayContaining([
      expect.objectContaining({ location: expect.objectContaining({ tab: "Для поиска", field: "Заголовок в поиске" }) }),
      expect.objectContaining({ location: expect.objectContaining({ tab: "Для поиска", field: "Описание в поиске" }) }),
    ]));
    await createPostgresAdminClient(editor).submitChangeSet(pack.id);
    expect(query).not.toHaveBeenCalledWith(expect.stringContaining("UPDATE tire_iq_articles"), expect.anything());
    const approved = await client.publishChangeSet(pack.id);
    expect(approved.status).toBe("published");
    const update = query.mock.calls.find(([sql]) => sql.startsWith("UPDATE tire_iq_articles"));
    expect(update?.[1].slice(10)).toEqual([3, "Новая версия", ""]);
  });

  it("rejects stale restore requests and restores the published SEO for the current draft", async () => {
    stubRows({ overlay: { seoTitle: "Черновик" } });
    const [version] = await client.listPublicationDrafts();
    stubRows({ overlay: { seoTitle: "Новая версия" } });
    await expect(client.restoreSavedDrafts([version])).rejects.toThrow("conflict");
    expect(query).not.toHaveBeenCalledWith(expect.stringContaining("DELETE FROM cms_drafts"), expect.anything());
    await client.restoreSavedDrafts(await client.listPublicationDrafts());
    expect((await client.getMaterial("article-4")).draft).toMatchObject(published);
  });

  it("checks the full previous version before validating new values or writing", async () => {
    const { draft } = await client.getMaterial("article-4");
    const response = await dispatchAdminCall({
      method: "saveMaterial", args: ["article-4", { ...draft, seoTitle: null }, { ...draft, seoTitle: "Устарело" }],
    }, editor, "stale");
    expect(response).toMatchObject({ status: 409, body: { code: "conflict" } });
    expect(query).not.toHaveBeenCalledWith(expect.stringContaining("INSERT INTO cms_drafts"), expect.anything());
  });

  it("publishes both search fields with the article and its category", async () => {
    stubRows({ overlay: { seoDescription: " Новое описание " } });
    await client.publishMaterial("article-4");
    const update = query.mock.calls.find(([sql]) => sql.startsWith("UPDATE tire_iq_articles"));
    expect(update?.[1].slice(10)).toEqual([3, "Заголовок", "Новое описание"]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("DELETE FROM cms_drafts"), ["materials", "article-4"]);
  });

  it("does not publish an article in an unpublished category", async () => {
    stubRows({ status: "draft" });
    await expect(client.publishMaterial("article-4")).rejects.toThrow("publish_blocked");
    expect(query).not.toHaveBeenCalledWith(expect.stringContaining("UPDATE tire_iq_articles"), expect.anything());
  });
});

describe("Tire IQ admin boundary", () => {
  it.each(["createTireIqCategory", "saveTireIqCategory", "saveMaterial"])(
    "rejects non-string fields before writing in %s",
    async (method) => {
      const { draft } = await client.getMaterial("article-4");
      const invalid = { ...category, seoDescription: false };
      const args = method === "saveMaterial" ? ["article-4", { ...draft, seoTitle: 8 }, draft]
        : method === "saveTireIqCategory" ? ["3", invalid] : [invalid];
      const response = await dispatchAdminCall({ method, args }, editor, "invalid");
      expect(response).toMatchObject({ status: 400, body: { code: "publish_blocked" } });
      expect(query.mock.calls.some(([sql]) => /^(INSERT|UPDATE|DELETE)/.test(sql))).toBe(false);
      expect(query).toHaveBeenLastCalledWith("ROLLBACK");
    },
  );

  it.each([["publishMaterial", "article-4"], ["publishTireIqCategory", "3"]])(
    "rejects malformed persisted fields before %s",
    async (method, id) => {
      stubRows({ overlay: { ...category, seoTitle: null } });
      const response = await dispatchAdminCall({ method, args: [id] }, admin, "invalid");
      expect(response).toMatchObject({ status: 400, body: { code: "publish_blocked" } });
      expect(query).not.toHaveBeenCalledWith(expect.stringContaining("UPDATE tire_iq_"), expect.anything());
      expect(query).toHaveBeenLastCalledWith("ROLLBACK");
    },
  );

  it.each([
    ["createTireIqCategory", [category], []],
    ["saveTireIqCategory", ["3", category], []],
    ["publishTireIqCategory", ["3"], editor.capabilities],
    ["hideTireIqCategory", ["3"], editor.capabilities],
    ["publishMaterial", ["article-4"], editor.capabilities],
  ] as const)("denies %s without the necessary role or capability", async (method, args, capabilities) => {
    const response = await dispatchAdminCall({ method, args: [...args] }, { ...editor, capabilities: [...capabilities] }, "denied");
    expect(response).toMatchObject({ status: 403, body: { code: "forbidden" } });
    expect(query.mock.calls.map(([sql]) => sql)).toEqual(["BEGIN", "ROLLBACK"]);
  });
});
