// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
