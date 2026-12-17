import { describe, expect, it } from "vitest";
import {
  buildMainDualPaneMenuSections,
  buildShopDualPaneMenuSections,
} from "./buildDualPaneMenu";
import type { CmsWheelModel } from "./types";

describe("buildMainDualPaneMenuSections", () => {
  it("keeps the protocol-approved order and direct links for informational areas", () => {
    const sections = buildMainDualPaneMenuSections({ tireTypes: [] });

    expect(sections.map((section) => section.id)).toEqual([
      "models",
      "cooperation",
      "shop",
      "tire-iq",
      "bizon-center",
      "bizon",
    ]);
    expect(sections.find((section) => section.id === "bizon-center")).toMatchObject({ href: "/bizon-center", items: [] });
    expect(sections.find((section) => section.id === "shop")).toMatchObject({ href: "/shop", items: [] });
    expect(sections.find((section) => section.id === "tire-iq")).toMatchObject({ href: "/tire-iq", items: [] });
    expect(sections.find((section) => section.id === "bizon")).toMatchObject({
      label: "BIZON",
      items: [
        { title: "История бренда", href: "/about" },
        { title: "Контакты", href: "/contact" },
        { title: "Стать поставщиком", href: "/become-a-supplier" },
      ],
    });
    expect(sections.find((section) => section.id === "cooperation")).toMatchObject({
      label: "Сотрудничество",
      items: [
        { title: "Найти дилера", href: "/bizon-center" },
        { title: "Омологация", href: "/homologation" },
        { title: "Восстановление и утилизация", href: "/recovery" },
      ],
    });
  });

  it("does not render a second-level article list under Tire IQ", () => {
    const sections = buildMainDualPaneMenuSections({ tireTypes: [] });
    const tireIq = sections.find((section) => section.id === "tire-iq");
    expect(tireIq).toMatchObject({ href: "/tire-iq", items: [] });
    expect(tireIq?.footerLink).toBeUndefined();
  });

  it("keeps tire types in CMS-provided order without client-side sorting", () => {
    const sections = buildMainDualPaneMenuSections({
      tireTypes: [
        { slug: "otr", name: "OTR", description: "", shortDescription: "", sortOrder: 2, showInMenu: true },
        { slug: "tbr", name: "TBR", description: "", shortDescription: "", sortOrder: 1, showInMenu: true },
      ],
    });
    expect(sections[0]?.items.map((item) => item.href)).toEqual(["/models/otr", "/models/tbr"]);
  });

  it("keeps the published CMS image for direction cards", () => {
    const sections = buildMainDualPaneMenuSections({
      tireTypes: [{ slug: "tbr", name: "TBR", description: "", shortDescription: "", sortOrder: 0, showInMenu: true, imageUrl: "/cms-tbr.jpg" }],
    });
    expect(sections[0]?.items[0]?.imageUrl).toBe("/cms-tbr.jpg");
  });
});

describe("buildShopDualPaneMenuSections", () => {
  it("defaults wheels section first with footer", () => {
    const wheel = {
      id: "w1",
      slug: "atlas",
      name: "Atlas",
      wheelTypeSlug: "forged",
      wheelTypeName: "Forged",
      descriptionShort: "",
      descriptionLong: "",
      gallery: [],
      showInMenu: true,
      menuOrder: 0,
      imageUrl: "/wheel.png",
      constructionMethod: "forged",
    } as CmsWheelModel;

    const sections = buildShopDualPaneMenuSections({
      wheels: [wheel],
      categoryIcons: { accessories: "/cms/accessories-icon.webp" },
      categories: [
        {
          slug: "accessories",
          name: "Аксессуары",
          description: "Acc",
          showInMenu: true,
          sortOrder: 1,
        },
      ],
    });

    expect(sections.map((section) => section.id)).toEqual([
      "wheels",
      "categories",
      "buyers",
      "bizon-tires",
    ]);
    expect(sections[0]?.footerLink?.href).toBe("/shop/wheels/forged");
    expect(sections[0]?.items[0]?.href).toBe("/shop/wheels/forged/atlas");
    expect(sections.find((section) => section.id === "bizon-tires")).toMatchObject({
      href: "/",
      items: [],
    });
    const categoryItems = sections.find((section) => section.id === "categories")?.items ?? [];
    expect(categoryItems.find((item) => item.id === "accessories")?.iconUrl).toBe("/cms/accessories-icon.webp");
    expect(categoryItems.find((item) => item.id === "all-categories")?.iconUrl).toBeUndefined();
    expect(sections.find((section) => section.id === "buyers")?.items.map((item) => ({
      title: item.title,
      href: item.href,
    }))).toEqual([
      { title: "Доставка", href: "/shop/delivery" },
      { title: "Оплата", href: "/shop/payment" },
      { title: "Гарантия и возврат", href: "/shop/warranty" },
      { title: "Стать поставщиком", href: "/shop/become-a-supplier" },
      { title: "Связаться с BIZON", href: "/contact" },
    ]);
  });
});
