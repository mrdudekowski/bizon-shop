// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ client: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => mocks.client }));
vi.mock("@/admin/ui/DocumentUI", () => ({ useAdminSession: () => ({}), useAdminRole: () => ["editor"] }));
vi.mock("@/admin/domain/editorPermissions", () => ({ canEditorPerform: () => true }));
vi.mock("@/admin/ui/CatalogRow", () => ({ CatalogRow: ({ title }: { title: string }) => createElement("div", null, title) }));
vi.mock("@/admin/ui/AdminLoading", () => ({ AdminLoading: () => null }));

import { PageList } from "./PageList";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

it.each([
  ["BIZON SHOP", "shop", "Магазин"],
  ["Общие", "shared", "История бренда"],
])("restores %s after returning from the editor", async (name, surface, title) => {
  window.history.replaceState(null, "", "/pages/?other=1");
  mocks.client = {
    listPages: vi.fn().mockResolvedValue(["home", "shop-home", "about"].map((id) => ({ id, draft: { id } }))),
    listAssets: vi.fn().mockResolvedValue([]),
  };
  const list = render(createElement(PageList));
  await screen.findByText("Главная");
  fireEvent.click(screen.getByRole("button", { name }));
  expect(screen.getByText(title)).toBeTruthy();
  expect(new URLSearchParams(window.location.search).get("surface")).toBe(surface);
  expect(new URLSearchParams(window.location.search).get("other")).toBe("1");
  list.unmount();
  render(createElement(PageList));
  expect(await screen.findByText(title)).toBeTruthy();
  expect(screen.getByRole("button", { name }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "BIZON TIRES" }));
  expect(window.location.search).toBe("?other=1");
  expect(screen.getByText("Главная")).toBeTruthy();
});

it("keeps the page list readable when optional thumbnail loading fails", async () => {
  mocks.client = {
    listPages: vi.fn().mockResolvedValue([{ id: "home", draft: { id: "home" }, savedDraft: null, publishedSnapshot: null, hidden: false }]),
    listAssets: vi.fn().mockRejectedValue(new Error("media unavailable")),
  };
  render(createElement(PageList));

  expect(await screen.findByText("Главная")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText(/1 страниц/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Общие" }));
  expect(screen.queryByText("Главная")).toBeNull();
  expect(screen.getByText("В разделе 0 страниц")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "BIZON TIRES" }));
  expect(screen.getByText("В разделе 1 страница")).toBeTruthy();
  expect(screen.queryByRole("group", { name: "Вид каталога" })).toBeNull();
});
