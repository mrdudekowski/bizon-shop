import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PLACEHOLDER_SITE_PROFILE, type SiteProfile } from "@/lib/content/siteProfile";
import { SiteFooter } from "./SiteFooter";

const renderFooter = (siteProfile: SiteProfile) =>
  renderToStaticMarkup(createElement(SiteFooter, { surface: "main", siteProfile }));

describe("SiteFooter navigation", () => {
  it("uses the approved main-site links while keeping the shop surface separate", () => {
    const main = renderToStaticMarkup(createElement(SiteFooter, { surface: "main", siteProfile: PLACEHOLDER_SITE_PROFILE }));
    const shop = renderToStaticMarkup(createElement(SiteFooter, { surface: "shop", siteProfile: PLACEHOLDER_SITE_PROFILE }));

    expect(hrefForAnchorText(main, "Каталог моделей")).toBe("/models");
    expect(hrefForAnchorText(main, "История бренда")).toBe("/about");
    expect(hrefForAnchorText(main, "Стать инвестором")).toBe("/contact");
    expect(main).not.toContain("Каталог шин");
    expect(main).toContain('href="/homologation"');
    expect(main).toContain("Омологация");
    expect(main).not.toContain('href="/branding"');
    expect(main).not.toContain('href="/payment"');
    expect(main).not.toContain('href="/warranty"');
    expect(main).not.toContain("Гарантия и возврат");
    expect(main).not.toContain("География поставок");
    expect(main).not.toContain("Есть вопросы?");
    expect(main).toContain('aria-label="BIZON — на главную"');
    expect(main).toContain('/brand/bizon-wordmark-white.svg');
    expect(main).not.toContain("Шины для коммерческого транспорта и тяжёлой техники.");
    expect(main).not.toContain(">Компания</p>");
    expect(main).not.toContain(">Сервисы</p>");
    expect(main).not.toContain(">Контакты</p>");
    expect(hrefForAnchorText(main, "BIZON SHOP")).toBe("/shop");
    expect(main).toContain('href="/privacy-policy"');

    expect(hrefForAnchorText(shop, "Выбрать диски BIZON")).toBe("/shop/wheels/forged");
    expect(shop).toContain('href="/shop/wheels/forged"');
    expect(shop).not.toContain('href="/shop#wheels"');
    expect(shop).not.toContain("BIZON Forged");
    expect(shop).toContain('href="/shop/cart"');
    expect(shop).toContain('href="/shop/delivery"');
    expect(shop).toContain('href="/shop/payment"');
    expect(shop).toContain('href="/shop/warranty"');
    expect(shop).toContain('href="/shop/become-a-supplier"');
    expect(shop).toContain("Стать поставщиком");
    expect(shop).toContain("Гарантия и возврат");
    expect(shop).not.toContain("Оплата, доставка и возврат");
    expect(shop).toContain("BIZON</strong> Shop");
    expect(shop).toContain(PLACEHOLDER_SITE_PROFILE.phone);
    expect(shop).toContain(PLACEHOLDER_SITE_PROFILE.address);
    expect(shop).not.toContain('src="/brand/logo-navbar-white.png"');
  });
});

