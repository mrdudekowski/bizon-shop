// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AdminShell } from "./AdminShell";

const mock = vi.hoisted(() => ({
  pathname: "/",
  getSession: vi.fn(), storageNotice: vi.fn().mockResolvedValue(null),
  countNewRequests: vi.fn().mockResolvedValue(1), replace: vi.fn(),
}));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => mock }));
vi.mock("next/navigation", () => ({ usePathname: () => mock.pathname, useRouter: () => mock }));
afterEach(() => { cleanup(); vi.clearAllMocks(); mock.pathname = "/"; });
function open(role: string) {
  mock.getSession.mockResolvedValue({ role, login: "demo", capabilities: [] });
  render(<AdminShell><p>Тестовый каталог</p></AdminShell>);
}
it("routes sales straight to requests without mounting the catalog", async () => {
  open("sales_manager");
  await waitFor(() => expect(mock.replace).toHaveBeenCalledWith("/requests/"));
  expect(screen.queryByText("Тестовый каталог")).toBeNull();
  expect(screen.queryByText("Прочее")).toBeNull();
});
it("explains viewer access without offering catalog actions", async () => {
  open("viewer");
  expect(await screen.findByRole("heading", { name: "Наблюдатель" })).toBeTruthy();
  expect(screen.queryByText("Тестовый каталог")).toBeNull();
  expect(screen.queryByText("Прочее")).toBeNull();
});
it("updates editor navigation on focus while keeping a single SEO entry in the overflow panel", async () => {
  open("editor");
  await screen.findByText("Тестовый каталог");
  fireEvent.click(screen.getByRole("button", { name: "Прочее" }));
  const sheet = screen.getByRole("dialog", { name: "Прочее" });
  expect(within(sheet).getByRole("link", { name: "SEO" }).getAttribute("href")).toBe("/seo");
  expect(within(sheet).queryByRole("link", { name: "Материалы" })).toBeNull();
  mock.getSession.mockResolvedValue({ login: "demo", role: "editor", capabilities: ["edit_site_pages"] });
  fireEvent.focus(window);
  await waitFor(() => expect(screen.getAllByText("Материалы").length).toBeGreaterThan(0));
  expect(screen.queryByRole("dialog", { name: "Прочее" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Прочее" }));
  expect(within(sheet).getByRole("link", { name: "SEO" })).toBeTruthy();
  expect(within(sheet).getByRole("link", { name: "Материалы" })).toBeTruthy();
});
it.each(["admin", "editor"])("allows %s to open SEO directly and marks both navigation surfaces", async role => {
  mock.pathname = "/seo/";
  open(role);
  await screen.findByText("Тестовый каталог");
  expect(screen.getByText("Контент")).toBeTruthy();
  expect(screen.getByRole("link", { name: "SEO", current: "page" }).getAttribute("href")).toBe("/seo");
  fireEvent.click(screen.getByRole("button", { name: "Прочее", current: "page" }));
  const sheet = screen.getByRole("dialog", { name: "Прочее" });
  expect(within(sheet).getByRole("link", { name: "SEO", current: "page" }).getAttribute("href")).toBe("/seo");
});
it.each(["viewer", "sales_manager"])("denies %s a direct SEO route and menu entry", async role => {
  mock.pathname = "/seo";
  open(role);
  if (role === "viewer") await screen.findByRole("heading", { name: "Наблюдатель" });
  else await waitFor(() => expect(mock.replace).toHaveBeenCalledWith("/requests/"));
  expect(screen.queryByText("Тестовый каталог")).toBeNull();
  expect(screen.queryByRole("link", { name: "SEO" })).toBeNull();
});
