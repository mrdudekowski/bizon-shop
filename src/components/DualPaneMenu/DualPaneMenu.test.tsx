// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => createElement("img", props),
}));

import { DualPaneMenu } from "./DualPaneMenu";

const menu = {
  defaultSectionId: "models",
  sections: [
    {
      id: "models",
      label: "Каталог моделей",
      pane: "gallery" as const,
      items: [{ id: "tbr", title: "TBR", href: "/models/tbr", imageUrl: "/tbr.jpg", cardStyle: "tire-direction" as const }],
    },
  ],
};

describe("DualPaneMenu focus transfer", () => {
  let host: HTMLDivElement;
  let root: Root;

  afterEach(async () => {
    await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
  });

  it("moves focus from the selected section into its newly active pane", async () => {
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function getClientRects() {
      if (this.closest("[inert], [hidden]") || this.closest('[aria-hidden="true"]')) {
        return [] as unknown as DOMRectList;
      }
      return [new DOMRect(0, 0, 1, 1)] as unknown as DOMRectList;
    });
    window.matchMedia = vi.fn((query: string) => ({
      media: query,
      matches: query === "(max-width: 767px)" || query === "(max-width: 768px)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;

    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const props = { onClose: vi.fn(), menu, context: "main" as const };

    await act(async () => root.render(createElement(DualPaneMenu, { ...props, isOpen: false })));
    await act(async () => root.render(createElement(DualPaneMenu, { ...props, isOpen: true })));
    const section = host.querySelector<HTMLButtonElement>('button[aria-controls]');
    expect(section?.textContent).toContain("Каталог моделей");

    await act(async () => {
      section?.focus();
      section?.click();
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

    const activePane = section?.getAttribute("aria-controls")
      ? document.getElementById(section.getAttribute("aria-controls") as string)
      : null;
    expect(host.querySelector("#burger-menu")?.getAttribute("data-mobile-view")).toBe("pane");
    expect(activePane?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.textContent).toContain("Назад");
    expect(document.activeElement?.closest("[inert]")).toBeNull();
  });

  it("renders direction cards with only image and title and links to the category catalog", async () => {
    window.matchMedia = vi.fn((query: string) => ({
      media: query,
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;

    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const directionMenu = { ...menu, sections: [{ ...menu.sections[0], items: [
      { id: "tbr", title: "TBR", href: "/models/tbr", imageUrl: "/tbr.jpg", description: "Магистральные и региональные грузовые шины", modelCount: 3, cardStyle: "tire-direction" as const },
    ] }] };

    await act(async () => root.render(createElement(DualPaneMenu, { isOpen: false, onClose: vi.fn(), menu: directionMenu })));
    await act(async () => root.render(createElement(DualPaneMenu, { isOpen: true, onClose: vi.fn(), menu: directionMenu })));

    const card = host.querySelector<HTMLAnchorElement>('a[data-tire-direction-card]');
    expect(card?.getAttribute("href")).toBe("/models/tbr");
    expect(card?.textContent).toContain("TBR");
    expect(card?.textContent).toContain("3 модели");
    expect(card?.textContent).not.toContain("доступно к заказу");
    expect(card?.textContent).toContain("Магистральные и региональные грузовые шины");
    expect(card?.querySelector("img")?.getAttribute("src")).toBe("/tbr.jpg");
  });

  it("formats wheel model names in the Shop burger gallery", async () => {
    window.matchMedia = vi.fn((query: string) => ({
      media: query,
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;

    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const shopMenu = {
      defaultSectionId: "models",
      sections: [{
        id: "models",
        label: "Модели дисков",
        pane: "gallery" as const,
        items: [{ id: "ember", title: "BIZON Ember", href: "/shop/wheels/forged/ember" }],
      }],
    };
    const props = { onClose: vi.fn(), menu: shopMenu, context: "shop" as const };

    await act(async () => root.render(createElement(DualPaneMenu, { ...props, isOpen: false })));
    await act(async () => root.render(createElement(DualPaneMenu, { ...props, isOpen: true })));

    const title = host.querySelector('a[href="/shop/wheels/forged/ember"]');
    expect(title?.querySelector("[data-brand]")?.textContent).toBe("BIZON");
    expect(title?.querySelector("[data-model]")?.textContent).toBe("Ember");
  });
});
