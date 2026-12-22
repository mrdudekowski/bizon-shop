// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ client: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => mocks.client }));
vi.mock("@/admin/ui/DocumentUI", () => ({ useAdminSession: () => ({}), useAdminRole: () => ["editor"] }));
vi.mock("@/admin/domain/editorPermissions", () => ({ canEditorPerform: () => true }));
vi.mock("@/admin/ui/CatalogRow", () => ({ CatalogRow: ({ title }: { title: string }) => createElement("div", null, title) }));
vi.mock("@/admin/ui/AdminLoading", () => ({ AdminLoading: () => null }));

import { PageList } from "./PageList";

afterEach(cleanup);

it("keeps the page list readable when optional thumbnail loading fails", async () => {
  mocks.client = {
    listPages: vi.fn().mockResolvedValue([{ id: "home", draft: { id: "home" }, savedDraft: null, publishedSnapshot: null, hidden: false }]),
    listAssets: vi.fn().mockRejectedValue(new Error("media unavailable")),
  };
  render(createElement(PageList));

  expect(await screen.findByText("Главная")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText(/1 страниц/)).toBeTruthy();
  expect(screen.queryByRole("group", { name: "Вид каталога" })).toBeNull();
});
