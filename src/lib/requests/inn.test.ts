import { describe, expect, it } from "vitest";

import { isValidRussianInn } from "./inn";

describe("isValidRussianInn", () => {
  it("accepts valid company and individual INNs", () => {
    expect(isValidRussianInn("7707083893")).toBe(true);
    expect(isValidRussianInn("500100732259")).toBe(true);
  });

  it("rejects wrong lengths, non-digits, and invalid check digits", () => {
    expect(isValidRussianInn("1234567890")).toBe(false);
    expect(isValidRussianInn("770708389" )).toBe(false);
    expect(isValidRussianInn("500100732258")).toBe(false);
    expect(isValidRussianInn("770708389a")).toBe(false);
  });
});
