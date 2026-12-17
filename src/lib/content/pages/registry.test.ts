import { describe, expect, it } from "vitest";

import { getPageRegistryEntry } from "./registry";

describe("page registry service titles", () => {
  it("renames the company page to brand history without changing its route", () => {
    expect(getPageRegistryEntry("about")).toMatchObject({ title: "История бренда", path: "/about" });
  });

  it("keeps shop delivery distinct and maps the tire-site CMS record to recovery", () => {
    expect(getPageRegistryEntry("shop-delivery").title).toBe("Доставка BIZON Shop");
    expect(getPageRegistryEntry("shop-payment").title).toBe("Оплата BIZON Shop");
    expect(getPageRegistryEntry("shop-warranty").title).toBe("Гарантия и возврат BIZON Shop");
    expect(getPageRegistryEntry("shop-become-a-supplier").title).toBe("Поставщикам BIZON Shop");
    expect(getPageRegistryEntry("delivery").title).toBe("Восстановление и утилизация");
    expect(getPageRegistryEntry("delivery").path).toBe("/recovery");
    expect(getPageRegistryEntry("delivery").title).not.toBe(getPageRegistryEntry("shop-delivery").title);
    expect(getPageRegistryEntry("shop-delivery").description).toContain("BIZON Shop");
    expect(getPageRegistryEntry("branding").title).toBe("Омологация");
    expect(getPageRegistryEntry("branding").path).toBe("/homologation");
    expect(getPageRegistryEntry("bizon-center")).toMatchObject({ title: "BIZON Center", path: "/bizon-center" });
  });
});
