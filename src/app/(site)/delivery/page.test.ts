import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("notFound"); } }));

import DeliveryPage from "./page";

describe("retired delivery route", () => {
  it("returns not found instead of redirecting the old URL", () => {
    expect(DeliveryPage).toThrow("notFound");
  });
});
