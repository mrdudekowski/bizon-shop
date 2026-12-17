import { describe, expect, it } from "vitest";

import type { StubPageDraft } from "@/admin/domain/types";
import { PAGE_LABELS } from "./pageLabels";
import { pageListSurface, pageShowsRequestForm, retiredPageReplacement, twinPageKey } from "./textPageDraft";

describe("page list surfaces", () => {
  it("keeps one shared page, splits the twins, and retires the old addresses", () => {
    expect(pageListSurface("contact")).toBe("shared");
    expect(pageListSurface("about")).toBe("shared");
    expect(PAGE_LABELS.about).toBe("История бренда");
    expect(pageListSurface("privacy-policy")).toBe("shared");
    expect(pageListSurface("delivery")).toBe("tires");
    expect(PAGE_LABELS.delivery).toBe("Восстановление и утилизация");
    expect(pageListSurface("shop-delivery")).toBe("shop");
    expect(PAGE_LABELS["shop-delivery"]).toBe("Доставка");
    expect(pageListSurface("branding")).toBe("tires");
    expect(PAGE_LABELS.branding).toBe("Омологация");
    expect(pageListSurface("bizon-center")).toBe("tires");
    expect(PAGE_LABELS["bizon-center"]).toBe("BIZON Center");
    expect(pageListSurface("home")).toBe("tires");
    expect(pageListSurface("shop-home")).toBe("shop");
    expect(pageListSurface("delivery-geography")).toBeNull();
    expect(retiredPageReplacement("delivery-geography")).toBe("delivery");
    expect(retiredPageReplacement("shop-delivery-returns")).toBe("shop-delivery");
    expect(retiredPageReplacement("delivery")).toBeNull();
  });

  it("keeps recovery separate from the Shop delivery editor and removes its delivery form", () => {
    expect(twinPageKey("delivery")).toBeNull();
    expect(twinPageKey("shop-delivery")).toBeNull();
    const makeDraft = (id: "delivery" | "shop-delivery"): StubPageDraft => ({
      id,
      seoTitle: "",
      seoDescription: "",
      hero: { eyebrow: "", title: "", lead: "" },
      documents: [],
      form: { successMessage: "", fields: [] },
    });
    expect(pageShowsRequestForm(makeDraft("delivery"))).toBe(false);
    expect(pageShowsRequestForm(makeDraft("shop-delivery"))).toBe(true);
  });
});
