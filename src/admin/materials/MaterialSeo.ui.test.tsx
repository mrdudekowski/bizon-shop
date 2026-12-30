// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import * as store from "@/admin/client/localStore";
import { AdminShell } from "@/admin/shell/AdminShell";
import { MaterialEditor } from "./MaterialEditor";

vi.mock("next/navigation", () => ({ usePathname: () => "/materials/editor/", useRouter: () => ({}) }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function canLeave() {
  return window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
}

it("edits article search text independently, guards unsaved edits and restores saved or cleared values", async () => {
  const user = userEvent.setup();
  vi.stubGlobal("fetch", vi.fn()); // Block the admin shell's screen warmup.
  let data: string | null = null;
  const client = store.createLocalAdminClient({ read: () => data, write: (value) => { data = value; } });
  vi.spyOn(store, "browserAdminClient").mockReturnValue(client);
  const article = await client.createMaterial({ title: "Уход", kind: "article" });
  await client.saveMaterial(article.id, { ...article.draft, excerpt: "Анонс" });
  const open = () => render(<AdminShell><MaterialEditor id={article.id} /></AdminShell>);
  const view = open();
  const title = await screen.findByLabelText<HTMLInputElement>("Заголовок страницы в поиске");
  const description = screen.getByLabelText<HTMLTextAreaElement>("Описание страницы в поиске");
  expect([title.value, description.value]).toEqual(["", ""]);
  const preview = within(screen.getByRole("region", { name: "Пример для поиска" }));
  expect(preview.getByText("Уход | Bizon Tires")).toBeTruthy();
  expect(preview.getByText("Анонс")).toBeTruthy();
  expect(preview.queryByText(new RegExp(article.draft.slug))).toBeNull();
  expect(canLeave()).toBe(true);
  await user.click(screen.getByRole("button", { name: "Сохранить" }));
  await screen.findByText("Черновик сохранён");
  await user.type(title, "Тест");
  expect(canLeave()).toBe(false);
  await user.clear(title);
  expect(canLeave()).toBe(true);

  await user.type(title, "Как ухаживать за шинами");
  await user.tab();
  expect(document.activeElement).toBe(description);
  await user.keyboard("Обслуживание колёс");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Уход");
  expect(screen.getByText("Есть несохранённые правки")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Сохранить" }));
  await screen.findByText("Черновик сохранён");
  expect(canLeave()).toBe(true);
  expect((await client.getMaterial(article.id)).savedDraft).toMatchObject({
    title: "Уход", slug: article.draft.slug, excerpt: "Анонс",
    seoTitle: "Как ухаживать за шинами", seoDescription: "Обслуживание колёс",
  });

  view.unmount();
  open();
  await user.clear(await screen.findByDisplayValue("Как ухаживать за шинами"));
  await user.clear(screen.getByDisplayValue("Обслуживание колёс"));
  await user.click(screen.getByRole("button", { name: "Сохранить" }));
  await screen.findByText("Черновик сохранён");
  expect((await client.getMaterial(article.id)).savedDraft).toMatchObject({ seoTitle: "", seoDescription: "" });
});
