import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  createCmsMediaPublicBuildEnv, loadCmsMediaE2EEnvironment, readCmsMediaE2EConfig,
} from "../../scripts/e2e/cms-media/environment";

const root = process.cwd();
const env = loadCmsMediaE2EEnvironment(root);
export const config = readCmsMediaE2EConfig(env);
const buildEnv = createCmsMediaPublicBuildEnv(env, config);
const origin = buildEnv.NEXT_PUBLIC_SITE_URL;
const out = path.join(root, "out");

type Seo = { slug: string; seoTitle: string; seoDescription?: string };
type Category = Seo & { name: string };
type Article = Seo & { title: string; excerpt: string; categorySlug: string };
type Content = { tireIqCategories: Category[]; articles: Article[] };

async function installLocalOnlyNetworkFence(context: BrowserContext, site = config.cmsUrl) {
  const allowed = new Set([site, config.apiUrl, config.s3Endpoint]);
  await context.route("**/*", route => allowed.has(new URL(route.request().url()).origin)
    ? route.continue() : route.abort("blockedbyclient"));
}

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".txt": "text/x-component", ".js": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif",
};

// Chromium needs a document served over loopback HTTP to allow the real API refresh.
async function withExportServer(verify: () => Promise<void>) {
  const site = new URL(config.publicSiteUrl);
  if (site.protocol !== "http:" || site.hostname !== "127.0.0.1" || !site.port || site.origin !== config.publicSiteUrl) {
    throw new Error("Expected an explicit loopback HTTP origin for the SEO export");
  }
  const directory = await realpath(out);
  const server = createServer(async (request, response) => {
    if (request.headers.host !== site.host || !["GET", "HEAD"].includes(request.method)) {
      response.writeHead(403).end();
      return;
    }
    try {
      const pathname = decodeURIComponent(new URL(request.url, site).pathname);
      const candidate = path.resolve(directory, "." + pathname + (pathname.endsWith("/") ? "index.html" : ""));
      if (!candidate.startsWith(directory + path.sep) || !(await realpath(candidate)).startsWith(directory + path.sep)) {
        response.writeHead(403).end();
        return;
      }
      const body = await readFile(candidate);
      response.writeHead(200, { "Content-Type": contentTypes[path.extname(candidate)] ?? "application/octet-stream" });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  server.listen(Number(site.port), site.hostname);
  await once(server, "listening");
  try {
    await verify();
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
}

async function get<T>(page: Page, endpoint: string): Promise<T> {
  const response = await page.request.get(config.apiUrl + endpoint, { maxRedirects: 0 });
  expect(response.status(), endpoint).toBe(200);
  return response.json();
}

export async function login(page: Page) {
  await installLocalOnlyNetworkFence(page.context());
  expect(await get(page, "/ready")).toMatchObject({ ok: true });
  await page.goto(config.cmsUrl + "/materials/category/editor/");
  await page.getByLabel("Логин").fill(config.adminLogin);
  await page.getByLabel("Пароль").fill(config.adminPassword);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page.getByLabel("Заголовок страницы в поиске")).toBeVisible();
  expect(await get(page, "/v1/admin/auth/session")).toMatchObject({
    ok: true, result: { role: "admin", login: config.adminLogin },
  });
}

export async function call<T>(page: Page, method: string, ...args: unknown[]): Promise<T> {
  const response = await page.request.post(config.apiUrl + "/v1/admin", { data: { method, args }, maxRedirects: 0 });
  const body = await response.json();
  if (response.status() !== 200 || !body.ok) throw new Error(method + " failed " + response.status() + " " + body.code);
  const header = response.headers()["x-bizon-content-revision"];
  if (header) expect(header).toBe(await currentRevision(page));
  return body.result;
}

export async function editSeo(page: Page, editor: string, seo: { seoTitle: string; seoDescription: string }) {
  await page.goto(config.cmsUrl + editor);
  const title = page.getByLabel("Заголовок страницы в поиске");
  const description = page.getByLabel("Описание страницы в поиске");
  if (seo.seoDescription) await title.fill(seo.seoTitle);
  else await expect(title).toHaveValue(seo.seoTitle);
  await description.fill(seo.seoDescription);
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  const saved = editor.includes("/category/") ? "Категория сохранена." : "Черновик сохранён";
  await expect(page.getByText(saved, { exact: true })).toBeVisible();
  await page.reload();
  await expect(title).toHaveValue(seo.seoTitle);
  await expect(description).toHaveValue(seo.seoDescription);
}

export async function currentRevision(page: Page) {
  const { revision } = await get<{ revision: string }>(page, "/v1/content/revision");
  expect(revision).toMatch(/^sha256:[0-9a-f]{64}$/);
  return revision;
}

export async function publish(page: Page, method: string, id: string, previous: string) {
  await call(page, method, id);
  const revision = await currentRevision(page);
  expect(revision).not.toBe(previous);
  return revision;
}

export async function snapshot(page: Page, revision: string) {
  expect(await currentRevision(page)).toBe(revision);
  const data = await get<{ revision: string; content: Content }>(page, "/v1/content/snapshot");
  expect(data.revision).toBe(revision);
  return data.content;
}

function expectPublished(actual: Seo, expected: Seo) {
  const { seoDescription, ...fields } = expected;
  expect(actual).toMatchObject(fields);
  expect(actual.seoDescription).toBe(seoDescription);
}

function checkContent(content: Content, category: Category, article: Article) {
  expectPublished(content.tireIqCategories.find(item => item.slug === category.slug), category);
  expectPublished(content.articles.find(item => item.slug === article.slug), article);
}

export async function readPublished(page: Page, revision: string, category: Category, article: Article) {
  checkContent(await snapshot(page, revision), category, article);
  const categories = await get<Category[]>(page, "/v1/tire-iq/categories");
  expectPublished(categories.find(item => item.slug === category.slug), category);
  expectPublished(await get<Article>(page, "/v1/articles/" + article.slug), article);
  expectPublished(await get<Article>(page, "/v1/tire-iq/categories/" + category.slug + "/articles/" + article.slug), article);
}

function runPublicBuild() {
  execFileSync(process.execPath, ["scripts/buildWithContentRevision.js"], {
    // Both previous-release readers reject HTTP. A blank PUBLIC_SITE_URL would
    // let the snapshot fallback try the HTTPS fixture host on an empty API response.
    env: { ...buildEnv, PUBLIC_SITE_URL: config.publicSiteUrl, NEXT_TELEMETRY_DISABLED: "1" },
    cwd: root, timeout: 240_000, windowsHide: true, stdio: "inherit",
  });
}

type ExpectedPage = {
  path: string; canonical: string; title: string; description: string; h1: string; ogImage: string;
};

async function checkPage(page: Page, row: ExpectedPage, article?: Article) {
  await expect(page).toHaveURL(config.publicSiteUrl + row.path);
  await expect(page).toHaveTitle(row.title);
  expect(await page.locator("head title").textContent()).toBe(row.title);
  await expect(page.locator("h1")).toHaveText(row.h1);
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute("href", row.canonical);
  for (const [key, value] of Object.entries({
    description: row.description, "og:title": row.title, "og:description": row.description,
    "og:url": row.canonical, "og:image": row.ogImage, "twitter:card": "summary_large_image",
    "twitter:title": row.title, "twitter:description": row.description, "twitter:image": row.ogImage,
  })) {
    const attribute = key.startsWith("og:") ? "property" : "name";
    await expect(page.locator('head meta[' + attribute + '="' + key + '"]')).toHaveAttribute("content", value);
  }
  const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
  const data = scripts.map(text => JSON.parse(text));
  expect(data).toContainEqual(expect.objectContaining({ "@type": "Organization", url: origin + "/" }));
  if (article) {
    expect(data).toContainEqual(expect.objectContaining({
      "@type": "Article", headline: row.h1, mainEntityOfPage: row.canonical, description: article.excerpt,
    }));
    expect(data).toContainEqual(expect.objectContaining({
      "@type": "BreadcrumbList", itemListElement: expect.arrayContaining([
        expect.objectContaining({ item: row.canonical, name: row.h1 }),
      ]),
    }));
  }
}

async function verifyBrowser(browser: Browser, categoryRow: ExpectedPage, articleRow: ExpectedPage, article: Article) {
  for (const javaScriptEnabled of [false, true]) {
    const context = await browser.newContext({ javaScriptEnabled, serviceWorkers: "block" });
    try {
      await installLocalOnlyNetworkFence(context, config.publicSiteUrl);
      const page = await context.newPage();
      const open = async (route: string) => {
        const response = await page.goto(config.publicSiteUrl + route);
        expect(response?.status(), route).toBe(200);
      };
      const withRefresh = async (navigate: () => Promise<void>) => {
        const [response] = await Promise.all([
          page.waitForResponse(config.apiUrl + "/v1/articles/" + article.slug, { timeout: 30_000 }),
          navigate(),
        ]);
        expect(response.status()).toBe(200);
        expectPublished(await response.json(), article);
      };
      if (javaScriptEnabled) await withRefresh(() => open(articleRow.path));
      else await open(articleRow.path);
      await checkPage(page, articleRow, article);
      await open(categoryRow.path);
      await checkPage(page, categoryRow);
      if (javaScriptEnabled) {
        const heading = page.getByRole("heading", { level: 2, name: article.title, exact: true });
        await withRefresh(() => heading.getByRole("link").click({ timeout: 15_000 }));
        await checkPage(page, articleRow, article);
      }
    } finally {
      await context.close();
    }
  }
}

export async function checkExport(browser: Browser, page: Page, revision: string, category: Category, article: Article) {
  runPublicBuild();
  expect(await currentRevision(page)).toBe(revision);
  const json = async (file: string) => JSON.parse(await readFile(path.join(out, file), "utf8"));
  const marker = await json("content-revision.json");
  const exported = await json("content-snapshot.json");
  expect(marker.revision).toBe(revision);
  expect((await json("media-manifest.json")).revision).toBe(revision);
  expect(exported.revision).toBe(revision);
  checkContent(exported.content, category, article);

  const categoryPath = "/tire-iq/" + category.slug + "/";
  const articlePath = categoryPath + article.slug + "/";
  const ogImage = origin + "/brand/logo%2Btext.png";
  const categoryRow = {
    path: categoryPath, canonical: origin + categoryPath, title: category.seoTitle + " | Bizon Tires",
    description: category.seoDescription ?? category.name, h1: category.name, ogImage,
  };
  const articleRow = {
    path: articlePath, canonical: origin + articlePath, title: article.seoTitle,
    description: article.seoDescription ?? article.excerpt, h1: article.title, ogImage,
  };
  const sitemap = await readFile(path.join(out, "sitemap.xml"), "utf8");
  const urls = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), match => match[1]);
  expect(urls).toEqual(expect.arrayContaining([categoryRow.canonical, articleRow.canonical]));
  expect(urls).not.toContain(origin + "/tire-iq/" + article.slug + "/");
  await withExportServer(() => verifyBrowser(browser, categoryRow, articleRow, article));

  const report = await json("seo-report.json");
  expect(marker.builtAt).toEqual(expect.any(String));
  expect(report).toMatchObject({ schema: 1, revision, builtAt: marker.builtAt, confirmedByApi: true });
  expect(report.rows.map((row: ExpectedPage) => row.canonical).sort()).toEqual(urls.sort());
  for (const { path: route, canonical, title, description, ogImage: image } of [categoryRow, articleRow]) {
    expect(report.rows).toContainEqual(expect.objectContaining({ path: route, canonical, title, description, ogImage: image }));
  }
}
