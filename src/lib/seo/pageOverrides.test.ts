import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { generateMetadata as home } from "@/app/(site)/page";
import { generateMetadata as homologation } from "@/app/(site)/homologation/page";
import { generateMetadata as center } from "@/app/(site)/bizon-center/page";
import { DEFAULT_DESCRIPTION } from "@/lib/seo/metadata";

vi.mock("@/components/main/HomeContentRuntime", () => ({ HomeContentRuntime: () => null }));
vi.mock("@/components/content/PageHero", () => ({ PageHero: () => null }));
vi.mock("@/components/content/ServicePage", () => ({ ServicePage: () => null }));

beforeEach(() => {
  vi.stubEnv("CONTENT_API_URL", "https://content.example");
  vi.stubEnv("CONTENT_SNAPSHOT_FILE", "");
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function publishedPage(seoTitle: string, seoDescription: string) {
  vi.mocked(fetch).mockResolvedValue(Response.json({ hero: {}, seoTitle, seoDescription }));
}

it.each([
  ["/", "home", home],
  ["/homologation/", "branding", homologation],
  ["/bizon-center/", "bizon-center", center],
] as const)("uses the published SEO fields for %s", async (path, key, read) => {
  publishedPage("  Тест  ", "  Своя аннотация  ");
  const metadata = await read();

  expect(metadata.title).toBe("Тест | Bizon Tires");
  expect(metadata.description).toBe("Своя аннотация");
  expect(new URL(String(metadata.alternates?.canonical)).pathname).toBe(path);
  expect(fetch).toHaveBeenCalledWith(`https://content.example/v1/pages/${key}`, expect.anything());
});

it("keeps legacy branding copy out of the homologation title", async () => {
  publishedPage("Брендирование шин для спецтехники", " ");
  expect(await homologation()).toMatchObject({
    title: "Омологация | Bizon Tires",
    description: "Адаптация под конкретные требования заказчика",
  });
});

it("keeps the new homologation title when the description still mentions branding", async () => {
  publishedPage("Омологация шин", "Индивидуальное брендирование шин");
  expect(await homologation()).toMatchObject({
    title: "Омологация шин | Bizon Tires",
    description: "Адаптация под конкретные требования заказчика",
  });
});

it("keeps the published homepage description when the title is blank", async () => {
  publishedPage(" ", "Новое описание");
  expect(await home()).toMatchObject({
    title: "Bizon Tires — Премиальная большегрузная резина",
    description: "Новое описание",
  });
});

it("uses the default homepage description independently of the title", async () => {
  publishedPage("Парк техники", " ");
  expect(await home()).toMatchObject({ title: "Парк техники | Bizon Tires", description: DEFAULT_DESCRIPTION });
});

it("keeps the published center description when the title is blank", async () => {
  publishedPage(" ", "Новое описание");
  expect(await center()).toMatchObject({ title: "BIZON Center | Bizon Tires", description: "Новое описание" });
});

it("propagates a missing required homepage", async () => {
  vi.mocked(fetch).mockResolvedValue(Response.json({ code: "not_found" }, { status: 404 }));
  await expect(home()).rejects.toMatchObject({ kind: "not_found" });
});

it("uses the consent page's own canonical, title and description for social previews", async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.test/");
  const { metadata } = await import("@/app/(site)/personal-data-consent/page");
  const title = "Согласие на обработку персональных данных | BIZON";
  const description = "Условия согласия на обработку персональных данных пользователей сайта BIZON.";
  const canonical = "https://site.test/personal-data-consent/";

  expect(metadata).toMatchObject({
    title,
    description,
    alternates: { canonical },
    openGraph: { title, description, url: canonical },
    twitter: { title, description },
  });
});
