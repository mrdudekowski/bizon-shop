// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdminClientError } from "@/admin/client/errors";
import type { AdminSession, SeoCollection, SeoReport, SeoRow } from "@/admin/domain/types";
import { AdminShell } from "@/admin/shell/AdminShell";
import { SeoOverview } from "./SeoOverview";

const client = vi.hoisted(() => ({
  getSession: vi.fn(), getSeoOverview: vi.fn(), getSeoBuildReport: vi.fn(), login: vi.fn(), logout: vi.fn(),
  retrySiteDeploy: vi.fn(),
  countNewRequests: vi.fn(), storageNotice: vi.fn(),
}));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => client }));
vi.mock("next/navigation", () => ({ usePathname: () => "/seo/", useRouter: () => ({}) }));
const admin: AdminSession = { role: "admin", login: "admin", capabilities: [] };
const editor: AdminSession = { role: "editor", login: "editor", capabilities: [] };
const report: SeoReport = {
  schema: 1, revision: `sha256:${"a".repeat(64)}`, builtAt: "2026-12-29T10:00:00Z", confirmedByApi: true,
  rows: [
    { path: "/", title: "Шины", description: "Наш каталог", canonical: "https://site.test/", robots: "", ogImage: null },
    { path: "/tires/", title: "Шины | Bizon Tires", description: "НАШ  КАТАЛОГ", canonical: "https://site.test/tires/",
      robots: "index,follow", ogImage: "https://site.test/logo.png" },
  ],
};

function row(collection: SeoCollection, id: string, name: string, title = ""): SeoRow {
  const saved = { seoTitle: title, seoDescription: "" };
  return { collection, id, name, saved, status: "on_site", published: saved, hasUnpublishedSeo: false };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  client.getSession.mockResolvedValue(admin);
  client.countNewRequests.mockResolvedValue(0);
  client.storageNotice.mockResolvedValue(null);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetAllMocks(); });

it("links all nine collections to the selected editor and distinguishes automatic fields from HTML", async () => {
  // Vitest does not inject the CMS's next.config.mjs trailingSlash setting into next/link.
  vi.stubEnv("__NEXT_TRAILING_SLASH", "true");
  const routes: [SeoCollection, string, string, string][] = [
    ["pages", "warranty", "Гарантия и возврат", "/pages/editor/?key=warranty"],
    ["materials", "article-7", "Статья", "/materials/editor/?id=article-7"],
    ["tire-iq-categories", "1", "Категория Tire IQ", "/materials/category/editor/?id=1"],
    ["tire-directions", "dir-1", "Направление", "/tires/directions/editor/?id=dir-1"],
    ["tire-models", "2", "Шина", "/tires/editor/?id=2"],
    ["wheel-types", "3", "Тип диска", "/wheels/types/editor/?id=3"],
    ["wheel-models", "4", "Диск", "/wheels/editor/?id=4"],
    ["shop-categories", "5", "Категория Shop", "/shop/category-editor/?id=5"],
    ["shop-products", "6", "Товар", "/shop/product-editor/?id=6"],
  ];
  client.getSeoOverview.mockResolvedValue(routes.map(([collection, id, name]) => row(collection, id, name)));
  render(<SeoOverview />);
  await screen.findByRole("link", { name: "Статья" });
  for (const [, , name, href] of routes) expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(href);
  expect(screen.getAllByText("Автоматически")).toHaveLength(18);
  expect(screen.getByRole("tab", { name: "Данные CMS", selected: true })).toBeTruthy();
  expect(client.getSeoBuildReport).not.toHaveBeenCalled();
});

