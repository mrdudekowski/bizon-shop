// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ client: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => mocks.client }));
vi.mock("@/admin/ui/DocumentUI", () => ({ useAdminRole: () => ["editor"] }));

import { TireIqCategoryList } from "./TireIqCategoryList";

import { articleReturnHref } from "./articleNavigation";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/materials/");
});

it("separates categories and articles with readable statuses and counts", async () => {
  mocks.client = {
    listTireIqCategories: vi.fn().mockResolvedValue([{ id: "c1", name: "Уход", slug: "care", sortOrder: 1, status: "on_site" }]),
    listMaterials: vi.fn().mockResolvedValue([
      { id: "a1", title: "Давление", status: "on_site", categoryId: "c1", hasUnpublishedDraft: false },
      { id: "a2", title: "Хранение", status: "draft", categoryId: "c1", hasUnpublishedDraft: false },
      { id: "a3", title: "Без категории", status: "hidden", categoryId: null, hasUnpublishedDraft: false },
    ]),
  };
  render(<TireIqCategoryList />);

  const categories = await screen.findByRole("list", { name: "Категории Tire IQ" });
  expect(within(categories).getByText(/Опубликовано: 1 · Черновики: 1/)).toBeTruthy();
  expect(within(categories).queryByText("Давление")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Статьи (3)" }));
  const articles = screen.getByRole("list", { name: "Статьи Tire IQ" });
  expect(within(articles).getByText(/Уход · Опубликовано/)).toBeTruthy();
  expect(within(articles).getByText(/Без категории · Скрыто/)).toBeTruthy();
  expect(within(articles).queryByText("draft")).toBeNull();
  fireEvent.change(screen.getByLabelText("Статус"), { target: { value: "draft" } });
  expect(screen.getByText("Хранение")).toBeTruthy();
  expect(screen.queryByText("Давление")).toBeNull();
  fireEvent.change(screen.getByLabelText("Категория"), { target: { value: "none" } });
  expect(screen.getByText("По выбранным условиям статьи не найдены.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Сбросить фильтры" }));
  expect(screen.getByText("Давление")).toBeTruthy();
  expect(window.location.search).toBe("?view=articles");
});

it("restores the article filters from the whole row link and on list reload", async () => {
  mocks.client = {
    listTireIqCategories: vi.fn().mockResolvedValue([{ id: "c1", name: "Уход", status: "draft" }]),
    listMaterials: vi.fn().mockResolvedValue([{ id: "a1", title: "Тест & шины", status: "draft", categoryId: "c1" }]),
  };
  render(<TireIqCategoryList />);
  fireEvent.click(await screen.findByRole("button", { name: "Статьи (1)" }));
  fireEvent.change(screen.getByLabelText("Поиск статьи"), { target: { value: "Тест &" } });
  fireEvent.change(screen.getByLabelText("Статус"), { target: { value: "draft" } });
  fireEvent.change(screen.getByLabelText("Категория"), { target: { value: "c1" } });
  const link = screen.getByText("Уход · Черновик").closest("a")!;
  expect(link.contains(screen.getByText("Тест & шины"))).toBe(true);
  const back = articleReturnHref(new URL(link.href).searchParams);
  expect(back).toBe(window.location.pathname + window.location.search);
  cleanup();
  window.history.replaceState(null, "", back);
  render(<TireIqCategoryList />);
  await screen.findByText("Тест & шины");
  expect((screen.getByLabelText("Поиск статьи") as HTMLInputElement).value).toBe("Тест &");
  expect((screen.getByLabelText("Статус") as HTMLSelectElement).value).toBe("draft");
  expect((screen.getByLabelText("Категория") as HTMLSelectElement).value).toBe("c1");
  expect(articleReturnHref(new URLSearchParams({ fromCategory: "c1" }))).toBe("/materials/category/?id=c1");
});
