import { describe, expect, it } from "vitest";

import { resolveContactIntent } from "./contactIntent";

describe("resolveContactIntent", () => {
  it("maps whitelisted subjects to sourceForm and copy", () => {
    expect(resolveContactIntent(new URLSearchParams("subject=branding"))).toMatchObject({
      subject: "branding",
      sourceForm: "branding",
      title: "Обсудить брендирование",
    });
    expect(resolveContactIntent(new URLSearchParams("subject=supplier")).sourceForm).toBe(
      "supplier",
    );
    expect(resolveContactIntent(new URLSearchParams("subject=warranty")).sourceForm).toBe(
      "warranty",
    );
    expect(
      resolveContactIntent(new URLSearchParams("subject=wheel-selection")).sourceForm,
    ).toBe("wheel_selection");
  });

  it("maps the BIZON Center contact link to a distinct request source", () => {
    expect(resolveContactIntent(new URLSearchParams("subject=bizon-center"))).toMatchObject({
      subject: "bizon-center",
      sourceForm: "bizon_center",
      summaryLabel: "Заявка BIZON Center",
    });
  });

  it("ignores unknown subjects", () => {
    expect(resolveContactIntent(new URLSearchParams("subject=hack"))).toMatchObject({
      sourceForm: "contact",
      title: "Контакты",
    });
  });

  it("maps tire enquiry subject without a wizard context", () => {
    expect(resolveContactIntent(new URLSearchParams("subject=tire-selection"))).toMatchObject({
      subject: "tire-selection",
      sourceForm: "tire_selection",
    });
  });

  it("maps a selected model to a typed inquiry item", () => {
    expect(resolveContactIntent(new URLSearchParams(
      "modelId=188&model=dsr188&type=tbr&modelName=BIZON+DSR188&modelPath=%2Fmodels%2Fview%2F%3Ftype%3Dtbr%26model%3Ddsr188",
    ))).toMatchObject({
      sourceForm: "tire_selection",
      item: {
        itemType: "tire",
        itemId: "188",
        name: "BIZON DSR188",
        slug: "dsr188",
        parentSlug: "tbr",
        url: "/models/view/?type=tbr&model=dsr188",
      },
    });
  });

  it("rejects an external model path and falls back to the local model route", () => {
    expect(resolveContactIntent(new URLSearchParams(
      "modelId=188&model=dsr188&type=tbr&modelPath=https%3A%2F%2Fevil.example%2F",
    )).item?.url).toBe("/models/tbr/dsr188");
  });
});
