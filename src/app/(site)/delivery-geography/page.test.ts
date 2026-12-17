import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import DeliveryGeographyPage, { metadata } from "./page";

describe("legacy delivery-geography page", () => {
  it("renders a noindex refresh to the recovery page", () => {
    const html = renderToStaticMarkup(DeliveryGeographyPage());

    expect(html).toContain('href="/recovery/"');
    expect(html).toContain("url=/recovery/");
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });
});
