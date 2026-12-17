import { describe, expect, it } from "vitest";

import { nextChromeVisibility } from "./chromeVisibility";

describe("nextChromeVisibility", () => {
  it("hides on the first downward movement, including inside the top third", () => {
    expect(nextChromeVisibility("shown", 1, 0, 300)).toBe("hidden");
    expect(nextChromeVisibility("shown", 188, 100, 300)).toBe("hidden");
  });

  it("stays hidden while scrolling up outside the top third", () => {
    expect(nextChromeVisibility("hidden", 450, 600, 300)).toBe("hidden");
    expect(nextChromeVisibility("hidden", 700, 600, 300)).toBe("hidden");
    expect(nextChromeVisibility("hidden", 150, 150, 300)).toBe("hidden");
  });

  it("shows again while returning to the top third", () => {
    expect(nextChromeVisibility("hidden", 150, 400, 300)).toBe("shown");
    expect(nextChromeVisibility("hidden", 300, 400, 300)).toBe("shown");
  });
});
