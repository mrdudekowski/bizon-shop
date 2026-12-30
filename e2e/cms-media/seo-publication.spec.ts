import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { ArticleDraft, EntityRecord, SeoRow, TireIqCategoryDraft } from "../../backend-app/src/admin/domain/types";
import { preserveCmsMediaBuildOutput } from "../../scripts/e2e/cms-media/outputBackup";
import {
  call, checkExport, config, currentRevision, editSeo, login, publish, readPublished, snapshot,
} from "./seoHelpers";

test.use({ serviceWorkers: "block" });

test("Tire IQ publishes separate category and article SEO, then falls back only for cleared descriptions", async ({ page, browser }) => {
  test.skip(!/^bizon_roles_e2e_\w+$/.test(config.databaseName),
    "Requires the disposable bizon_roles_e2e_* clone described in scripts/e2e/cms-media/README.md.");
  test.setTimeout(720_000);
  const token = randomUUID().slice(0, 8);
  const category = { name: "Уход " + token, slug: "care-" + token };
  const article = { title: "Проверка шин " + token, slug: "check-" + token, excerpt: "Анонс " + token };
  const categorySeo = { seoTitle: "Раздел " + token, seoDescription: "Описание раздела " + token };
  const articleSeo = { seoTitle: "Статья " + token + " | Bizon Tires", seoDescription: "Описание статьи " + token };
  const cleanup: Array<() => Promise<unknown>> = [];
  let failed = false;
  try {
    await login(page);
    cleanup.push(async () => {
      const logout = await page.request.post(config.apiUrl + "/v1/admin/auth/logout", { maxRedirects: 0 });
      expect(logout.status()).toBe(200);
    });
    const original = await currentRevision(page);
    const categoryId = (await call<TireIqCategoryDraft>(page, "createTireIqCategory", category)).id;
    cleanup.push(async () => {
      await call(page, "hideTireIqCategory", categoryId);
      await call(page, "deleteTireIqCategory", categoryId);
    });
    const categoryEditor = "/materials/category/editor/?id=" + encodeURIComponent(categoryId);
    await editSeo(page, categoryEditor, categorySeo);
    const created = await call<EntityRecord<ArticleDraft>>(page, "createMaterial", {
      title: article.title, kind: "article", categoryId,
    });
    const articleId = created.id;
    cleanup.push(async () => {
      await call(page, "unpublishDocument", "material", articleId);
      await call(page, "deleteMaterial", articleId);
    });
    const articleEditor = "/materials/editor/?id=" + encodeURIComponent(articleId);
    await call(page, "saveMaterial", articleId, {
      ...created.draft, ...article,
      body: { version: 1, blocks: [{ type: "paragraph", text: "Текст статьи " + token }] },
    }, created.savedDraft);
    await editSeo(page, articleEditor, articleSeo);

    await test.step("A draft category blocks article publication without changing the public snapshot", async () => {
      const denied = await page.request.post(config.apiUrl + "/v1/admin", {
        data: { method: "publishMaterial", args: [articleId] }, maxRedirects: 0,
      });
      expect(denied.status()).toBe(400);
      expect(await denied.json()).toMatchObject({ ok: false, code: "publish_blocked" });
      const content = await snapshot(page, original);
      expect(content.tireIqCategories.some(item => item.slug === category.slug)).toBe(false);
      expect(content.articles.some(item => item.slug === article.slug)).toBe(false);
    });

    const categoryRevision = await publish(page, "publishTireIqCategory", categoryId, original);
    const categoryOnly = await snapshot(page, categoryRevision);
    expect(categoryOnly.tireIqCategories.find(item => item.slug === category.slug)).toMatchObject({ ...category, ...categorySeo });
    expect(categoryOnly.articles.some(item => item.slug === article.slug)).toBe(false);
    const published = await publish(page, "publishMaterial", articleId, categoryRevision);
    const visibleCategory = { ...category, ...categorySeo };
    const visibleArticle = { ...article, ...articleSeo, categorySlug: category.slug };
    await readPublished(page, published, visibleCategory, visibleArticle);

    cleanup.push(await preserveCmsMediaBuildOutput(process.cwd()));
    await test.step("Check both custom descriptions against the actual export", () =>
      checkExport(browser, page, published, visibleCategory, visibleArticle));

    await editSeo(page, categoryEditor, { ...categorySeo, seoDescription: "" });
    await editSeo(page, articleEditor, { ...articleSeo, seoDescription: "" });
    // An older client omitting the title must preserve the freshly reloaded draft.
    const current = await call<EntityRecord<ArticleDraft>>(page, "getMaterial", articleId);
    const legacy = { ...current.draft };
    delete legacy.seoTitle;
    await call(page, "saveMaterial", articleId, legacy, current.savedDraft);
    const overview = await call<SeoRow[]>(page, "getSeoOverview");
    for (const [collection, id, seo] of [
      ["materials", articleId, articleSeo], ["tire-iq-categories", categoryId, categorySeo],
    ] as const) {
      expect(overview.find(row => row.collection === collection && row.id === id)).toMatchObject({
        saved: { ...seo, seoDescription: "" }, published: seo, hasUnpublishedSeo: true,
      });
    }
    await readPublished(page, published, visibleCategory, visibleArticle);
    const categoryCleared = await publish(page, "publishTireIqCategory", categoryId, published);
    const clearedCategory = { ...visibleCategory, seoDescription: undefined };
    await readPublished(page, categoryCleared, clearedCategory, visibleArticle);
    const cleared = await publish(page, "publishMaterial", articleId, categoryCleared);
    const clearedArticle = { ...visibleArticle, seoDescription: undefined };
    await readPublished(page, cleared, clearedCategory, clearedArticle);
    await test.step("Check category name and article excerpt as independent description fallbacks", () =>
      checkExport(browser, page, cleared, clearedCategory, clearedArticle));
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    // Restore outputs before deleting the article, its parent category and the session.
    // Keep the original test failure visible even if one of the cleanup steps fails.
    const errors: unknown[] = [];
    for (const action of cleanup.reverse()) {
      try { await action(); } catch (error) { errors.push(error); }
    }
    if (errors.length) {
      console.error("SEO publication cleanup failed", errors);
      if (!failed) throw errors[0];
    }
  }
});
