import { describe, expect, it, vi } from "vitest";

const fetchPublishedList = vi.fn();

vi.mock("./publishedClient", () => ({
  fetchPublishedJson: vi.fn(),
  fetchPublishedList: (...args: unknown[]) => fetchPublishedList(...args),
  publishedApiEnabled: () => true,
}));

import { getTireTypes } from "./staticCatalog";

describe("published tire type normalization", () => {
  it("preserves image focal points for catalog direction cards", async () => {
    fetchPublishedList.mockResolvedValue([{
      slug: "tbr",
      name: "TBR",
      description: "",
      descriptionShort: "",
      sortOrder: 0,
      showInMenu: true,
      imageUrl: "/tbr.jpg",
      imageFocalX: 0.32,
      imageFocalY: 0.67,
      imageFocalByViewport: { mobile: { x: 0.4, y: 0.6 } },
    }]);

    await expect(getTireTypes()).resolves.toMatchObject([{
      slug: "tbr",
      imageUrl: "/tbr.jpg",
      imageFocalX: 0.32,
      imageFocalY: 0.67,
      imageFocalByViewport: { mobile: { x: 0.4, y: 0.6 } },
    }]);
  });
});
