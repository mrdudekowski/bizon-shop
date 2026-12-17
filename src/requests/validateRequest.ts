import type { IncomingRequestBody, RequestValidationError } from "./types";
import { isValidRussianInn } from "./inn";

const HONEYPOT_FIELD = "website";
const FEEDBACK_FORMS = new Set(["contact", "tire_selection", "procurement", "branding", "supplier", "delivery_quote", "warranty", "shop_delivery", "shop_warranty", "shop_supplier", "wheel_selection", "bizon_center", "hero_cta", "footer_cta"]);

function cleanString(value: unknown, maxLength = 500): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLength);
}

export type ValidationResult =
  | { ok: true; body: IncomingRequestBody }
  | { ok: false; error: RequestValidationError; message: string };

export function parseRequestBody(raw: unknown): ValidationResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      error: "invalid_request_body",
      message: "Invalid request body",
    };
  }

  return { ok: true, body: raw as IncomingRequestBody };
}

export function isHoneypotFilled(body: IncomingRequestBody): boolean {
  return Boolean(cleanString(body[HONEYPOT_FIELD], 200));
}

export function validateRequest(body: IncomingRequestBody): ValidationResult {
  if (isHoneypotFilled(body)) {
    return {
      ok: false,
      error: "honeypot_triggered",
      message: "Request rejected",
    };
  }

  const name = cleanString(body.name, 120);
  const phone = cleanString(body.phone, 40);
  const email = cleanString(body.email, 120);
  const sourceForm = cleanString(body.sourceForm, 40) ?? "custom";
  const inn = cleanString(body.inn, 20);
  if (FEEDBACK_FORMS.has(sourceForm) && body.privacyConsent !== true && body.privacyConsent !== "true") {
    return { ok: false, error: "missing_required_fields", message: "Please accept the personal data processing consent" };
  }

  if (!name) {
    return {
      ok: false,
      error: "missing_required_fields",
      message: "Please provide your name",
    };
  }

  const isQuickOrder = sourceForm === "product_quick_order";
  const requiresInn = ["contact", "tire_selection", "procurement", "branding", "supplier", "warranty", "wheel_selection", "bizon_center"].includes(sourceForm);
  if (requiresInn && (!inn || !isValidRussianInn(inn))) {
    return {
      ok: false,
      error: "missing_required_fields",
      message: "Please provide a valid INN",
    };
  }
  const isCart = sourceForm === "cart" || sourceForm === "tire_cart" || sourceForm === "shop_cart";
  const requiresPhone = isQuickOrder || requiresInn;

  if (isCart) {
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return {
        ok: false,
        error: "missing_required_fields",
        message: "Cart is empty",
      };
    }
    if (!phone) {
      return {
        ok: false,
        error: "missing_required_fields",
        message: "Please provide a phone number",
      };
    }
  } else if (requiresPhone) {
    if (!phone) {
      return {
        ok: false,
        error: "missing_required_fields",
        message: "Please provide a phone number",
      };
    }
  } else if (!phone && !email) {
    return {
      ok: false,
      error: "missing_required_fields",
      message: "Please provide a phone number or email",
    };
  }

  return { ok: true, body };
}

export { HONEYPOT_FIELD };
