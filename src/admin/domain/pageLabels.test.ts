import { describe, expect, it } from "vitest";

import { PAGE_LABELS } from "./pageLabels";

describe("admin page labels", () => {
  it("labels the reused tire-site page as Recovery and keeps Shop delivery unchanged", () => {
    expect(PAGE_LABELS.about).toBe("История бренда");
    expect(PAGE_LABELS.delivery).toBe("Восстановление и утилизация");
    expect(PAGE_LABELS["shop-delivery"]).toBe("Доставка");
  });

  it("labels the reused branding record as Homologation", () => {
    expect(PAGE_LABELS.branding).toBe("Омологация");
    expect(PAGE_LABELS["bizon-center"]).toBe("BIZON Center");
  });
});