it("loads verified HTML only on demand and compares final values without CMS formatting or inferred editor links", async () => {
  client.getSeoOverview.mockResolvedValue([row("pages", "home", "Главная", "Шины")]);
  client.getSeoBuildReport.mockResolvedValueOnce({ status: "matches", report })
    .mockResolvedValueOnce({ status: "matches", report: { ...report, confirmedByApi: false } });
  render(<SeoOverview />);
  const cms = await screen.findByRole("tab", { name: "Данные CMS", selected: true });
  expect(client.getSeoBuildReport).not.toHaveBeenCalled();
  fireEvent.keyDown(cms, { key: "ArrowRight" });
  expect(document.activeElement).toBe(screen.getByRole("tab", { name: "HTML сборки", selected: true }));
  const panel = within(screen.getByRole("tabpanel", { name: "HTML сборки" }));
  await panel.findByRole("link", { name: "/tires/" });
  expect(panel.getAllByRole("link").map(link => link.getAttribute("href"))).toEqual(report.rows.map(item => item.canonical));
  expect(screen.queryByRole("link", { name: "Главная" })).toBeNull();
  expect(panel.getByText(/aaaaaaaaaaaa/).textContent).not.toContain(report.revision);
  expect(panel.getByText(new Date(report.builtAt).toLocaleString("ru-RU")).getAttribute("datetime")).toBe(report.builtAt);
  for (const item of report.rows) {
    expect(panel.getByText(item.canonical)).toBeTruthy();
    expect(panel.getByText(item.title)).toBeTruthy();
  }
  expect(panel.getByText("Наш каталог")).toBeTruthy();
  expect(panel.getByText("https://site.test/logo.png")).toBeTruthy();
  expect(panel.getByText("index,follow")).toBeTruthy();
  expect(panel.getAllByText("Дубль описания")).toHaveLength(2);
  expect(panel.queryByText("Дубль заголовка")).toBeNull();
  expect(panel.queryByText("Использован прошлый снимок")).toBeNull();
  expect(client.getSeoBuildReport).toHaveBeenCalledOnce();
  fireEvent.click(panel.getByRole("button", { name: "Обновить" }));
  expect(await panel.findByText("Использован прошлый снимок")).toBeTruthy();
  expect(client.getSeoBuildReport).toHaveBeenCalledTimes(2);
  expect(client.getSeoOverview).toHaveBeenCalledOnce();
});

