// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LeadRequestRecord } from "@/admin/domain/types";

const mocks = vi.hoisted(() => ({
  session: null as { login: string; role: string; capabilities: string[] } | null,
  listRequests: vi.fn(async (): Promise<LeadRequestRecord[]> => []),
  updateRequestStatus: vi.fn(),
  retryRequestEmailNotification: vi.fn(),
  retryRequestTelegramNotification: vi.fn(),
}));

vi.mock("@/admin/client/localStore", () => ({
  browserAdminClient: () => ({
    async listRequestPage({ status, source, search, page }: { status: string; source: string; search: string; page: number }) {
      const all = await mocks.listRequests();
      const working = (row: LeadRequestRecord) => ["in_progress", "contacted", "qualified"].includes(row.status);
      const matches = all.filter((row) => (!source || source === row.sourceForm) && row.name.includes(search)
        && (!status || (status === "in_work" ? working(row) : status === row.status)));
      return {
        total: all.length, newCount: all.filter((row) => row.status === "new").length, inProgressCount: all.filter(working).length,
        matches: matches.length, page, pages: Math.max(1, Math.ceil(matches.length / 50)), rows: matches.slice((page - 1) * 50, page * 50),
      };
    },
    updateRequestStatus: mocks.updateRequestStatus,
    retryRequestEmailNotification: mocks.retryRequestEmailNotification,
    retryRequestTelegramNotification: mocks.retryRequestTelegramNotification,
  }),
}));
vi.mock("@/admin/ui/DocumentUI", () => ({ useAdminSession: () => mocks.session }));

import { RequestsList } from "./RequestsList";

afterEach(cleanup);
beforeEach(() => {
  mocks.session = null;
  mocks.listRequests.mockClear();
  mocks.updateRequestStatus.mockClear();
  mocks.retryRequestEmailNotification.mockClear();
  mocks.retryRequestTelegramNotification.mockClear();
  mocks.listRequests.mockResolvedValue([]);
});