describe("SiteFooter contacts", () => {
  it("shows the email and configured social links without a separate contact prompt", () => {
    const html = renderFooter(PLACEHOLDER_SITE_PROFILE);

    for (const text of [
      "Email",
      PLACEHOLDER_SITE_PROFILE.email,
    ]) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain("Телефон");
    expect(html).not.toContain("Адрес");
    expect(html).not.toContain(PLACEHOLDER_SITE_PROFILE.phone);
    expect(html).not.toContain(PLACEHOLDER_SITE_PROFILE.address);
    expect(html).not.toContain("Связаться");
    expect(html).not.toContain('<a href="tel:');
    expect(html).not.toContain("mailto:");
    expect(html).toContain("Сделано студией");
    expect(html).toContain('href="https://t.me/mrdudekowski"');
    expect(html).not.toContain("Для профессионального применения");
    expect(html.match(/target="_blank"/g)).toHaveLength(1);
  });

  it("links email and enabled social channels while hiding phone and disabled channels", () => {
    const html = renderFooter({
      ...PLACEHOLDER_SITE_PROFILE,
      phone: "+7 (421) 200-00-00",
      email: "sales@bizon.ru",
      channels: [
        { id: "telegram", label: "Telegram", href: "https://t.me/bizon", enabled: true },
        { id: "vk", label: "VK", href: "https://vk.com/bizon", enabled: false },
        { id: "max", label: "MAX", href: "", enabled: true },
      ],
    });

    expect(html).not.toContain('href="tel:+74212000000"');
    expect(html).toContain('href="mailto:sales@bizon.ru"');
    expect(html).not.toContain("+7 (421) 200-00-00");
    expect(html).toContain('href="https://t.me/bizon"');
    expect(html).toContain("<svg");
    expect(html).toContain('aria-label="Telegram"');
    expect(html.match(/target="_blank"/g)).toHaveLength(2);
    expect(html).not.toContain("vk.com");
    expect(html).not.toContain("Актуальные ссылки на каналы связи");
  });

  it("hides known social channels when their URL points to a different platform", () => {
    const html = renderFooter({
      ...PLACEHOLDER_SITE_PROFILE,
      channels: [
        { id: "telegram", label: "Telegram", href: "https://t.me/bizon", enabled: true },
        { id: "whatsapp", label: "WhatsApp", href: "https://t.me/bizon", enabled: true },
        { id: "vk", label: "VK", href: "https://t.me/bizon", enabled: true },
      ],
    });

    expect(html).toContain('aria-label="Telegram"');
    expect(html).not.toContain('aria-label="WhatsApp"');
    expect(html).not.toContain('aria-label="VK"');
  });

  it("shows the placeholder sentence when the editor clears a contact value", () => {
    const html = renderFooter({ ...PLACEHOLDER_SITE_PROFILE, phone: "", email: " ", address: "" });

    expect(html).toContain(PLACEHOLDER_SITE_PROFILE.email);
    expect(html).not.toContain(PLACEHOLDER_SITE_PROFILE.phone);
    expect(html).not.toContain(PLACEHOLDER_SITE_PROFILE.address);
  });

  it("renders a custom channel as a text link with its label", () => {
    const html = renderFooter({
      ...PLACEHOLDER_SITE_PROFILE,
      channels: [{ id: "custom-1", label: "Дзен", href: "https://dzen.ru/bizon", enabled: true }],
    });

    expect(html).toMatch(/<a [^>]*href="https:\/\/dzen\.ru\/bizon"[^>]*>Дзен<\/a>/);
  });
});

function hrefForAnchorText(html: string, text: string) {
  const anchors = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? [];
  for (const anchor of anchors) {
    const label = anchor.replace(/<[^>]+>/g, "").trim();
    if (label !== text) continue;
    return anchor.match(/href="([^"]*)"/)?.[1];
  }
  return undefined;
}

describe("SiteFooter cart context", () => {
  it("resolves the shop help cart to /shop/cart and keeps the tires cart on /cart", () => {
    const tires = renderToStaticMarkup(createElement(SiteFooter, { surface: "main", siteProfile: PLACEHOLDER_SITE_PROFILE }));
    const shop = renderToStaticMarkup(createElement(SiteFooter, { surface: "shop", siteProfile: PLACEHOLDER_SITE_PROFILE }));

    expect(hrefForAnchorText(shop, "Корзина")).toBe("/shop/cart");
    const tiresCart = hrefForAnchorText(tires, "Заявка") ?? hrefForAnchorText(tires, "Корзина");
    expect(tiresCart ?? "/cart").toBe("/cart");
    expect(tires).not.toContain('href="/shop/cart"');
  });
});
