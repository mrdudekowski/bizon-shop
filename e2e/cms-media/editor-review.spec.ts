import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { loadCmsMediaE2EEnvironment, readCmsMediaE2EConfig } from "../../scripts/e2e/cms-media/environment";

const config = readCmsMediaE2EConfig(loadCmsMediaE2EEnvironment());

async function call<T>(page: Page, method: string, args: unknown[] = []): Promise<T> {
  const response = await page.request.post(config.apiUrl + "/v1/admin", { data: { method, args } });
  const body = await response.json();
  if (!response.ok() || !body.ok) throw new Error(method + " failed " + response.status() + " " + body.code);
  return body.result;
}

async function login(page: Page, login: string, password: string) {
  await page.route("**/*", route => {
    const { origin } = new URL(route.request().url());
    return [config.cmsUrl, config.apiUrl, config.s3Endpoint].includes(origin)
      ? route.continue() : route.abort("blockedbyclient");
  });
  await page.goto(config.cmsUrl + "/pages/editor/?key=about", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Логин").fill(login);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page.getByLabel("Заголовок страницы в поиске")).toBeVisible();
}

test("editor revises a returned page and administrator publishes only the approved version", async ({ browser, page: admin }) => {
  test.skip(!/^bizon_roles_e2e_\w+$/.test(config.databaseName),
    "Needs a disposable bizon_roles_e2e_* clone. Drop the clone after the test to remove the editor and review history.");
  const editor = await browser.newPage();
  const id = randomUUID().slice(0, 8);
  const loginName = "review-" + id + "@local.test";
  const password = randomUUID() + "Aa1!";
  const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
  const readTitle = async () => {
    const response = await admin.request.get(config.apiUrl + "/v1/pages/about");
    expect(response.status()).toBe(200);
    return (await response.json()).seoTitle;
  };
  const revision = async () => {
    const response = await admin.request.get(config.apiUrl + "/v1/content/revision");
    expect(response.status()).toBe(200);
    return (await response.json()).revision;
  };
  try {
    await login(admin, config.adminLogin, config.adminPassword);
    const initial = await readTitle();
    const before = await revision();
    expect(before).toMatch(/^sha256:/);
    await call(admin, "createUser", [{ login: loginName, password, role: "editor", capabilities: ["edit_site_pages"] }]);
    await login(editor, loginName, password);
    await expect(button(editor, "Опубликовать")).toHaveCount(0);
    const title = editor.getByLabel("Заголовок страницы в поиске");
    for (const attempt of [1, 2]) {
      const value = "Редакция " + attempt + " " + id;
      await title.fill(value);
      await button(editor, "Сохранить").click();
      await expect(button(editor, "Отправить на одобрение")).toBeEnabled();
      await editor.reload();
      await expect(title).toHaveValue(value);
      await button(editor, "Отправить на одобрение").click();
      await expect(editor.getByText("На одобрении", { exact: true })).toBeVisible();
      expect(await readTitle()).toBe(initial);
      expect(await revision()).toBe(before);
      const packs = await call<Array<{ id: string; authorLogin: string; status: string }>>(admin, "listChangeSets");
      const pack = packs.find(item => item.authorLogin === loginName && item.status === "pending_review");
      if (!pack) throw new Error("Submitted package missing from review queue");
      const denied = await editor.request.post(config.apiUrl + "/v1/admin", {
        data: { method: "publishChangeSet", args: [pack.id] },
      });
      expect(denied.status()).toBe(403);
      await admin.goto(config.cmsUrl + "/publications/editor/?id=" + encodeURIComponent(pack.id));
      await expect(admin.getByText(value, { exact: false }).first()).toBeVisible();
      const action = attempt === 1 ? "Вернуть" : "Опубликовать";
      await button(admin, action).click();
      const dialog = admin.getByRole("dialog");
      if (attempt === 1) await dialog.getByLabel("Комментарий").fill("Уточните заголовок " + id);
      await dialog.getByRole("button", { name: action, exact: true }).click();
      if (attempt === 1) {
        await expect(admin.getByText("Пакет вернули на доработку.")).toBeVisible();
        await editor.reload();
        await expect(editor.getByText("Вернули на доработку", { exact: true })).toBeVisible();
        await editor.getByText("Подробности", { exact: true }).click();
        await expect(editor.getByText("Причина возврата: Уточните заголовок " + id)).toBeVisible();
        expect(await readTitle()).toBe(initial);
      } else {
        await expect(admin.getByText("Пакет опубликован в CMS. Обновление сайта ещё не проверено.")).toBeVisible();
        expect(await readTitle()).toBe(value);
        expect(await revision()).not.toBe(before);
      }
    }
  } finally {
    await editor.close();
  }
});
