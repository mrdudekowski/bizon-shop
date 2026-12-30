// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import * as store from "@/admin/client/localStore";
import { PlacementFields } from "@/admin/media/PlacementFields";
import { MaterialEditor } from "@/admin/materials/MaterialEditor";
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

const placement = { assetId: "original", alt: "", focalX: 0.5, focalY: 0.5, crop: { x: 0, y: 0, width: 1, height: 1 } };
const original = { id: "original", dataUrl: "/media/main.jpg", name: "main.jpg", mimeType: "image/jpeg", usedBy: [] };
const other = { ...original, id: "other", dataUrl: "/media/other.jpg", name: "other.jpg" };
const coverName = "Предполагаемая обложка для соцсетей";

function mediaClient() {
  vi.stubGlobal("fetch", vi.fn());
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  let data: string | null = null;
  const client = store.createLocalAdminClient({ read: () => data, write: (value) => { data = value; } });
  vi.spyOn(store, "browserAdminClient").mockReturnValue(client);
  return client;
}

it("shares the product photo lookup, prefers the staged asset, and updates the social cover after selection and removal", async () => {
  const client = mediaClient();
  const staged = { ...original, id: "staged", dataUrl: "/api/media/file/staged.jpg" };
  const list = vi.spyOn(client, "listAssets").mockResolvedValue([original, other, staged]);
  const record = await client.createShopProduct({ name: "Чехол", categoryId: (await category(client)).id });
  await client.saveShopProduct(record.id, { ...record.draft, mainImage: { ...placement, replacementAssetId: staged.id } });
  render(<ShopProductEditor id={record.id} />);
  const seo = within(await screen.findByRole("group", { name: "SEO", hidden: true }));
  await waitFor(() => expect(seo.getByAltText(coverName).getAttribute("src")).toMatch(/\/media\/staged.jpg$/));
  expect(list).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("tab", { name: "Для поиска" }));
  fireEvent.change(seo.getByRole("textbox", { name: "Заголовок в поиске" }), { target: { value: "Новый" } });
  expect(list).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("tab", { name: "Фото" }));
  expect(screen.getByRole("button", { name: "Отменить замену" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Выбрать из галереи" }));
  fireEvent.click(await screen.findByRole("button", { name: /other.jpg/ }));
  await waitFor(() => expect(seo.getByAltText(coverName).getAttribute("src")).toMatch(/\/media\/other.jpg$/));
  fireEvent.click(screen.getByRole("button", { name: "Убрать фото" }));
  expect(seo.queryByAltText(coverName)).toBeNull();
});

it("uses the backend's pending article image under the original ID and falls back if it cannot load", async () => {
  const client = mediaClient();
  vi.spyOn(client, "listAssets").mockResolvedValue([{ ...original, dataUrl: "/media/pending.webp", replacementPending: true }]);
  const article = await client.createMaterial({ title: "Уход", kind: "article" });
  await client.saveMaterial(article.id, { ...article.draft, image: { ...placement, replacementAssetId: "hidden" }, imageConfigured: true });
  render(<MaterialEditor id={article.id} />);
  const seo = within(await screen.findByRole("group", { name: "SEO" }));
  const thumbnail = await seo.findByRole("img", { name: coverName });
  expect(thumbnail.getAttribute("src")).toMatch(/\/media\/pending.webp$/);
  fireEvent.error(thumbnail);
  expect(seo.queryByRole("img")).toBeNull();
  expect(within(seo.getByRole("group", { name: coverName })).getByText("Определится при сборке")).toBeTruthy();
});

it("ignores stale library responses after a cover switch or unmount", async () => {
  const client = mediaClient();
  const late = Promise.withResolvers<typeof original[]>();
  const unmounted = Promise.withResolvers<typeof original[]>();
  vi.spyOn(client, "listAssets").mockReturnValueOnce(late.promise).mockResolvedValueOnce([other]).mockReturnValueOnce(unmounted.promise);
  const onCoverPreview = vi.fn();
  const props = { onCoverPreview, onChange: vi.fn() };
  const view = render(<PlacementFields {...props} value={placement} />);
  view.rerender(<PlacementFields {...props} value={{ ...placement, assetId: other.id }} />);
  await waitFor(() => expect(onCoverPreview).toHaveBeenCalledWith(other));
  await act(async () => { late.resolve([original]); });
  expect(onCoverPreview).toHaveBeenLastCalledWith(other);
  view.rerender(<PlacementFields {...props} value={placement} />);
  view.unmount();
  onCoverPreview.mockClear();
  await act(async () => { unmounted.resolve([original]); });
  expect(onCoverPreview).not.toHaveBeenCalled();
});

it.each([
  { ...original, dataUrl: "javascript:alert(1)" },
  { ...original, dataUrl: "data:text/html,hello" },
  { ...original, mimeType: "application/pdf" },
])("keeps invalid media out of the social preview ($dataUrl)", (cover) => {
  const props = { value: { seoDescription: "https://external.invalid/editor.jpg" }, onChange: vi.fn() };
  const view = render(<SeoFields {...props} cover={original} />);
  expect(screen.getByRole("img", { name: coverName })).toBeTruthy();
  view.rerender(<SeoFields {...props} cover={cover} />);
  expect(screen.queryByRole("img")).toBeNull();
  expect(within(screen.getByRole("group", { name: coverName })).getByText("Определится при сборке")).toBeTruthy();
});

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
