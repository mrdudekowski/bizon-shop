// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { TireIqCategoryEditor } from "./TireIqCategoryEditor";
import { TireIqCategoryWorkspace } from "./TireIqCategoryWorkspace";

const mocks = vi.hoisted(() => ({
  push: vi.fn(), create: vi.fn(), listMaterials: vi.fn().mockResolvedValue([]),
  listCategories: vi.fn().mockResolvedValue([{ id: "c1", name: "Шины" }]),
  createCategory: vi.fn(), saveCategory: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/admin/client/localStore", () => ({
  browserAdminClient: () => ({
    getSession: async () => ({ role: "admin" }),
    listTireIqCategories: mocks.listCategories,
    createTireIqCategory: mocks.createCategory,
    saveTireIqCategory: mocks.saveCategory,
    listMaterials: mocks.listMaterials,
    createMaterial: mocks.create,
  }),
}));

afterEach(cleanup);

it("submits search fields on category creation and restores the server values", async () => {
  const user = userEvent.setup();
  const saved = { id: "c1", name: "Уход", slug: "care", status: "draft", sortOrder: 0,
    seoTitle: "Обслуживание", seoDescription: "Правила ухода" };
  mocks.createCategory.mockResolvedValueOnce(saved);
  render(<TireIqCategoryEditor id="" />);
  await user.type(screen.getByLabelText("Название"), saved.name);
  expect(screen.getByText("Уход | Bizon Tires")).toBeTruthy();
  await user.type(screen.getByLabelText(/^Адрес/), saved.slug);
  await user.type(screen.getByLabelText("Заголовок страницы в поиске"), " Обслуживание ");
  await user.type(screen.getByLabelText("Описание страницы в поиске"), "Правила ухода ");
  await user.click(screen.getByRole("button", { name: "Сохранить" }));
  await screen.findByText("Категория сохранена.");
  expect(mocks.createCategory).toHaveBeenCalledWith({
    name: "Уход", slug: "care", sortOrder: 0, seoTitle: " Обслуживание ", seoDescription: "Правила ухода ",
  });
  expect(screen.getByDisplayValue(saved.seoTitle)).toBeTruthy();
  expect(screen.getByDisplayValue(saved.seoDescription)).toBeTruthy();
  expect(screen.getByRole("main").hasAttribute("data-unsaved")).toBe(false);
});

it("keeps a pending category edit on failure, retries a clear and resets when opening a legacy category", async () => {
  const user = userEvent.setup();
  const category = { id: "c1", name: "Уход", slug: "care", sortOrder: 0, status: "draft",
    seoTitle: "Обслуживание", seoDescription: "Правила ухода" };
  const other = { id: "c2", name: "Подбор", slug: "choice", sortOrder: 1, status: "draft" };
  const cleared = { ...category, seoDescription: "" };
  mocks.listCategories.mockResolvedValueOnce([category]).mockResolvedValueOnce([cleared, other]);
  mocks.saveCategory.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(cleared);
  const view = render(<TireIqCategoryEditor id="c1" />);
  const description = await screen.findByDisplayValue<HTMLTextAreaElement>(category.seoDescription);
  expect(screen.getByDisplayValue(category.seoTitle)).toBeTruthy();
  await user.clear(description);
  const publish = screen.getByRole<HTMLButtonElement>("button", { name: "Опубликовать" });
  expect(publish.disabled).toBe(true);
  const save = screen.getByRole("button", { name: "Сохранить" });
  await user.click(save);
  await screen.findByText(/Не удалось сохранить категорию/);
  expect(description.value).toBe("");
  expect(screen.getByRole("main").dataset.unsaved).toBe("true");
  await user.click(save);
  await screen.findByText("Категория сохранена.");
  expect(mocks.saveCategory).toHaveBeenLastCalledWith(category.id, cleared);
  expect(publish.disabled).toBe(false);
  view.rerender(<TireIqCategoryEditor id="c2" />);
  await screen.findByDisplayValue(other.name);
  expect(screen.getByText("Подбор | Bizon Tires")).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>("Заголовок страницы в поиске").value).toBe("");
  expect(screen.getByLabelText<HTMLTextAreaElement>("Описание страницы в поиске").value).toBe("");
  expect(screen.getByRole("main").hasAttribute("data-unsaved")).toBe(false);
});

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
