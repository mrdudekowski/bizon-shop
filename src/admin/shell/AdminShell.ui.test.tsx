// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AdminShell } from "./AdminShell";

const mock = vi.hoisted(() => ({
  getSession: vi.fn(), storageNotice: vi.fn().mockResolvedValue(null),
  countNewRequests: vi.fn().mockResolvedValue(1), replace: vi.fn(),
}));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => mock }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => mock }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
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
it("updates editor navigation on focus without an empty overflow panel", async () => {
  open("editor");
  await screen.findByText("Тестовый каталог");
  expect(screen.queryByText("Прочее")).toBeNull();
  mock.getSession.mockResolvedValue({ login: "demo", role: "editor", capabilities: ["edit_site_pages"] });
  fireEvent.focus(window);
  await waitFor(() => expect(screen.getAllByText("Материалы").length).toBeGreaterThan(0));
  expect(screen.getByText("Прочее")).toBeTruthy();
});
