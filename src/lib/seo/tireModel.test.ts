import { afterEach, expect, it, vi } from "vitest";

import { generateMetadata } from "@/app/(site)/models/[tireTypeSlug]/[...segments]/page";
import { getTireModelByTypeAndSlug, getTireModelsByTypeSlug } from "@/lib/content/staticCatalog";

function publishedModel(seo: Record<string, unknown>) {
  const model = {
    id: "12", slug: "d930", name: "BIZON D930", tireTypeSlug: "tbr", tireTypeName: "TBR",
    applicationTypes: ["urban"], descriptionShort: "Текст карточки", ...seo,
  };
  vi.stubEnv("CONTENT_API_URL", "https://content.test");
  vi.stubEnv("CONTENT_SNAPSHOT_FILE", "");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.test");
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    switch (new URL(url).pathname) {
      case "/v1/tires/types": return Response.json([{ slug: "tbr", name: "TBR" }]);
      case "/v1/tires/types/tbr/models": return Response.json([model]);
      case "/v1/tires/models/tbr/d930": return Response.json(model);
      case "/v1/tires/models/12/variants": return Response.json([]);
      default: throw new Error("Unexpected request " + url);
    }
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  [{ seoDescription: "Городская шина D930" }, "BIZON D930", "Городская шина D930"],
  [{ seoTitle: "Городская D930", seoDescription: " " }, "Городская D930", "Текст карточки"],
  [{}, "BIZON D930", "Текст карточки"],
] as const)("uses independent SEO overrides for tire page and social metadata with %j", async (seo, title, description) => {
  publishedModel(seo);
  const params = Promise.resolve({ tireTypeSlug: "tbr", segments: ["urban", "d930"] });
  const text = { title: title + " | Bizon Tires", description };
  expect(await generateMetadata({ params })).toMatchObject({
    ...text, openGraph: text, twitter: text,
    alternates: { canonical: "https://site.test/models/tbr/urban/d930/" },
  });
  await expect(getTireModelsByTypeSlug("tbr")).resolves.toMatchObject([{ ...seo, descriptionShort: "Текст карточки" }]);
});

it("rejects invalid tire SEO fields before they can reach metadata formatting", async () => {
  publishedModel({ seoDescription: 42 });
  await expect(getTireModelByTypeAndSlug("tbr", "d930")).rejects.toMatchObject({ kind: "invalid_payload" });
  await expect(getTireModelsByTypeSlug("tbr")).rejects.toMatchObject({ kind: "invalid_payload" });
});
