// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getSession: vi.fn(), listUsers: vi.fn(), listPasswordResetHistory: vi.fn(),
  setUserRole: vi.fn(), setUserCapabilities: vi.fn(), enableUser: vi.fn(),
}));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => api }));

import { UsersScreen } from "./UsersScreen";

const editor = { id: "42", role: "editor", login: "test-editor", disabled: false, capabilities: ["edit_site_pages"] };
beforeEach(() => {
  vi.resetAllMocks();
  api.getSession.mockResolvedValue({ role: "admin", login: "test-admin" });
  api.listUsers.mockResolvedValue([editor]);
  api.listPasswordResetHistory.mockResolvedValue([]);
  // jsdom has no modal implementation.
  const prototype = HTMLDialogElement.prototype;
  const original = Object.getOwnPropertyDescriptors(prototype);
  Object.defineProperties(prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  return () => {
    for (const method of ["showModal", "close"] as const) {
      if (original[method]) Object.defineProperty(prototype, method, original[method]);
      else Reflect.deleteProperty(prototype, method);
    }
  };
});
afterEach(cleanup);

it("warns before dropping editor rights and keeps the old role on cancel", async () => {
  api.setUserRole.mockResolvedValue({ ...editor, role: "viewer", capabilities: [] });
  render(<UsersScreen />);
  const role = await screen.findByLabelText("Роль test-editor");
  fireEvent.change(role, { target: {value: "viewer"} });
  expect(api.setUserRole).not.toHaveBeenCalled();
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText(/Tire IQ/)).toBeTruthy();
  fireEvent.click(dialog.getByText("Отмена"));
  expect(role).toHaveProperty("value", "editor");
  expect(api.setUserRole).not.toHaveBeenCalled();
});

it("opens explicit permissions after switching back to editor without silently granting anything", async () => {
  api.listUsers.mockResolvedValueOnce([{ ...editor, role: "viewer", capabilities: [] }]);
  api.setUserRole.mockResolvedValue({ ...editor, capabilities: [] });
  render(<UsersScreen />);
  fireEvent.change(await screen.findByLabelText("Роль test-editor"), { target: { value: "editor" } });
  fireEvent.click(screen.getByRole("button", { name: "Изменить роль" }));
  const dialog = within(await screen.findByRole("dialog", { name: /Права.*test-editor/ }));
  expect(api.setUserRole).toHaveBeenCalledWith("42", "editor");
  expect(dialog.getByText(/существующ/)).toBeTruthy();
  expect(dialog.getAllByRole("checkbox").every(item => !(item as HTMLInputElement).checked)).toBe(true);
  expect(api.setUserCapabilities).not.toHaveBeenCalled();
});

it("reports failed permissions in the dialog and allows retry with the selection intact", async () => {
  api.setUserCapabilities.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(editor);
  render(<UsersScreen />);
  fireEvent.click(await screen.findByText("Настроить права"));
  const dialog = within(screen.getByRole("dialog"));
  const check = dialog.getAllByRole("checkbox")[0];
  fireEvent.click(check);
  fireEvent.click(dialog.getByText("Сохранить права"));
  expect((await dialog.findByRole("alert")).textContent).toMatch(/Не удалось/);
  expect(check).toHaveProperty("checked", true);
  fireEvent.click(dialog.getByText("Сохранить права"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.setUserCapabilities).toHaveBeenCalledTimes(2);
});

it("allows retrying the session and the users list separately", async () => {
  api.getSession.mockRejectedValueOnce(new Error());
  api.listUsers.mockRejectedValueOnce(new Error());
  render(<UsersScreen />);
  fireEvent.click(await screen.findByText("Повторить"));
  expect((await screen.findByRole("alert")).textContent).toMatch(/список пользователей/);
  fireEvent.click(screen.getByText("Повторить"));
  expect(await screen.findByText("test-editor")).toBeTruthy();
  expect(api.getSession).toHaveBeenCalledTimes(2);
});

it("does not lose users when history fails and retries just history", async () => {
  api.listPasswordResetHistory.mockRejectedValueOnce(new Error("offline"));
  render(<UsersScreen />);
  expect(await screen.findByText("test-editor")).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", {name: /История сбросов/}));
  expect(screen.getByRole("alert").textContent).toMatch(/историю/);
  fireEvent.click(screen.getByText("Повторить"));
  expect(await screen.findByText("Сбросов пока не было")).toBeTruthy();
  expect(api.listUsers).toHaveBeenCalledTimes(1);
});

it("explains disabled accounts instead of offering ineffective password resets", async () => {
  api.listUsers.mockResolvedValue([{ ...editor, disabled: true }]);
  render(<UsersScreen />);
  await screen.findByText("test-editor");
  expect(screen.queryByText("Сбросить пароль")).toBeNull();
  api.enableUser.mockResolvedValue(editor);
  fireEvent.click(screen.getByText("Восстановить доступ"));
  expect(api.enableUser).not.toHaveBeenCalled();
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText(/Контент-менеджер/)).toBeTruthy();
  fireEvent.click(dialog.getByText("Восстановить"));
  await waitFor(() => expect(api.enableUser).toHaveBeenCalledWith(editor.id));
});
