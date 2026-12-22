// @vitest-environment jsdom
import { createElement } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Icon } from "./Icon";

describe("Icon more", () => {
  it("renders a monochrome decorative glyph for a labeled control", () => {
    const { container } = render(createElement(Icon, { name: "more" }));
    const glyph = container.querySelector("svg");
    expect(glyph).not.toBeNull();
    expect(glyph?.getAttribute("stroke")).toBe("currentColor");
    expect(glyph?.getAttribute("aria-hidden")).toBe("true");
    expect(glyph?.querySelector("circle")).not.toBeNull();
  });
});
