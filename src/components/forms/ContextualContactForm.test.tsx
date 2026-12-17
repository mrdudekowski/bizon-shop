// @vitest-environment happy-dom
import { act, createElement, type ComponentProps, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/contact",
}));

vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children: ReactNode }) =>
    createElement("a", { href, className }, children),
}));

vi.mock("@/lib/requests/submitRequest", () => ({
  submitRequest: vi.fn(),
}));

import { submitRequest } from "@/lib/requests/submitRequest";
import { resolveContactIntent } from "@/lib/requests/contactIntent";
import { ContextualContactForm } from "./ContextualContactForm";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function installMatchMedia(tabletLayout = false) {
  document.documentElement.style.setProperty("--breakpoint-tablet-layout", "48rem");
  window.matchMedia = ((query: string) => ({
    matches: query === "(width >= 48rem)" && tabletLayout,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() {
      return false;
    },
  })) as typeof window.matchMedia;
}

function setControl(host: ParentNode, name: string, value: string) {
  const field = host.querySelector(`[name="${name}"]`);
  if (!(field instanceof HTMLInputElement) && !(field instanceof HTMLTextAreaElement)) {
    throw new Error(`missing ${name}`);
  }
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function acceptConsent(host: ParentNode) {
  const checkbox = host.querySelector<HTMLInputElement>("input[name='privacyConsent']");
  if (!checkbox) throw new Error("missing privacy consent checkbox");
  checkbox.click();
}

describe("ContextualContactForm", () => {
  let host: HTMLDivElement;
  let root: Root;

  afterEach(async () => {
    await act(async () => {
      root?.unmount();
    });
    host?.remove();
    vi.mocked(submitRequest).mockReset();
  });

  async function renderForm(props: ComponentProps<typeof ContextualContactForm> = {}, tabletLayout = false) {
    installMatchMedia(tabletLayout);
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root.render(createElement(ContextualContactForm, props));
    });
  }

  it("announces success on a stable focus target", async () => {
    vi.mocked(submitRequest).mockResolvedValue({
      ok: true,
      requestId: "req-9",
      message: "Принято",
    });
    await renderForm({ intent: resolveContactIntent(new URLSearchParams("subject=branding")) });
    await act(async () => {
      setControl(host, "name", "Анна");
      setControl(host, "phone", "+7 900 000-00-00");
      setControl(host, "inn", "7707083893");
      acceptConsent(host);
    });

    const form = host.querySelector("form");
    if (!(form instanceof HTMLFormElement)) throw new Error("form missing");
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    const status = host.querySelector("#contextual-contact-success");
    expect(submitRequest).toHaveBeenCalledTimes(1);
    expect(vi.mocked(submitRequest).mock.calls[0]?.[0]).toMatchObject({
      sourceForm: "branding",
      formContract: "standard",
    });
    expect(status?.getAttribute("role")).toBe("status");
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect(status?.querySelector("h2")?.textContent).toBe("Спасибо за вашу заявку!");
    const successCopy = Array.from(status?.querySelectorAll(":scope > p:not(.eyebrow)") ?? [])
      .map((paragraph) => paragraph.textContent?.trim() ?? "");
    expect(successCopy).toEqual([
      "Ваша заявка успешно отправлена. Наш менеджер свяжется с вами в ближайшее время.",
      "А пока приглашаем вас познакомиться поближе с сообществом BIZON и заглянуть в BIZON SHOP — пространство фирменных товаров и аксессуаров.",
    ]);
    expect(Array.from(status?.querySelectorAll("strong") ?? []).map((item) => item.textContent)).toEqual([
      "BIZON",
      "BIZON SHOP",
    ]);
    const shopLink = status?.querySelector("a.btn-accent");
    expect(shopLink?.getAttribute("href")).toBe("/shop");
    expect(shopLink?.textContent).toBe("Перейти в бизон шоп");
    expect(document.activeElement).toBe(status);
  });

  it("opens procurement details at the shared tablet layout threshold", async () => {
    await renderForm({ intent: resolveContactIntent(new URLSearchParams("subject=procurement")) }, true);

    const summary = Array.from(host.querySelectorAll("summary")).find((item) => item.textContent?.includes("Добавить детали"));
    const details = summary?.parentElement;
    expect(details?.tagName).toBe("DETAILS");
    expect((details as HTMLDetailsElement | undefined)?.open).toBe(true);
  });

  it("requires a phone number and keeps email optional", async () => {
    await renderForm();
    const email = host.querySelector("input[name='email']");
    const phone = host.querySelector("input[name='phone']");
    if (!(email instanceof HTMLInputElement) || !(phone instanceof HTMLInputElement)) throw new Error("fields missing");
    expect(phone.required).toBe(true);
    expect(email.required).toBe(false);
    expect((host.querySelector("input[name='inn']") as HTMLInputElement | null)?.required).toBe(true);
    expect(host.querySelector<HTMLInputElement>("input[name='privacyConsent']")?.required).toBe(true);
    expect(host.querySelector<HTMLInputElement>("input[name='privacyConsent']")?.checked).toBe(false);

    await act(async () => {
      setControl(host, "phone", "+7 900 000-00-00");
    });
    expect(email.required).toBe(false);
    expect(phone.closest("label")?.textContent).toContain("Телефон");
    expect(email.closest("label")?.textContent).toContain("Email");

    vi.mocked(submitRequest).mockRejectedValue(new Error("Сервер недоступен"));
    const form = host.querySelector("form");
    if (!(form instanceof HTMLFormElement)) throw new Error("form missing");
    await act(async () => {
      setControl(host, "name", "Анна");
      setControl(host, "inn", "7707083893");
      acceptConsent(host);
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    const alert = host.querySelector("[role='alert']");
    expect(alert?.textContent).toContain("Сервер недоступен");
    expect(form.contains(alert)).toBe(true);
    expect(host.querySelector("input[name='name']")).not.toBeNull();
  });

  it("keeps the approved contact eyebrow and main heading hierarchy", async () => {
    await renderForm();
    const heading = host.querySelector("h2");
    expect(heading?.previousElementSibling?.textContent).toBe("Связаться с BIZON");
    expect(heading?.textContent).toBe("Обсудим вашу задачу");
  });

  it("sends INN and selected tire model in the universal inquiry", async () => {
    vi.mocked(submitRequest).mockResolvedValue({ ok: true, requestId: "req-model", message: "Принято" });
    await renderForm({
      intent: {
        ...resolveContactIntent(new URLSearchParams("subject=tire-selection")),
        item: {
          itemType: "tire",
          itemId: "188",
          name: "BIZON DSR188",
          slug: "dsr188",
          parentSlug: "tbr",
          url: "/models/tbr/dsr188",
          quantity: 1,
          priceOnRequest: true,
        },
      },
    });
    const form = host.querySelector("form");
    if (!(form instanceof HTMLFormElement)) throw new Error("form missing");
    await act(async () => {
      setControl(host, "name", "Анна");
      setControl(host, "phone", "+7 900 000-00-00");
      setControl(host, "inn", "7707083893");
      acceptConsent(host);
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(host.querySelector("#contextual-contact-success h2")?.textContent).toBe("Спасибо за вашу заявку!");
    expect(submitRequest).toHaveBeenCalledWith(expect.objectContaining({
      sourceForm: "tire_selection",
      body: expect.objectContaining({
        inn: "7707083893",
        items: [expect.objectContaining({ itemType: "tire", itemId: "188", name: "BIZON DSR188" })],
      }),
    }));
  });

  it("rejects an INN with an invalid check digit before submitting", async () => {
    await renderForm();
    const form = host.querySelector("form");
    if (!(form instanceof HTMLFormElement)) throw new Error("form missing");
    await act(async () => {
      setControl(host, "name", "Анна");
      setControl(host, "phone", "+7 900 000-00-00");
      setControl(host, "inn", "7707083894");
      acceptConsent(host);
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(submitRequest).not.toHaveBeenCalled();
    expect(host.querySelector("[role='alert']")?.textContent).toContain("контрольными цифрами");
  });

  it("sends selected tire filters with the request while keeping the visitor comment", async () => {
    vi.mocked(submitRequest).mockResolvedValue({ ok: true, requestId: "req-filter", message: "Принято" });
    await renderForm({
      intent: resolveContactIntent(new URLSearchParams("subject=tire-selection")),
      introCopy: {
        heading: "Не нашли подходящую модель?",
        description: "Оставьте свои контакты, и наш менеджер свяжется с вами, чтобы помочь с подбором.",
      },
      selectionDetails: "Параметры фильтрации:\nТипоразмер: 315/80R22.5",
    });

    const form = host.querySelector("form");
    if (!(form instanceof HTMLFormElement)) throw new Error("form missing");
    await act(async () => {
      setControl(host, "name", "Анна");
      setControl(host, "phone", "+7 900 000-00-00");
      setControl(host, "inn", "7707083893");
      setControl(host, "comment", "Нужна консультация по срокам");
      acceptConsent(host);
    });
    expect(host.textContent).toContain("Не нашли подходящую модель?");
    expect(host.textContent).toContain("Оставьте свои контакты, и наш менеджер свяжется с вами, чтобы помочь с подбором.");
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(submitRequest).toHaveBeenCalledWith(expect.objectContaining({
      sourceForm: "tire_selection",
      body: expect.objectContaining({
        message: "Параметры фильтрации:\nТипоразмер: 315/80R22.5\n\nНужна консультация по срокам",
      }),
    }));
  });
});
