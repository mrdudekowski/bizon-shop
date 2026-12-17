import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("notFound"); } }));

import BrandingPage from "./page";

describe("retired branding route", () => {
  it("does not redirect the old URL", () => {
    expect(() => BrandingPage()).toThrow("notFound");
  });
});
