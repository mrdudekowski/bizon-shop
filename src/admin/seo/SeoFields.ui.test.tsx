// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import * as store from "@/admin/client/localStore";
import { ShopCategoryEditor } from "@/admin/shop/ShopCategoryEditor";
import { ShopProductEditor } from "@/admin/shop/ShopProductEditor";
import { TireDirectionEditor } from "@/admin/tires/TireDirectionEditor";
import { TireModelEditor } from "@/admin/tires/TireModelEditor";
import { WheelModelEditor } from "@/admin/wheels/WheelModelEditor";
import { WheelTypeEditor } from "@/admin/wheels/WheelTypeEditor";
import { SeoFields } from "./SeoFields";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const title = "Заголовок страницы в поиске";
const description = "Описание страницы в поиске";

it("keeps the draft controlled and shows the automatic title only after clearing the last character", () => {
  const onChange = vi.fn();
  const props = { onChange, fallback: { title: "Уход", description: "Анонс" } };
  const view = render(<SeoFields {...props} value={{ seoTitle: "Я" }} />);
  const input = screen.getByRole("textbox", { name: title });
  const area = screen.getByRole("textbox", { name: description });
  fireEvent.change(area, { target: { value: " Текст " } });
  expect(onChange).toHaveBeenCalledWith({ seoDescription: " Текст " });
  view.rerender(<SeoFields {...props} value={{ seoTitle: "Я", seoDescription: " Текст " }} />);
  expect(screen.getByText("Я | Bizon Tires")).toBeTruthy();
  fireEvent.change(input, { target: { value: "" } });
  expect(onChange).toHaveBeenLastCalledWith({ seoTitle: "" });
  view.rerender(<SeoFields {...props} value={{ seoTitle: "", seoDescription: " Текст " }} />);
  expect(input).toHaveProperty("value", "");
  const preview = within(screen.getByRole("region", { name: "Пример для поиска" }));
  expect(preview.getByText("Уход | Bizon Tires")).toBeTruthy();
  expect(preview.getByText("Текст")).toBeTruthy();
  expect(screen.getByRole("textbox", { name: title, description: /автоматически.*18.*с брендом.*65/i })).toBe(input);
  expect(screen.getByRole("textbox", { name: description, description: /вручную.*5.*170/i })).toBe(area);
  expect(onChange).toHaveBeenCalledTimes(2);
});

it("preserves exact custom labels and associates each field with its own advisory count", () => {
  const labels = { title: "Заголовок в поиске", description: "Описание в поиске" };
  const long = { seoTitle: "Я".repeat(52), seoDescription: "Б".repeat(171) };
  render(<>
    <SeoFields labels={labels} value={long} onChange={vi.fn()} />
    <SeoFields labels={labels} value={{ seoTitle: "Тест" }} onChange={vi.fn()} disabled />
  </>);
  const input = screen.getByRole("textbox", { name: labels.title, description: /66.*65.*длиннее/i });
  const area = screen.getByRole("textbox", { name: labels.description, description: /171.*170.*длиннее/i });
  for (const field of [input, area]) {
    expect(field.matches(":disabled")).toBe(false);
    expect(field.hasAttribute("maxlength")).toBe(false);
    expect(field.hasAttribute("aria-invalid")).toBe(false);
  }
  const other = screen.getByRole("textbox", { name: labels.title, description: /18.*65/ });
  expect(other.matches(":disabled")).toBe(true);
  expect(other.getAttribute("aria-describedby")).not.toBe(input.getAttribute("aria-describedby"));
});

it("recalculates on an entity switch and keeps an untrusted cover URL out of search and network requests", () => {
  const path = "/shop/" + "a".repeat(500);
  const imageUrl = "https://external.invalid/cover.jpg";
  const view = render(<SeoFields value={{}} fallback={{ home: true }} path={path} imageUrl={imageUrl} onChange={vi.fn()} />);
  const preview = screen.getByRole("region", { name: "Пример для поиска" });
  expect(within(preview).getByText(path)).toBeTruthy();
  expect(within(preview).getByText("Bizon Tires — Премиальная большегрузная резина")).toBeTruthy();
  expect(within(preview).queryByText(imageUrl)).toBeNull();
  expect(screen.getByText(/Предполагаемая обложка для соцсетей/)).toBeTruthy();
  expect(screen.getByText(imageUrl)).toBeTruthy();
  expect(view.container.querySelector("[src], [href]")).toBeNull();

  view.rerender(<SeoFields value={{}} onChange={vi.fn()} />);
  expect(screen.queryByText(imageUrl)).toBeNull();
  expect(screen.queryByText(path)).toBeNull();
  expect(within(preview).getAllByText("Определится при сборке")).toHaveLength(3);
  expect(screen.getByRole("textbox", { name: title, description: /автоматически.*при сборке/i })).toBeTruthy();
});

type Client = ReturnType<typeof store.createLocalAdminClient>;
const direction = (client: Client) => client.createTireDirection({ name: "Шоссе" });
const wheelType = (client: Client) => client.createWheelType({ name: "Кованые" });
const category = (client: Client) => client.createShopCategory({ name: "Товары" });

it.each([
  ["tire direction", TireDirectionEditor, "Описание", direction],
  ["wheel type", WheelTypeEditor, "Короткое описание", wheelType],
  ["shop category", ShopCategoryEditor, "Описание", category],
  ["tire model", TireModelEditor, "Короткое описание", async (client: Client) =>
    client.createTireModel({ name: "Шина", directionId: (await direction(client)).id })],
  ["wheel model", WheelModelEditor, "Короткое описание", async (client: Client) =>
    client.createWheelModel({ name: "Диск", wheelTypeId: (await wheelType(client)).id })],
  ["shop product", ShopProductEditor, "Короткое описание", async (client: Client) =>
    client.createShopProduct({ name: "Чехол", categoryId: (await category(client)).id })],
] as const)("previews the %s using its own fields and original search labels", async (_, Editor, source, create) => {
  vi.stubGlobal("fetch", vi.fn());
  let data: string | null = null;
  const client = store.createLocalAdminClient({ read: () => data, write: (value) => { data = value; } });
  vi.spyOn(store, "browserAdminClient").mockReturnValue(client);
  const record = await create(client);
  render(<Editor id={record.id} />);
  const shopCategory = Editor === ShopCategoryEditor;
  if (shopCategory) fireEvent.click(await screen.findByRole("tab", { name: "Настройки категории" }));
  fireEvent.change(await screen.findByLabelText(source), { target: { value: "Описание из карточки" } });
  if (!shopCategory) fireEvent.click(screen.getByText("Для поиска", { selector: "summary, button" }));

  const input = screen.getByRole("textbox", { name: shopCategory ? "Заголовок в поиске (SEO Title)" : "Заголовок в поиске" });
  const area = screen.getByRole("textbox", { name: shopCategory ? "Описание в поиске (SEO Description)" : "Описание в поиске" });
  const preview = within(screen.getByRole("region", { name: "Пример для поиска" }));
  expect(preview.getByText(record.draft.name + " | Bizon Tires")).toBeTruthy();
  expect(preview.getByText("Описание из карточки")).toBeTruthy();
  expect(preview.getByText("Определится при сборке")).toBeTruthy();
  expect(area).toHaveProperty("value", "");
  fireEvent.change(input, { target: { value: "Свой заголовок" } });
  expect(preview.getByText("Свой заголовок | Bizon Tires")).toBeTruthy();
});
