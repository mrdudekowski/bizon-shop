// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({ client: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => mockState.client }));

import { DocumentReviewFooter } from "./DocumentReviewFooter";

afterEach(cleanup);

describe("DocumentReviewFooter feedback", () => {
  it("announces a saved draft as a status", async () => {
    mockState.client = {
      getSession: vi.fn().mockResolvedValue({ login: "editor", role: "editor", capabilities: [] }),
      listChangeSets: vi.fn().mockResolvedValue([]),
    };
    render(createElement(DocumentReviewFooter, {
      entityType: "page",
      entityId: "about",
      dirty: false,
      saving: false,
      message: "Черновик сохранён",
      onSave: vi.fn().mockResolvedValue(undefined),
    }));

    expect((await screen.findByRole("status")).textContent).toContain("Черновик сохранён");
  });

  it("announces a failed action as an alert", async () => {
    mockState.client = {
      getSession: vi.fn().mockResolvedValue({ login: "editor", role: "editor", capabilities: [] }),
      listChangeSets: vi.fn().mockResolvedValue([]),
    };
    render(createElement(DocumentReviewFooter, {
      entityType: "page",
      entityId: "about",
      dirty: false,
      saving: false,
      message: "Ошибка сохранения",
      onSave: vi.fn().mockResolvedValue(undefined),
    }));

    expect((await screen.findByRole("alert")).textContent).toContain("Ошибка сохранения");
  });

  it("shows one primary unsaved state and keeps blockers available", async () => {
    mockState.client = {
      getSession: vi.fn().mockResolvedValue({ login: "editor", role: "editor", capabilities: [] }),
      listChangeSets: vi.fn().mockResolvedValue([]),
    };
    render(createElement(DocumentReviewFooter, {
      entityType: "page", entityId: "about", dirty: true, saving: false,
      blockers: [{ text: "Добавьте главное фото", tab: "Фото" }],
      onSave: vi.fn().mockResolvedValue(undefined),
    }));

    expect((await screen.findByRole("status")).textContent).toBe("Есть несохранённые правки");
    expect(screen.queryByText("Черновик сохранён. На сайт не попадёт, пока администратор не одобрит.")).toBeNull();
    fireEvent.click(screen.getByText("1 проблема для публикации"));
    expect(screen.getByRole("button", { name: "Добавьте главное фото" })).toBeTruthy();
  });

  it("distinguishes a submitted review from a saved draft", async () => {
    mockState.client = {
      getSession: vi.fn().mockResolvedValue({ login: "editor", role: "editor", capabilities: [] }),
      listChangeSets: vi.fn().mockResolvedValue([{ id: "pack-1", status: "pending_review", authorLogin: "editor", submittedAt: "2026-12-22T00:00:00Z", entries: [{ entityType: "page", entityId: "about" }] }]),
    };
    render(createElement(DocumentReviewFooter, {
      entityType: "page", entityId: "about", dirty: false, saving: false,
      onSave: vi.fn().mockResolvedValue(undefined),
    }));
    expect((await screen.findByRole("status")).textContent).toBe("На одобрении");
  });
});

it("never submits or displays the returned review of another page", async () => {
  mockState.client = {
    getSession: vi.fn().mockResolvedValue({ login: "editor", role: "editor", capabilities: [] }),
    listChangeSets: vi.fn().mockResolvedValue([{ id: "p", authorLogin: "editor", status: "returned", reviewComment: "Чужая страница",
      entries: [{ entityType: "page", entityId: "about", fieldChanges: [{}] }] }]),
    submitChangeSet: vi.fn(),
  };
  render(createElement(DocumentReviewFooter, { entityType: "page", entityId: "privacy-policy", dirty: false, saving: false, onSave: vi.fn() }));
  const button = await screen.findByRole("button", { name: "Отправить на одобрение" });
  fireEvent.click(button);
  expect(mockState.client.submitChangeSet).not.toHaveBeenCalled();
  expect(screen.queryByText(/Чужая страница/)).toBeNull();
});

it("lists the whole review package and asks before sending multiple documents", async () => {
  // jsdom does not implement the native modal lifecycle.
  const prototype = HTMLDialogElement.prototype;
  const descriptors = Object.getOwnPropertyDescriptors(prototype);
  Object.defineProperties(prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  try {
    mockState.client = {
      getSession: vi.fn().mockResolvedValue({ login: "editor", role: "editor", capabilities: [] }),
      listChangeSets: vi.fn().mockResolvedValue([{ id: "pack", status: "open", authorLogin: "editor", entries: [
        { entityType: "page", entityId: "about", entityTitle: "О компании", fieldChanges: [{}] },
        { entityType: "page", entityId: "delivery", entityTitle: "Доставка", fieldChanges: [{}] },
      ] }]),
      submitChangeSet: vi.fn().mockResolvedValue({}),
    };
    render(createElement(DocumentReviewFooter, { entityType: "page", entityId: "about", dirty: false, saving: false, onSave: vi.fn() }));
    const submit = screen.getByRole("button", { name: "Отправить на одобрение" }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(false));
    fireEvent.click(submit);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("О компании");
    expect(dialog.textContent).toContain("Доставка");
    fireEvent.click(screen.getByText("Отмена"));
    expect(mockState.client.submitChangeSet).not.toHaveBeenCalled();
    fireEvent.click(submit);
    fireEvent.click(await screen.findByText("Отправить пакет"));
    await waitFor(() => expect(mockState.client.submitChangeSet).toHaveBeenCalledWith("pack"));
  } finally {
    for (const method of ["showModal", "close"] as const) {
      if (descriptors[method]) Object.defineProperty(prototype, method, descriptors[method]);
      else Reflect.deleteProperty(prototype, method);
    }
  }
});
