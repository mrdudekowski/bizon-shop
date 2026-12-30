import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/content/PageHero", () => ({
  PageHero: ({ title, description, actions, media }: { title: string; description?: string; actions?: React.ReactNode; media?: { src: string } }) => <header><h1>{title}</h1><p>{description}</p>{actions}{media ? <img src={media.src} alt="" /> : null}</header>,
}));
vi.mock("@/lib/content/pages/registry", () => ({
  getPageRegistryEntry: () => ({ key: "branding", title: "Омологация", path: "/homologation" }),
}));
vi.mock("@/lib/seo/metadata", () => ({
  createPageMetadata: (input: unknown) => input,
}));
vi.mock("@/lib/content/getPageContent", () => ({
  getPublishedStubOverlay: async () => ({
    hero: {
      title: "Индивидуальное брендирование шин для спецтехники",
      lead: "BIZON предлагает индивидуальное брендирование шин для спецтехники.",
      imageUrl: "/homologation-hero.jpg",
      imageAlt: "Иллюстрация раздела",
    },
    notice: { body: "Брендирование доступно при заказе от 50 шин." },
  }),
}));

import HomologationPage, { generateMetadata } from "./page";

describe("homologation page", () => {
  it("uses the approved tagline and coming-soon badge without exposing legacy branding copy", async () => {
    const html = renderToStaticMarkup(await HomologationPage());

    expect(html).toContain("Омологация");
    expect(html).toContain("Адаптация под конкретные требования заказчика");
    expect(html).toContain("coming soon");
    expect(html).not.toContain("Брендирование");
    expect(html).not.toContain("<form");
    expect(html).toContain("homologation-hero.jpg");
  });

  it("uses the homologation canonical path", async () => {
    expect(await generateMetadata()).toMatchObject({
      title: "Омологация",
      description: "Адаптация под конкретные требования заказчика",
      path: "/homologation",
    });
  });
});
