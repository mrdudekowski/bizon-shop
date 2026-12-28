// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TireIqCategoryWorkspace } from "./TireIqCategoryWorkspace";

const mocks = vi.hoisted(() => ({ push: vi.fn(), create: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/admin/client/localStore", () => ({
  browserAdminClient: () => ({
    listTireIqCategories: async () => [{ id: "c1", name: "Шины" }],
    listMaterials: async () => [],
    createMaterial: mocks.create,
  }),
}));

afterEach(cleanup);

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
  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/materials/editor/?id=a1"));
  expect(mocks.create).toHaveBeenCalledWith({ title: "Уход", kind: "article", categoryId: "c1" });
});
