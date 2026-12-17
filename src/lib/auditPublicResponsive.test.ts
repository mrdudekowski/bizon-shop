import { describe, expect, it } from "vitest";
import {
  classifyDocumentWidth,
  classifyInternalScroller,
  classifyHttpStatus,
  classifyImageLoad,
  isNavigationTransitionError,
  normalizeRouteEntry,
  parseViewportSpec,
  classifyVisibility,
  viewportName,
} from "../../scripts/auditPublicResponsive.mjs";

describe("public responsive audit helpers", () => {
  it("keeps a sitemap route's path and query while discarding its origin and hash", () => {
    expect(normalizeRouteEntry("https://example.test/models/view/?type=tbr#details", "http://localhost:3000"))
      .toBe("/models/view/?type=tbr");
  });

  it("normalizes a relative route against the base URL", () => {
    expect(normalizeRouteEntry("shop/cart", "http://localhost:3000/"))
      .toBe("/shop/cart");
  });

  it("parses a viewport with an optional device scale factor", () => {
    expect(parseViewportSpec("1440x900@2")).toEqual({ width: 1440, height: 900, deviceScaleFactor: 2 });
    expect(parseViewportSpec("390x844")).toEqual({ width: 390, height: 844, deviceScaleFactor: 1 });
  });

  it("rejects malformed or non-positive viewport dimensions", () => {
    expect(() => parseViewportSpec("0x900")).toThrow(/positive/);
    expect(() => parseViewportSpec("wide")).toThrow(/WIDTHxHEIGHT/);
  });

  it("names viewport and DPR dimensions deterministically", () => {
    expect(viewportName({ width: 1440, height: 900, deviceScaleFactor: 2 })).toBe("1440x900@2x");
  });

  it("allows the expected scrollbar rounding tolerance but catches real document overflow", () => {
    expect(classifyDocumentWidth(380, 381)).toBe("pass");
    expect(classifyDocumentWidth(380, 382)).toBe("overflow");
  });

  it("classifies a horizontal internal scroller independently from document overflow", () => {
    expect(classifyInternalScroller({ visible: true, overflowX: "auto", clientWidth: 340, scrollWidth: 382 })).toBe("scrollable");
    expect(classifyInternalScroller({ visible: true, overflowX: "hidden", clientWidth: 340, scrollWidth: 382 })).toBe("none");
    expect(classifyInternalScroller({ visible: false, overflowX: "auto", clientWidth: 0, scrollWidth: 0 })).toBe("none");
  });

  it("distinguishes visible content from hidden and zero-geometry responsive alternates", () => {
    expect(classifyVisibility({ display: "grid", visibility: "visible", opacity: "1", width: 340, height: 160 })).toBe("visible");
    expect(classifyVisibility({ display: "none", visibility: "visible", opacity: "1", width: 0, height: 0 })).toBe("hidden");
    expect(classifyVisibility({ display: "table", visibility: "visible", opacity: "1", width: 0, height: 0 })).toBe("hidden");
    expect(classifyVisibility({ display: "block", visibility: "visible", opacity: "1", position: "absolute", overflow: "hidden", width: 1, height: 1 })).toBe("hidden");
  });

  it("does not report hidden lazy media as broken", () => {
    expect(classifyImageLoad({ visible: false, complete: false, naturalWidth: 0 })).toBe("hidden");
    expect(classifyImageLoad({ visible: true, complete: false, naturalWidth: 0 })).toBe("loading");
    expect(classifyImageLoad({ visible: true, complete: true, naturalWidth: 320 })).toBe("loaded");
    expect(classifyImageLoad({ visible: true, complete: true, naturalWidth: 0 })).toBe("broken");
    expect(classifyImageLoad({ visible: true, complete: true, naturalWidth: 0, requestFailed: true })).toBe("network-unavailable");
  });

  it("classifies a changed URL during a navigation interruption as a redirect transition", () => {
    expect(isNavigationTransitionError(
      new Error("Navigation is interrupted by another navigation"),
      "http://localhost:3000/selection/",
      "http://localhost:3000/models/",
    )).toBe(true);
    expect(isNavigationTransitionError(
      new Error("Navigation is interrupted by another navigation"),
      "http://localhost:3000/models/",
      "http://localhost:3000/models/",
    )).toBe(false);
  });

  it("distinguishes known retired-route 404s from unexpected HTTP errors", () => {
    expect(classifyHttpStatus("/branding/", 404)).toBe("expected-not-found");
    expect(classifyHttpStatus("/delivery/", 404)).toBe("expected-not-found");
    expect(classifyHttpStatus("/models/", 404)).toBe("unexpected-http-error");
    expect(classifyHttpStatus("/models/", 500)).toBe("server-error");
    expect(classifyHttpStatus("/models/", 200)).toBe("pass");
  });
});
