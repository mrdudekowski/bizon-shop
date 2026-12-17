// @vitest-environment happy-dom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const getPublishedStubOverlay = vi.hoisted(() => vi.fn());
vi.mock("@/lib/content/getPageContent", () => ({ getPublishedStubOverlay }));

import RecoveryPage, { generateMetadata } from "./page";

describe("recovery page", () => {
  it("shows only the accepted heading and coming-soon status, not old delivery content", async () => {
    getPublishedStubOverlay.mockResolvedValue({
      hero: { title: "Доставка по России", lead: "Сроки доставки" },
      sections: [{ id: "old", heading: "Условия доставки", body: "Старый текст" }],
      features: [{ id: "old-feature", title: "Старая услуга", text: "Описание" }],
      form: { successMessage: "Заявка на доставку принята", fields: [] },
      recoveryCarousel: [{ id: "pending", title: "Ожидает материал", imageUrl: null }],
    });

    const markup = renderToStaticMarkup(await RecoveryPage());
    const page = new DOMParser().parseFromString(markup, "text/html");

    expect(page.querySelector("h1")?.textContent).toBe("Восстановление и утилизация шин");
    expect(page.querySelector('[role="status"]')?.textContent).toBe("Скоро / Coming soon");
    expect(page.querySelector("p")?.textContent).toBe("BIZON работает над развитием направления восстановления и утилизации шин. В настоящее время услуга находится на этапе разработки и пока недоступна. Информация о запуске появится на нашем сайте.");
    expect(page.querySelectorAll("h1")).toHaveLength(1);
    expect(page.body.textContent).not.toContain("Доставка");
    expect(page.body.textContent).not.toContain("Старый текст");
    expect(page.querySelector("form")).toBeNull();
    expect(page.querySelector('[aria-roledescription="карусель"]')).toBeNull();
  });

  it("renders only image-assigned Recovery carousel slides", async () => {
    getPublishedStubOverlay.mockResolvedValue({
      hero: {},
      recoveryCarousel: [
        { id: "slide-1", title: "DSR 158", imageUrl: "https://cdn.example/dsr158.jpg", imageAlt: "Шина DSR 158" },
        { id: "slide-2", title: "DSR 177", imageUrl: "https://cdn.example/dsr177.jpg", imageAlt: "Шина DSR 177" },
        { id: "pending", title: "Ожидает изображения", imageUrl: null },
      ],
    });

    const markup = renderToStaticMarkup(await RecoveryPage());
    const page = new DOMParser().parseFromString(markup, "text/html");
    const carousel = page.querySelector('[aria-roledescription="карусель"]');

    expect(carousel).not.toBeNull();
    expect(carousel?.querySelectorAll("img")).toHaveLength(2);
    expect(carousel?.querySelector("strong")?.textContent).toBe("DSR 158");
    expect(page.body.textContent).not.toContain("Ожидает изображения");
  });

  it("uses the current CMS title after the recovery editor replaces the legacy title", async () => {
    getPublishedStubOverlay.mockResolvedValue({
      hero: { title: "Восстановление шин BIZON" },
    });

    const markup = renderToStaticMarkup(await RecoveryPage());
    const page = new DOMParser().parseFromString(markup, "text/html");
    expect(page.querySelector("h1")?.textContent).toBe("Восстановление шин BIZON");
    expect(markup).toContain("Скоро");
  });

  it("assigns recovery metadata to /recovery and ignores the retired delivery metadata", async () => {
    getPublishedStubOverlay.mockResolvedValue({
      seoTitle: "Доставка по России",
      seoDescription: "Сроки и стоимость доставки.",
      hero: { title: "Доставка" },
    });

    const metadata = await generateMetadata();
    expect(metadata.title).toContain("Восстановление и утилизация");
    expect(metadata.description).toContain("восстановления и утилизации");
    expect(metadata.alternates?.canonical).toContain("/recovery/");
  });
});
