import { describe, expect, it } from "vitest";

import { normalizeRequest } from "./normalizeRequest";
import { validateRequest } from "./validateRequest";
import type { IncomingRequestBody } from "./types";

const cartSources = ["cart", "tire_cart", "shop_cart"] as const;

function body(sourceForm: string, overrides: Partial<IncomingRequestBody> = {}): IncomingRequestBody {
  return {
    sourceForm,
    sourcePage: sourceForm === "shop_cart" ? "/shop/cart" : "/cart",
    privacyConsent: true,
    name: "Alex",
    phone: "+79990000000",
    items: [{ itemType: "tire", itemId: "1", name: "Item", quantity: 1 }],
    ...overrides,
  };
}

describe("validateRequest cart sources", () => {
  it.each(cartSources)("accepts a complete %s request and preserves its normalized source", (sourceForm) => {
    const request = body(sourceForm);
    expect(validateRequest(request).ok).toBe(true);
    expect(normalizeRequest(request, {}).sourceForm).toBe(sourceForm);
  });

  it.each(cartSources)("requires items for %s", (sourceForm) => {
    expect(validateRequest(body(sourceForm, { items: [] }))).toMatchObject({
      ok: false,
      error: "missing_required_fields",
      message: "Cart is empty",
    });
  });

  it.each(cartSources)("requires a phone for %s", (sourceForm) => {
    expect(validateRequest(body(sourceForm, { phone: null, email: "a@example.com" }))).toMatchObject({
      ok: false,
      error: "missing_required_fields",
      message: "Please provide a phone number",
    });
  });

  it("requires a phone for the general contact form", () => {
    expect(validateRequest(body("contact", { phone: null, email: "a@example.com", items: [], inn: "7707083893" }))).toMatchObject({
      ok: false,
      error: "missing_required_fields",
      message: "Please provide a phone number",
    });
    expect(validateRequest(body("contact", { phone: "+79990000000", email: null, items: [], inn: "7707083893" })).ok).toBe(true);
  });

  it("requires affirmative consent for feedback forms and records its evidence", () => {
    expect(validateRequest(body("contact", { privacyConsent: false, inn: "7707083893" }))).toMatchObject({ ok: false, error: "missing_required_fields" });
    expect(normalizeRequest(body("contact", { inn: "7707083893" }), {}).formAnswers).toMatchObject({ "Согласие на обработку персональных данных": "Дано" });
    expect(validateRequest(body("shop_cart", { privacyConsent: false })).ok).toBe(true);
  });

  it("requires a valid INN for universal contact and tire inquiry forms", () => {
    for (const sourceForm of ["contact", "tire_selection"]) {
      expect(validateRequest(body(sourceForm, { inn: null }))).toMatchObject({
        ok: false,
        error: "missing_required_fields",
        message: "Please provide a valid INN",
      });
      expect(validateRequest(body(sourceForm, { inn: "1234567890" }))).toMatchObject({
        ok: false,
        error: "missing_required_fields",
        message: "Please provide a valid INN",
      });
      expect(validateRequest(body(sourceForm, { inn: "500100732258" }))).toMatchObject({
        ok: false,
        error: "missing_required_fields",
        message: "Please provide a valid INN",
      });
    }
  });

  it("requires a valid INN for BIZON Center inquiries", () => {
    expect(validateRequest(body("bizon_center", { inn: null }))).toMatchObject({
      ok: false,
      error: "missing_required_fields",
      message: "Please provide a valid INN",
    });
    expect(validateRequest(body("bizon_center", { inn: "7707083893" })).ok).toBe(true);
  });

  it.each(["branding", "procurement", "supplier", "warranty"])(
    "requires a phone for the standard %s form even when email is supplied",
    (sourceForm) => {
      expect(validateRequest(body(sourceForm, {
        phone: null,
        email: "test@example.com",
        inn: "7707083893",
      }))).toMatchObject({
        ok: false,
        error: "missing_required_fields",
        message: "Please provide a phone number",
      });
    },
  );

  it("accepts valid 10- and 12-digit INNs for contact inquiries", () => {
    expect(validateRequest(body("contact", { inn: "7707083893" })).ok).toBe(true);
    expect(validateRequest(body("tire_selection", { inn: "500100732259" })).ok).toBe(true);
  });

  it("keeps BIZON Shop cart validation independent from INN", () => {
    expect(validateRequest(body("shop_cart", { sourcePage: "/shop/cart", inn: null })).ok).toBe(true);
  });

  it.each(["tire_selection", "wheel_selection"]) ("requires a phone for %s", (sourceForm) => {
    expect(validateRequest(body(sourceForm, { phone: null, email: "a@example.com", items: [], inn: "7707083893" }))).toMatchObject({
      ok: false,
      error: "missing_required_fields",
      message: "Please provide a phone number",
    });
    expect(validateRequest(body(sourceForm, { email: null, items: [], inn: "7707083893" })).ok).toBe(true);
  });
});
