import { describe, expect, it } from "vitest";

import { termsContextOfPage, termsPages } from "./termsPages";

describe("terms page links after recovery route repurpose", () => {
  it("does not present the Recovery page as tire delivery terms", () => {
    expect(termsPages("tires").map(({ href }) => href)).toEqual(["/payment", "/warranty"]);
    expect(termsContextOfPage("delivery")).toBeNull();
  });

  it("keeps BIZON Shop delivery terms and URL intact", () => {
    expect(termsPages("shop").map(({ href }) => href)).toContain("/shop/delivery");
    expect(termsContextOfPage("shop-delivery")).toEqual({ surface: "shop", current: "delivery" });
  });
});
