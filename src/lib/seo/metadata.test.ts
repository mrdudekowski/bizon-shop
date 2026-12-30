import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { generateMetadata as tireMetadata } from "@/app/(site)/models/[tireTypeSlug]/[...segments]/page";
import { generateMetadata as wheelMetadata } from "@/app/(site)/shop/wheels/[wheelTypeSlug]/[modelSlug]/page";
import { absolutePublicUrl, createPageMetadata, createProductMetadata, productSearchDescription, textOrFallback } from "./metadata";

describe("createPageMetadata", () => {
  it.each([
    ["Каталог | Bizon Tires", "Каталог | Bizon Tires"],
    ["Каталог | BIZON TIRES | Bizon Tires", "Каталог | Bizon Tires"],
    ["  Каталог|bizon tires  ", "Каталог | Bizon Tires"],
    ["Шины BIZON", "Шины BIZON | Bizon Tires"],
    ["BIZON Shop", "BIZON Shop | Bizon Tires"],
    ["Каталог | Bizon Tires | Шины", "Каталог | Bizon Tires | Шины | Bizon Tires"],
    ["Bizon Tires", "Bizon Tires"],
    ["", "Bizon Tires"],
    [undefined, "Bizon Tires — Премиальная большегрузная резина"],
  ])("uses one site suffix across page and social titles for %s", (title, expected) => {
    const meta = createPageMetadata({ title });
    expect([meta.title, meta.openGraph?.title, meta.twitter?.title]).toEqual([expected, expected, expected]);
  });

  it("does not replace explicitly cleared CMS SEO with a hardcoded page title", () => {
    const metadata = createPageMetadata({ title: "", description: "", path: "/about" });

    expect(metadata.title).toBe("Bizon Tires");
    expect(metadata.description).toBe("");
    expect(metadata.openGraph?.title).toBe("Bizon Tires");
    expect(metadata.openGraph?.description).toBe("");
  });

  it("keeps a noindex page followable", () => {
    const metadata = createPageMetadata({ title: "Заявка", path: "/cart", noIndex: true });

    expect(metadata.robots).toEqual({ index: false, follow: true });
  });
});

describe("textOrFallback", () => {
  it("treats a blank CMS string as missing", () => {
    expect(textOrFallback("  ", "BIZON Shop")).toBe("BIZON Shop");
    expect(textOrFallback("Диски", "BIZON Shop")).toBe("Диски");
  });
});

describe("createProductMetadata", () => {
  it("uses the product image for both social cards and falls back for a blank image", () => {
    const product = { name: "Шина", slug: "tyre", imageUrl: "https://cdn.test/tyre.png" };
    const metadata = createProductMetadata(product);
    expect(metadata.openGraph?.images).toEqual([expect.objectContaining({ url: product.imageUrl })]);
    expect(metadata.twitter?.images).toEqual([product.imageUrl]);

    const empty = createProductMetadata({ ...product, imageUrl: " " });
    expect(empty.openGraph?.images).toEqual(createPageMetadata().openGraph?.images);
    expect(empty.twitter?.images).toEqual(createPageMetadata().twitter?.images);
  });

  it("keeps a blank product description off the tire homepage slogan", () => {
    const metadata = createProductMetadata({
      name: "Мега прицеп",
      slug: "mega-pritsep",
      brand: "BIZON",
      seoDescription: " ",
      descriptionShort: "",
    });

    expect(metadata.description).toBe(productSearchDescription({
      name: "Мега прицеп",
      brand: "BIZON",
      seoDescription: " ",
      descriptionShort: "",
    }));
    expect(metadata.description).toBe("Мега прицеп от BIZON в каталоге BIZON Shop.");
    expect(String(metadata.description)).not.toContain("большегрузная резина");
    expect(metadata.title).toBe("Мега прицеп | Bizon Tires");
  });

  it("encodes a plus in the public Open Graph image path", () => {
    expect(absolutePublicUrl("/brand/logo+text.png", "https://bizon.example")).toBe(
      "https://bizon.example/brand/logo%2Btext.png",
    );
  });
});

describe("model social cards", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.test/");
    vi.stubEnv("CONTENT_API_URL", "https://content.test");
    vi.stubEnv("CONTENT_SNAPSHOT_FILE", "");
    vi.stubGlobal("fetch", async (url: string) => {
      switch (new URL(url).pathname) {
        case "/v1/tires/types": return Response.json([]);
        case "/v1/tires/models/truck/atlas":
          return Response.json({ id: "1", slug: "atlas", name: "Atlas", imageUrl: "/catalog/atlas+tyre.png" });
        case "/v1/wheels/types/forged": return Response.json({ slug: "forged", name: "Кованые" });
        case "/v1/wheels/models/forged/atlas":
          return Response.json({ slug: "atlas", name: "Atlas", wheelTypeSlug: "forged", imageUrl: "/catalog/wheel.png" });
        default: return new Response(null, { status: 404 });
      }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("uses the tire model image with an encoded plus", async () => {
    const meta = await tireMetadata({ params: Promise.resolve({ tireTypeSlug: "truck", segments: ["atlas"] }) });
    const url = "https://site.test/catalog/atlas%2Btyre.png";
    expect(meta).toMatchObject({ openGraph: { images: [{ url }] }, twitter: { images: [url] } });
  });

  it("uses the wheel model image", async () => {
    const meta = await wheelMetadata({ params: Promise.resolve({ wheelTypeSlug: "forged", modelSlug: "atlas" }) });
    const url = "https://site.test/catalog/wheel.png";
    expect(meta).toMatchObject({ openGraph: { images: [{ url }] }, twitter: { images: [url] } });
  });
});
