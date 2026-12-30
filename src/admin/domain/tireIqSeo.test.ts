import { describe, expect, it } from "vitest";

import { readSeoInput } from "./tireIqSeo";

describe("Tire IQ SEO input", () => {
  it("preserves omitted fields and distinguishes an explicit clear", () => {
    const previous = { seoTitle: "A", seoDescription: "B" };
    expect(readSeoInput({}, previous)).toEqual(previous);
    expect(readSeoInput({ seoTitle: "  " }, previous)).toEqual({ ...previous, seoTitle: "" });
    expect(readSeoInput({ seoDescription: "  Новый текст " })).toEqual({ seoTitle: "", seoDescription: "Новый текст" });
  });

  it.each([{ seoDescription: 5 }, { seoTitle: null }, { seoDescription: [] }])(
    "rejects a non-string field %o",
    (input) => expect(() => readSeoInput(input)).toThrow("publish_blocked"),
  );
});
