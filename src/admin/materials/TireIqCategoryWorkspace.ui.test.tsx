// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TireIqCategoryWorkspace } from "./TireIqCategoryWorkspace";

const mocks = vi.hoisted(() => ({ push: vi.fn(), create: vi.fn(), listMaterials: vi.fn().mockResolvedValue([]) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/admin/client/localStore", () => ({
  browserAdminClient: () => ({
    listTireIqCategories: async () => [{ id: "c1", name: "Шины" }],
    listMaterials: mocks.listMaterials,
    createMaterial: mocks.create,
  }),
}));

afterEach(cleanup);

it("stops loading an unavailable category and keeps the route back", async () => {
  render(<TireIqCategoryWorkspace id="missing" />);
  expect(await screen.findByRole("heading", { name: "Категория не найдена" })).toBeTruthy();
  expect(screen.queryByText("Загружаем категорию…")).toBeNull();
  expect(screen.getByRole("link", { name: "К категориям Tire IQ" }).getAttribute("href")).toMatch(/^\/materials\/?$/);
  expect(screen.queryByRole("button", { name: "Добавить статью" })).toBeNull();
});

it("supports retry and makes the title and status one link back to the category's article", async () => {
  mocks.listMaterials.mockRejectedValueOnce(new Error()).mockResolvedValueOnce([
    { id: "a/3", categoryId: "c1", title: "Обзор", status: "draft" },
    { id: "a4", categoryId: "c2", title: "Другая статья", status: "draft" },
  ]);
  render(<TireIqCategoryWorkspace id="c1" />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByRole("link", { name: "К категориям Tire IQ" }).getAttribute("href")).toMatch(/^\/materials\/?$/);
  fireEvent.click(screen.getByRole("button", { name: "Повторить загрузку" }));
  const article = await screen.findByRole("link", { name: /Обзор.*Черновик/ });
  expect(article.getAttribute("href")).toMatch(/^\/materials\/editor\/?\?id=a%2F3&fromCategory=c1$/);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByText("Другая статья")).toBeNull();
});

it("keeps the title after a failed request and opens the created article on retry", async () => {
  mocks.create.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ id: "a1" });
  render(<TireIqCategoryWorkspace id="c1" />);
  const add = await screen.findByRole("button", { name: "Добавить статью" });
  const dialog = screen.getByRole("dialog", { hidden: true });
  Object.assign(dialog, { showModal: () => dialog.setAttribute("open", "") });
  fireEvent.click(add);
  const title = screen.getByLabelText("Название статьи") as HTMLInputElement;
  const submit = screen.getByRole("button", { name: "Создать" });
  fireEvent.change(title, { target: { value: "  " } });
  expect(submit.hasAttribute("disabled")).toBe(true);
  fireEvent.change(title, { target: { value: " Уход " } });
  fireEvent.click(submit);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(title.value).toBe(" Уход ");
  fireEvent.click(submit);
  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/materials/editor/?id=a1&fromCategory=c1"));
  expect(mocks.create).toHaveBeenCalledWith({ title: "Уход", kind: "article", categoryId: "c1" });
});