describe("RequestsList access", () => {
  it("reports a failed load without claiming the request list is empty", async () => {
    mocks.session = { login: "sales", role: "sales_manager", capabilities: [] };
    mocks.listRequests.mockRejectedValue(new Error("offline"));
    render(<RequestsList />);

    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Не удалось загрузить список заявок.");
    expect(screen.queryByText(/Поступивших заявок пока нет/)).toBeNull();
  });
  it("does not load request PII for a viewer", () => {
    mocks.session = { login: "read-only", role: "viewer", capabilities: [] };
    render(<RequestsList />);

    expect(screen.getByText("Раздел доступен администраторам и менеджерам продаж.")).toBeTruthy();
    expect(mocks.listRequests).not.toHaveBeenCalled();
  });

  it("loads requests for a sales manager", async () => {
    mocks.session = { login: "sales", role: "sales_manager", capabilities: [] };
    render(<RequestsList />);

    await waitFor(() => expect(mocks.listRequests).toHaveBeenCalledOnce());
  });

  it("groups active request statuses in the work preset", async () => {
    mocks.session = { login: "sales", role: "sales_manager", capabilities: [] };
    mocks.listRequests.mockResolvedValue([
      { id: "1", status: "new", clientType: "individual", name: "Новая", phone: "+7000001", sourceForm: "contact", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", items: [] },
      { id: "2", status: "contacted", clientType: "individual", name: "Контакт", phone: "+7000002", sourceForm: "contact", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", items: [] },
    ]);
    render(<RequestsList />);

    fireEvent.click(await screen.findByRole("button", { name: "В работе (1)" }));
    expect(await screen.findByRole("heading", { name: /Контакт/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /#1 · Новая/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Все" }));
    expect(await screen.findByRole("heading", { name: /#1 · Новая/ })).toBeTruthy();
  });

  it("offers and exactly filters every current and legacy request source", async () => {
    mocks.session = { login: "sales", role: "sales_manager", capabilities: [] };
    const sourceForms = [
      "bizon_center",
      "contact", "tire_selection", "procurement", "branding", "supplier", "delivery_quote", "warranty",
      "wheel_selection", "product_quick_order", "cart", "tire_cart", "shop_cart", "shop_delivery",
      "shop_warranty", "shop_supplier", "hero_cta", "footer_cta", "custom", "selection",
    ];
    mocks.listRequests.mockResolvedValue(sourceForms.map((sourceForm, index) => ({
      id: String(index + 1), status: "new", clientType: "individual", name: `Клиент ${index + 1}`, phone: "+7000000",
      sourceForm, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", items: [],
    })));
    render(<RequestsList />);

    const sourceSelect = await screen.findByLabelText("Источник", { selector: "select" });
    expect(sourceSelect.querySelector('option[value="bizon_center"]')?.textContent).toBe("BIZON Center");
    for (const [index, sourceForm] of sourceForms.entries()) {
      const matchingName = `Клиент ${index + 1}`;
      const otherName = `Клиент ${((index + 1) % sourceForms.length) + 1}`;
      expect(sourceSelect.querySelector(`option[value="${sourceForm}"]`)).toBeTruthy();
      fireEvent.change(sourceSelect, { target: { value: sourceForm } });
      await waitFor(() => expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1));
      expect(await screen.findByRole("heading", { name: new RegExp(`${matchingName}$`) })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: new RegExp(`${otherName}$`) })).toBeNull();
    }
  });

  it("notifies the shared navigation after a status is saved", async () => {
    mocks.session = { login: "sales", role: "sales_manager", capabilities: [] };
    const updated = {
      id: "42", status: "in_progress" as const, clientType: "company" as const, name: "Анна", phone: "+7000000",
      sourceForm: "contact", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", items: [],
    };
    mocks.listRequests.mockResolvedValue([{ ...updated, status: "new" }]);
    mocks.updateRequestStatus.mockResolvedValue(updated);
    const statusChanged = vi.fn();
    window.addEventListener("bizon-requests-changed", statusChanged);
    render(<RequestsList />);

    const statusSelect = await screen.findByLabelText("Статус заявки #42");
    fireEvent.change(statusSelect, { target: { value: "in_progress" } });

    await waitFor(() => expect(mocks.updateRequestStatus).toHaveBeenCalledWith("42", "in_progress"));
    expect(statusChanged).toHaveBeenCalledOnce();
    window.removeEventListener("bizon-requests-changed", statusChanged);
  });

  it("shows saved answers and lets a request manager requeue a final email failure", async () => {
    mocks.session = { login: "sales", role: "sales_manager", capabilities: [] };
    mocks.listRequests.mockResolvedValue([{
      id: "42", status: "new", clientType: "company", name: "Анна", phone: "+7000000",
      sourceForm: "shop_supplier", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
      items: [], formAnswers: { "Название компании": "ООО Ромашка" }, attachmentUrl: "https://media.bizontop.ru/request.pdf",
      emailNotificationStatus: "failed_final",
    }]);
    mocks.retryRequestEmailNotification.mockResolvedValue(undefined);
    render(<RequestsList />);

    const details = (await screen.findByText("Подробности")).closest("details");
    expect(details?.open).toBe(false);
    expect(screen.getByRole("link", { name: "+7000000" }).getAttribute("href")).toBe("tel:+7000000");
    fireEvent.click(screen.getByText("Подробности"));
    expect(details?.open).toBe(true);
    expect(await screen.findByText("ООО Ромашка")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Открыть файл заявки" }).getAttribute("href")).toBe("https://media.bizontop.ru/request.pdf");
    fireEvent.click(screen.getByRole("button", { name: "Повторить email" }));

    await waitFor(() => expect(mocks.retryRequestEmailNotification).toHaveBeenCalledWith("42"));
    await waitFor(() => expect(mocks.listRequests).toHaveBeenCalledTimes(2));
  });

  it("shows accessible Telegram status text and a disabled retry control for non-final states", async () => {
    mocks.session = { login: "sales", role: "sales_manager", capabilities: [] };
    const statuses = [
      ["accepted_by_telegram", "Отправлено в Telegram"],
      ["queued", "В очереди Telegram"],
      ["processing", "Отправляется в Telegram"],
      ["retry_wait", "Ожидает повторной отправки в Telegram"],
      ["failed_final", "Не удалось отправить в Telegram"],
    ] as const;
    mocks.listRequests.mockResolvedValue(statuses.map(([telegramNotificationStatus], index) => ({
      id: String(index + 1), status: "new", clientType: "company", name: `Клиент ${index + 1}`, phone: "+7000000",
      sourceForm: "contact", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
      items: [], telegramNotificationStatus,
    })));
    render(<RequestsList />);

    for (const [status, label] of statuses) {
      const icon = await screen.findByRole("img", { name: label });
      expect(icon.getAttribute("data-status")).toBe(status);
      expect(icon.getAttribute("title")).toBe(label);
      expect(icon.parentElement?.textContent).toContain(label);
    }
    const retryButtons = screen.getAllByRole("button", { name: "Повторить отправку в Телеграм" });
    expect(retryButtons).toHaveLength(statuses.length);
    expect(retryButtons.slice(0, 4).every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
    expect((retryButtons[4] as HTMLButtonElement).disabled).toBe(false);
    expect(retryButtons[4]?.getAttribute("title")).toBe("Повторить отправку в Телеграм");
  });

  it("requeues a failed Telegram notification, shows pending state, and reloads the row", async () => {
    mocks.session = { login: "sales", role: "sales_manager", capabilities: [] };
    mocks.listRequests.mockResolvedValue([{
      id: "42", status: "new", clientType: "company", name: "Анна", phone: "+7000000",
      sourceForm: "contact", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
      items: [], telegramNotificationStatus: "failed_final",
    }]);
    let finishRetry!: () => void;
    mocks.retryRequestTelegramNotification.mockImplementation(() => new Promise<void>((resolve) => { finishRetry = resolve; }));
    render(<RequestsList />);

    const button = await screen.findByRole("button", { name: "Повторить отправку в Телеграм" });
    fireEvent.click(button);
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(true));
    expect(button.getAttribute("title")).toBe("Ставим в очередь…");
    expect(mocks.retryRequestTelegramNotification).toHaveBeenCalledWith("42");

    finishRetry();
    await waitFor(() => expect(mocks.listRequests).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
  });

  it("shows a readable error when Telegram retry fails", async () => {
    mocks.session = { login: "sales", role: "sales_manager", capabilities: [] };
    mocks.listRequests.mockResolvedValue([{
      id: "42", status: "new", clientType: "company", name: "Анна", phone: "+7000000",
      sourceForm: "contact", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
      items: [], telegramNotificationStatus: "failed_final",
    }]);
    mocks.retryRequestTelegramNotification.mockRejectedValue(new Error("network"));
    render(<RequestsList />);

    fireEvent.click(await screen.findByRole("button", { name: "Повторить отправку в Телеграм" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Не удалось поставить Telegram-уведомление в очередь повторно.");
  });
});

describe("request follow-up", () => {
  const lead: LeadRequestRecord = {
    id: "1", status: "new", clientType: "company", name: "Тест", phone: "", email: "sales@local.test", preferredContact: "email",
    position: "Снабжение", sourceForm: "cart", items: [], createdAt: "", updatedAt: "",
  };
  beforeEach(() => {
    mocks.session = { login: "sales", role: "sales_manager", capabilities: [] };
    mocks.listRequests.mockResolvedValue([lead]);
  });
  it("offers a real contact when the phone is missing and exposes the customer context", async () => {
    render(<RequestsList />);
    await screen.findByText("#1 · Тест");
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    expect(screen.getByRole("link", { name: lead.email })).toHaveProperty("href", "mailto:sales@local.test");
    expect(screen.getByText("Снабжение")).toBeTruthy();
    expect(screen.getByText("Юридическое лицо")).toBeTruthy();
    expect(screen.getByText(/Связь.*Email/)).toBeTruthy();
  });
  it("reaches the fifth page of an archive and resets the page when filtering", async () => {
    mocks.listRequests.mockResolvedValue(Array.from({ length: 201 }, (_, index) => ({ ...lead, id: String(index + 1), name: "Имя " + (index + 1) })));
    render(<RequestsList />);
    for (let page = 1; page < 5; page++) {
      await screen.findByText(page + " из 5 · Заявок 201");
      fireEvent.click(screen.getByRole("button", { name: "Далее" }));
    }
    await screen.findByText("#201 · Имя 201");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Имя 11" } });
    await screen.findByText("#11 · Имя 11");
    expect(screen.queryByRole("button", { name: "Далее" })).toBeNull();
  });
  it("keeps the current filter when a previous status write finishes", async () => {
    const updated = { ...lead, status: "in_progress" as const };
    let resolve!: (row: LeadRequestRecord) => void;
    mocks.updateRequestStatus.mockReturnValueOnce(new Promise<LeadRequestRecord>((done) => { resolve = done; }));
    render(<RequestsList />);
    fireEvent.change(await screen.findByLabelText("Статус заявки #1"), { target: { value: "in_progress" } });
    fireEvent.click(screen.getByRole("button", { name: "В работе (0)" }));
    await screen.findByText("По выбранным фильтрам заявки не найдены.");
    mocks.listRequests.mockResolvedValue([updated]);
    resolve(updated);
    await screen.findByText("#1 · Тест");
    expect(screen.getByRole("button", { name: "В работе (1)" }).getAttribute("aria-pressed")).toBe("true");
  });
  it("refreshes on focus and by button without losing search", async () => {
    render(<RequestsList />);
    await screen.findByText("#1 · Тест");
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "Тест" } });
    mocks.listRequests.mockResolvedValue([{ ...lead, id: "2" }]);
    window.dispatchEvent(new Event("focus"));
    await screen.findByText("#2 · Тест");
    expect(search).toHaveProperty("value", "Тест");
    mocks.listRequests.mockResolvedValue([{ ...lead, id: "3" }]);
    fireEvent.click(screen.getByRole("button", { name: "Обновить" }));
    await screen.findByText("#3 · Тест");
  });
});