it("shows a product CDN image URL only as text without fetching, embedding or linking to it", async () => {
  const product = { ...report.rows[1], ogImage: "https://cdn.test/tyre.png" };
  client.getSeoOverview.mockResolvedValue([]);
  client.getSeoBuildReport.mockResolvedValue({ status: "matches", report: { ...report, rows: [product] } });
  render(<SeoOverview />);
  fireEvent.click(await screen.findByRole("tab", { name: "HTML сборки" }));
  const panel = screen.getByRole("tabpanel", { name: "HTML сборки" });
  expect((await within(panel).findByText(product.ogImage)).closest("a")).toBeNull();
  expect(within(panel).getAllByRole("link").map(link => link.getAttribute("href"))).toEqual([product.canonical]);
  expect(panel.querySelector("[src], [srcset]")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("marks a duplicate HTML title on both pages of a longer report", async () => {
  const rows = Array.from({ length: 26 }, (_, i) => ({
    ...report.rows[0], path: `/${i}/`, canonical: `https://site.test/${i}/`,
    title: i === 25 ? "ШИНЫ 0" : `Шины ${i}`, description: `Описание ${i}`,
  }));
  client.getSeoOverview.mockResolvedValue([]);
  client.getSeoBuildReport.mockResolvedValue({ status: "matches", report: { ...report, rows } });
  render(<SeoOverview />);
  fireEvent.click(await screen.findByRole("tab", { name: "HTML сборки" }));
  await screen.findByRole("link", { name: "/0/" });
  expect(screen.getAllByText("Дубль заголовка")).toHaveLength(1);
  expect(screen.queryByRole("link", { name: "/25/" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Далее" }));
  expect(screen.getByRole("link", { name: "/25/" })).toBeTruthy();
  expect(screen.getByText("Дубль заголовка")).toBeTruthy();
  expect(client.getSeoBuildReport).toHaveBeenCalledOnce();
});

it("removes stale HTML on mismatch and leaves shell deployment status and CMS editing intact on failure", async () => {
  client.getSeoOverview.mockResolvedValue([row("pages", "home", "Главная")]);
  client.getSeoBuildReport.mockResolvedValueOnce({ status: "matches", report })
    .mockResolvedValueOnce({ status: "mismatch" }).mockRejectedValueOnce(new AdminClientError("network"));
  render(<AdminShell><SeoOverview /></AdminShell>);
  const html = await screen.findByRole("tab", { name: "HTML сборки" });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "глав" } });
  fireEvent(window, new CustomEvent("bizon-site-deploy-status", { detail: { status: "failed" } }));
  const deployNotice = await screen.findByText(/пересборку сайта запустить не удалось/);
  fireEvent.click(html);
  await screen.findByRole("link", { name: "/tires/" });
  const refresh = () => fireEvent.click(screen.getByRole("button", { name: "Обновить" }));
  refresh();
  expect(await screen.findByText(/относятся к разным сборкам/)).toBeTruthy();
  expect(screen.queryByRole("link", { name: "/tires/" })).toBeNull();
  refresh();
  expect(await screen.findByText("Данные сборки недоступны")).toBeTruthy();
  expect(screen.getByText(/пересборку сайта запустить не удалось/)).toBe(deployNotice);
  expect(client.retrySiteDeploy).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("tab", { name: "Данные CMS" }));
  expect(screen.getByDisplayValue("глав")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Главная" }).getAttribute("href")).toContain("?key=home");
});

it("reports unavailable export data separately from an empty CMS collection", async () => {
  client.getSeoOverview.mockResolvedValue([]);
  client.getSeoBuildReport.mockResolvedValue({ status: "unavailable" });
  render(<SeoOverview />);
  await screen.findByText("Нет доступных документов.");
  fireEvent.click(screen.getByRole("tab", { name: "HTML сборки" }));
  expect(await screen.findByText("Данные сборки недоступны")).toBeTruthy();
});

it("does not offer the build report to an editor even with permission to edit site pages", async () => {
  client.getSession.mockResolvedValue({ ...editor, capabilities: ["edit_site_pages"] });
  client.getSeoOverview.mockResolvedValue([row("pages", "home", "Главная")]);
  render(<SeoOverview />);
  await screen.findByRole("link", { name: "Главная" });
  expect(screen.queryByRole("tab", { name: "HTML сборки" })).toBeNull();
  expect(client.getSeoBuildReport).not.toHaveBeenCalled();
});

it("identifies the correct site for mirrored pages with the same CMS label", async () => {
  client.getSeoOverview.mockResolvedValue([
    row("pages", "warranty", "Гарантия"), row("pages", "shop-warranty", "Гарантия и возврат"),
  ]);
  render(<SeoOverview />);
  const name = "Гарантия и возврат";
  const tires = await screen.findByRole("link", { name, description: /BIZON TIRES/ });
  const shop = screen.getByRole("link", { name, description: /BIZON SHOP/ });
  expect(tires.getAttribute("href")).toContain("?key=warranty");
  expect(shop.getAttribute("href")).toContain("?key=shop-warranty");
});

it("compares the whole version before pagination and filters, moves focus on paging and resets the page", async () => {
  client.getSeoOverview.mockResolvedValue([
    row("materials", "article-1", "Выбор шин", "Уход"),
    ...Array.from({ length: 30 }, (_, i) => row("tire-models", String(i), `Модель ${i}`)),
    { ...row("wheel-models", "7", "Диск", "Уход | Bizon Tires"), status: "draft", published: null },
  ]);
  render(<SeoOverview />);
  await screen.findByRole("link", { name: "Выбор шин" });
  expect(screen.queryByRole("link", { name: "Диск" })).toBeNull();
  expect(screen.getByText("Дубль заголовка")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Далее" }));
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Результаты" }));
  expect(screen.getByRole("link", { name: "Диск" })).toBeTruthy();
  const change = (name: string, value: string) => fireEvent.change(screen.getByRole("combobox", { name }), { target: { value } });
  change("Проблема", "duplicate");
  expect(screen.getAllByRole("link")).toHaveLength(2);
  change("Раздел", "materials");
  fireEvent.change(screen.getByRole("searchbox", { name: "Поиск по названию" }), { target: { value: "  ШИН " } });
  expect(screen.getByRole("link", { name: "Выбор шин" })).toBeTruthy();
  expect(screen.getByText("Дубль заголовка")).toBeTruthy();
  change("Статус", "draft");
  fireEvent.click(screen.getByRole("button", { name: "Сохранено" }));
  expect(screen.getByText("По этим условиям ничего не найдено.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Сбросить фильтры" }));
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Результаты" }));
  expect(screen.getByRole("link", { name: "Выбор шин" })).toBeTruthy();
  expect(client.getSeoOverview).toHaveBeenCalledTimes(1);
});

it("shows pending SEO changes, separate published values and actionable field hints", async () => {
  client.getSeoOverview.mockResolvedValue([
    { ...row("materials", "article-1", "Новость", "Новый"), hasUnpublishedSeo: true,
      published: { seoTitle: "Старый", seoDescription: "Д".repeat(171) } },
    { ...row("tire-models", "1", "Прототип"), status: "draft", published: null },
    { ...row("tire-models", "2", "Архив"), status: "hidden", published: null },
  ]);
  render(<SeoOverview />);
  await screen.findByText("Новый | Bizon Tires");
  fireEvent.change(screen.getByRole("combobox", { name: "Проблема" }), { target: { value: "changed" } });
  expect(screen.getByRole("link", { name: "Новость" })).toBeTruthy();
  expect(screen.getAllByRole("link")).toHaveLength(1);
  fireEvent.change(screen.getByRole("combobox", { name: "Проблема" }), { target: { value: "" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Статус" }), { target: { value: "hidden" } });
  fireEvent.click(screen.getByRole("button", { name: "Опубликовано" }));
  expect(screen.getByRole("button", { name: "Опубликовано", pressed: true })).toBeTruthy();
  expect(screen.getByText("Старый | Bizon Tires")).toBeTruthy();
  expect(screen.getByText("Длинное описание")).toBeTruthy();
  expect(screen.queryByText("Новый | Bizon Tires")).toBeNull();
  expect(screen.getAllByRole("link")).toHaveLength(1);
});

it("separates loading, retryable errors and a successful empty result", async () => {
  client.getSeoOverview.mockRejectedValueOnce(new AdminClientError("network")).mockResolvedValueOnce([]);
  render(<SeoOverview />);
  expect(screen.getByRole("status").textContent).toContain("Загружаем");
  expect((await screen.findByRole("alert")).textContent).toContain("Не удалось");
  fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
  expect(await screen.findByText("Нет доступных документов.")).toBeTruthy();
  expect(client.getSeoOverview).toHaveBeenCalledTimes(2);
});

it("reports API denial separately from a temporary failure", async () => {
  client.getSeoOverview.mockRejectedValue(new AdminClientError("forbidden"));
  render(<SeoOverview />);
  expect(await screen.findByText("Этот раздел недоступен")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Повторить" })).toBeNull();
});

it.each(["viewer", "sales_manager"])("does not request SEO for a %s", async role => {
  client.getSession.mockResolvedValue({ ...editor, role });
  render(<SeoOverview />);
  await screen.findByText("Этот раздел недоступен");
  expect(client.getSeoOverview).not.toHaveBeenCalled();
});

it("drops old rows on logout and refreshes allowed collections on login and capability changes", async () => {
  const article = row("materials", "article-8", "Новая статья");
  const tire = row("tire-models", "1", "Шина");
  const page = row("pages", "home", "Главная");
  client.getSeoOverview.mockResolvedValueOnce([page]).mockResolvedValueOnce([tire]).mockResolvedValueOnce([page, article, tire]);
  render(<AdminShell><SeoOverview /></AdminShell>);
  await screen.findByRole("link", { name: "Главная" });
  fireEvent.click(screen.getByRole("button", { name: "Выйти" }));
  await screen.findByRole("heading", { name: "Вход в CMS" });
  expect(screen.queryByRole("link", { name: "Главная" })).toBeNull();
  client.getSession.mockResolvedValue(editor);
  client.login.mockResolvedValue(editor);
  fireEvent.change(screen.getByLabelText("Логин"), { target: { value: "editor" } });
  fireEvent.change(screen.getByLabelText("Пароль"), { target: { value: "test" } });
  fireEvent.click(screen.getByRole("button", { name: "Войти" }));
  await screen.findByRole("link", { name: "Шина" });
  expect(screen.queryByRole("link", { name: "Главная" })).toBeNull();
  const sections = () => within(screen.getByRole("combobox", { name: "Раздел" }));
  expect(sections().queryByRole("option", { name: "Страницы" })).toBeNull();
  client.getSession.mockResolvedValue({ ...editor, capabilities: ["edit_site_pages"] });
  fireEvent.focus(window);
  await waitFor(() => expect(screen.getByRole("link", { name: "Новая статья" })).toBeTruthy());
  expect(sections().getByRole("option", { name: "Страницы" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Главная" })).toBeTruthy();
});
