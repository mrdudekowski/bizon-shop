// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { TireIqCategoryEditor } from "../materials/TireIqCategoryEditor";
import { ShopProductEditor } from "../shop/ShopProductEditor";
import { ShopShowcaseEditor } from "../shop/ShopShowcaseEditor";
import { ShopCategoryEditor } from "../shop/ShopCategoryEditor";
import { WheelModelEditor } from "../wheels/WheelModelEditor";
import { WheelTypeEditor } from "../wheels/WheelTypeEditor";
import { TireDirectionEditor } from "../tires/TireDirectionEditor";
import { TireModelEditor } from "../tires/TireModelEditor";
import { PageEditor } from "../pages/PageEditor";

const client = vi.hoisted(() => ({
  getSession: vi.fn().mockResolvedValue({ role: "admin", capabilities: [] }),
  getShopProduct: vi.fn().mockRejectedValue(new Error()),
  getShopCategory: vi.fn().mockRejectedValue(new Error()),
  getWheelModel: vi.fn().mockRejectedValue(new Error()),
  getWheelType: vi.fn().mockRejectedValue(new Error()),
  listWheelTypes: vi.fn().mockResolvedValue([]),
  getTireModel: vi.fn().mockRejectedValue(new Error()),
  getTireDirection: vi.fn().mockRejectedValue(new Error()),
  listTireDirections: vi.fn().mockResolvedValue([]),
  listShopCategories: vi.fn().mockResolvedValue([]),
  getPage: vi.fn().mockRejectedValue(new Error()),
  listTireIqCategories: vi.fn().mockRejectedValue(new Error()),
  createTireIqCategory: vi.fn().mockResolvedValue({ id: "1", name: "PCR", slug: "pcr", sortOrder: 7, status: "draft" }),
  saveTireIqCategory: vi.fn(),
}));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => client }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
afterEach(cleanup);

it.each([
  ["Shop category", () => <ShopCategoryEditor id="1" />],
  ["wheel model", () => <WheelModelEditor id="1" />],
  ["wheel type", () => <WheelTypeEditor id="1" />],
  ["tire direction", () => <TireDirectionEditor id="1" />],
  ["tire model", () => <TireModelEditor id="1" />],
  ["page", () => <PageEditor pageKey="home" />],
] as const)("offers retry on a failed %s load", async (_, editor) => {
  render(editor());
  expect((await screen.findByRole("alert")).textContent).toContain("Не удалось загрузить");
  expect(screen.getByRole("button", { name: "Повторить загрузку" })).toBeTruthy();
});

it("shows an error and retries the Shop product request", async () => {
  render(<ShopProductEditor id="1" />);
  await screen.findByRole("alert");
  await userEvent.click(screen.getByRole("button", { name: /Повторить/ }));
  expect(client.getShopProduct).toHaveBeenCalledTimes(2);
});

it("shows an error when Shop settings cannot be loaded", async () => {
  render(<ShopShowcaseEditor />);
  await screen.findByRole("alert");
});

it("does not allow a blank draft to overwrite an unavailable category", async () => {
  render(<TireIqCategoryEditor id="4" />);
  await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: "Сохранить" })).toBeNull();
});

it("creates a category with sort order and displays the generated slug on save", async () => {
  const user = userEvent.setup();
  render(<TireIqCategoryEditor id="" />);
  await user.type(screen.getByLabelText("Название"), "PCR");
  await user.click(screen.getByText("Порядок отображения"));
  await user.clear(screen.getByRole("spinbutton"));
  await user.type(screen.getByRole("spinbutton"), "7");
  await user.click(screen.getByRole("button", { name: "Сохранить" }));
  expect(screen.getByText(/Категории публикует администратор/)).toBeTruthy();
  expect(client.createTireIqCategory).toHaveBeenCalledWith({ name: "PCR", slug: "", sortOrder: 7 });
  await screen.findByDisplayValue("pcr");
});
