import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));

import { MainChrome } from "./MainChrome";

describe("MainChrome", () => {
  it("shows the menu label and centered brand without top shortcuts", () => {
    const html = renderToStaticMarkup(createElement(MainChrome, {
      menuOpen: false,
      onMenuToggle: vi.fn(),
    }));

    expect(html).toContain(">Меню</span>");
    expect(html).toContain('aria-label="Bizon Tires — на главную"');
    expect(html).not.toContain("Каталог");
    expect(html).not.toContain("Tire IQ");
    expect(html).not.toContain("Корзина");
  });
});
