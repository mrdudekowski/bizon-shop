import { describe, expect, it } from "vitest";
import { getBackToTopMode, shouldShowBackToTop } from "./backToTopMode";

describe("BackToTop page behavior", () => {
  it("keeps the homepage control near the footer", () => {
    expect(getBackToTopMode("/")).toBe("near-footer");
    expect(shouldShowBackToTop("/", 0)).toBe(true);
  });

  it("uses a floating control on internal pages only while scrolled", () => {
    expect(getBackToTopMode("/about")).toBe("floating");
    expect(shouldShowBackToTop("/about", 0)).toBe(false);
    expect(shouldShowBackToTop("/about", 1)).toBe(true);
    expect(getBackToTopMode("/contact/")).toBe("floating");
    expect(shouldShowBackToTop("/contact/", 1)).toBe(true);
  });
});
