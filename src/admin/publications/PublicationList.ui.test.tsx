// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({
  client: {} as Record<string, ReturnType<typeof vi.fn>>,
  session: { role: "admin", login: "admin", capabilities: [] as string[] },
}));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => mockState.client }));
vi.mock("@/admin/ui/DocumentUI", () => ({ useAdminSession: () => mockState.session }));

import { PublicationList } from "./PublicationList";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("publication list saved drafts", () => {
  it("shows administrator drafts on the publications page and filters them by status", async () => {
    mockState.client = {
      listChangeSets: vi.fn().mockResolvedValue([]),
      listTireIqCategories: vi.fn().mockResolvedValue([]),
      listPublicationDrafts: vi.fn().mockResolvedValue([
        { entityType: "tire-model", entityId: "4", title: "BIZON D930", hasPublishedVersion: true, draftVersion: "v1" },
      ]),
    };
    const user = userEvent.setup();
    render(createElement(PublicationList));

    expect(await screen.findByRole("heading", { name: "Черновики (1)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Требует решения" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("BIZON D930")).toBeTruthy();
    await user.selectOptions(screen.getByLabelText("Статус"), "drafts");
    expect(screen.getByRole("heading", { name: "Черновики (1)" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "История" }));
    expect(screen.queryByRole("heading", { name: "Черновики (1)" })).toBeNull();
  });

  it("shows a load error instead of presenting an API failure as an empty queue", async () => {
    mockState.client = {
      listChangeSets: vi.fn().mockResolvedValue([]),
      listTireIqCategories: vi.fn().mockResolvedValue([]),
      listPublicationDrafts: vi.fn().mockRejectedValue(new Error("offline")),
    };
    render(createElement(PublicationList));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Ничего не найдено" })).toBeNull();
  });
});

it("uses the submission day and excludes undated drafts when filtering by date or author", async () => {
  mockState.client = {
    listChangeSets: vi.fn().mockResolvedValue([{ id: "cs", authorLogin: "manager", status: "pending_review",
      updatedAt: "2021-01-01T00:00:00Z", submittedAt: new Date().toISOString(), entries: [{ id: "d", entityTitle: "Отправлено сегодня", fieldChanges: [] }] }]),
    listTireIqCategories: vi.fn().mockResolvedValue([]),
      listPublicationDrafts: vi.fn().mockResolvedValue([{ entityType: "page", entityId: "about", title: "Без даты", draftVersion: "v1" }]),
  };
  const user = userEvent.setup();
  render(createElement(PublicationList));
  await screen.findByText("Без даты");
  await user.selectOptions(screen.getByLabelText("Период"), "today");
  expect(screen.getByText(/Отправлено сегодня/, { selector: "strong" })).toBeTruthy();
  expect(screen.queryByText("Без даты")).toBeNull();
  await user.selectOptions(screen.getByLabelText("Период"), "all");
  await user.selectOptions(screen.getByLabelText("Автор"), "manager");
  expect(screen.queryByText("Без даты")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Сбросить автора и период" }));
  expect(screen.getByText("Без даты")).toBeTruthy();
});

it("links pending Tire IQ category drafts to admin review without offering published items", async () => {
  mockState.client = {
    listChangeSets: vi.fn().mockResolvedValue([]),
    listPublicationDrafts: vi.fn().mockResolvedValue([]),
    listTireIqCategories: vi.fn().mockResolvedValue([
      { id: "3", name: "Монтаж", status: "draft" },
      { id: "4", name: "Хранение", status: "on_site", hasUnpublishedDraft: true },
      { id: "5", name: "Замена", status: "on_site" },
    ]),
  };
  render(createElement(PublicationList));
  expect((await screen.findByRole("link", { name: /Монтаж/ })).getAttribute("href")).toContain("id=3");
  expect(screen.getByText("Хранение")).toBeTruthy();
  expect(screen.queryByText("Замена")).toBeNull();
  expect(screen.queryByText("Сейчас решений не требуется")).toBeNull();
});
