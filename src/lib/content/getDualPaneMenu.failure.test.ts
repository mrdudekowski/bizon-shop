import { afterEach, describe, expect, it, vi } from "vitest";

describe("dual pane menu when the published API is unavailable", () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.CONTENT_API_URL;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.CONTENT_API_URL;
    else process.env.CONTENT_API_URL = originalUrl;
    vi.resetModules();
  });

  it("keeps the site-wide menu available without dynamic catalog entries", async () => {
    process.env.CONTENT_API_URL = "http://127.0.0.1:4000";
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("network down")) as unknown as typeof fetch;
    const { getMainDualPaneMenu, getShopDualPaneMenu } = await import("./getDualPaneMenu");

    const [main, shop] = await Promise.all([getMainDualPaneMenu(), getShopDualPaneMenu()]);
    expect(main.sections.map((section) => section.id)).toEqual([
      "models", "cooperation", "shop", "tire-iq", "bizon",
    ]);
    expect(main.sections.find((section) => section.id === "models")?.items).toEqual([]);
    expect(main.sections.find((section) => section.id === "cooperation")?.items)
      .toContainEqual(expect.objectContaining({ title: "Найти дилера", href: "/bizon-center" }));
    expect(shop.sections.find((section) => section.id === "wheels")?.items).toEqual([]);
    expect(shop.sections.find((section) => section.id === "buyers")?.items.length).toBeGreaterThan(0);
  });

  it("keeps published links when counts or wheels fail and skips hidden directions", async () => {
    process.env.CONTENT_API_URL = "http://127.0.0.1:4000";
    const requests: string[] = [];
    globalThis.fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      requests.push(path);
      if (path === "/v1/tires/types") return Response.json([
        { slug: "otr", name: "OTR" }, { slug: "hidden", name: "Hidden", showInMenu: false },
      ]);
      if (path === "/v1/shop/categories") return Response.json([
        { slug: "bags", name: "Bags", description: "", sortOrder: 1, showInMenu: true },
      ]);
      return new Response(null, { status: 503 });
    };
    const { getMainDualPaneMenu, getShopDualPaneMenu } = await import("./getDualPaneMenu");
    const [main, shop] = await Promise.all([getMainDualPaneMenu(), getShopDualPaneMenu()]);
    expect(main.sections[0].items).toMatchObject([{ id: "otr" }]);
    expect(main.sections[0].items[0]).not.toHaveProperty("modelCount");
    expect(requests).not.toContain("/v1/tires/types/hidden/models");
    expect(shop.sections.find(s => s.id === "categories")?.items.some(item => item.id === "bags")).toBe(true);
  });
});
