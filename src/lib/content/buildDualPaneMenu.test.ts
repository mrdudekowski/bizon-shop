import { describe, expect, it } from "vitest";

import { ROUTES } from "@/constants/navigation";
import type { CmsTireType } from "@/lib/content/types";
import { buildMainDualPaneMenuSections, buildShopDualPaneMenuSections } from "./buildDualPaneMenu";

describe("company links in the storefront menus", () => {
  it("builds the protocol-approved BIZON menu hierarchy", () => {
    const sections = buildMainDualPaneMenuSections({ tireTypes: [] });
    const sectionById = Object.fromEntries(sections.map((section) => [section.id, section]));

    expect(sections.map((section) => section.id)).toEqual([
      "models",
      "cooperation",
      "shop",
      "tire-iq",
      "bizon",
    ]);
    expect(sectionById.cooperation).toMatchObject({
      label: "Сотрудничество",
      items: [
        { title: "Найти дилера", href: ROUTES.bizonCenter },
        { title: "Омологация", href: ROUTES.homologation },
        { title: "Восстановление и утилизация", href: ROUTES.recovery },
      ],
    });
    expect(sectionById.cooperation?.items).toContainEqual({
      id: "find-dealer",
      title: "Найти дилера",
      href: ROUTES.bizonCenter,
    });
    expect(sectionById["bizon-center"]).toBeUndefined();
    expect(sectionById.shop).toMatchObject({ label: "BIZON Shop", href: ROUTES.shop, items: [] });
    expect(sectionById["tire-iq"]).toMatchObject({ label: "Tire IQ", href: ROUTES.tireIq, items: [] });
    expect(sectionById.bizon).toMatchObject({
      label: "BIZON",
      items: [
        { title: "История бренда", href: ROUTES.about },
        { title: "Контакты", href: ROUTES.contact },
        { title: "Стать поставщиком", href: ROUTES.supplier },
      ],
    });
    expect(sectionById.cooperation?.items.some((item) => item.title === "Связаться с нами")).toBe(false);
    expect(sectionById.bizon?.items.some((item) => item.title === "Гарантия и возврат")).toBe(false);
    expect(sectionById.models?.items.some((item) => item.title === "Все модели")).toBe(false);
  });

  it("groups the four BIZON SHOP pages under About and uses shop routes", () => {
    const about = buildShopDualPaneMenuSections({ wheels: [], categories: [] })
      .find((section) => section.id === "buyers");

    expect(about?.label).toBe("О компании");
    expect(about?.items.map((item) => item.href)).toEqual([
      ROUTES.shopDelivery,
      ROUTES.shopPayment,
      ROUTES.shopWarranty,
      ROUTES.shopSupplier,
      "/contact",
    ]);
  });
});

describe("runtime tire model menu links", () => {
  it("uses the CMS category name instead of the descriptive route slug", () => {
    const sections = buildMainDualPaneMenuSections({
      tireTypes: [
        { slug: "pcr-legkovye-shiny", name: "PCR", description: "", shortDescription: "", sortOrder: 0, showInMenu: true },
      ],
    });

    expect(sections.find((section) => section.id === "models")?.items).toMatchObject([
      { title: "PCR", href: "/models/pcr-legkovye-shiny" },
    ]);
  });

  it("omits published tire direction cards when showInMenu is false", () => {
    const sections = buildMainDualPaneMenuSections({
      tireTypes: [
        { slug: "tbr", name: "TBR", description: "", shortDescription: "", sortOrder: 0, showInMenu: true },
        { slug: "otr", name: "OTR", description: "", shortDescription: "", sortOrder: 1, showInMenu: false },
      ],
    });

    expect(sections.find((section) => section.id === "models")?.items.map((item) => item.id)).toEqual(["tbr"]);
  });

  it("shows published tire type cards in CMS order with count and description", () => {
    const tireTypes = [
      { slug: "otr", name: "OTR", description: "description", shortDescription: "short", sortOrder: 5, showInMenu: true, imageUrl: "/otr.jpg", imageFocalX: 0.3 },
      { slug: "tbr", name: "TBR", description: "description", shortDescription: "short", sortOrder: 1, showInMenu: true, imageUrl: "/tbr.jpg", imageFocalY: 0.7 },
    ] as CmsTireType[];
    const sections = buildMainDualPaneMenuSections({
      tireTypes,
      modelCounts: { otr: 2, tbr: 4 },
    });
    const catalog = sections.find((section) => section.id === "models");

    expect(sections.map((section) => section.id)).toEqual(["models", "cooperation", "shop", "tire-iq", "bizon"]);
    expect(catalog?.label).toBe("Каталог моделей");
    expect(catalog?.footerLink).toBeUndefined();
    expect(catalog?.items).toEqual([
      { id: "otr", title: "OTR", href: "/models/otr", imageUrl: "/otr.jpg", description: "short", modelCount: 2, cardStyle: "tire-direction", imageFocalX: 0.3 },
      { id: "tbr", title: "TBR", href: "/models/tbr", imageUrl: "/tbr.jpg", description: "short", modelCount: 4, cardStyle: "tire-direction", imageFocalY: 0.7 },
    ]);
    expect(sections.find((section) => section.id === "tire-iq")?.label).toBe("Tire IQ");
    expect(sections.find((section) => section.id === "cooperation")?.items)
      .toContainEqual({ id: "homologation", title: "Омологация", href: ROUTES.homologation });
    expect(sections.filter((section) => section.href === ROUTES.bizonCenter)).toHaveLength(0);
  });
});
