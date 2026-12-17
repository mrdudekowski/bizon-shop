import type { PageKey } from "../keys";
import { getPageRegistryEntry } from "../registry";
import type { StubMarketingPageContent } from "../types";

const BIZON_CENTER_TEMPORARY_COPY =
  "BIZON CENTER — новое направление развития бренда BIZON. В настоящее время мы работаем над его концепцией и наполнением. Совсем скоро здесь появится больше информации. Следите за нашими обновлениями";

export function stubPageDefaults(
  key: Exclude<PageKey, "home" | "shop-home">,
): StubMarketingPageContent {
  const entry = getPageRegistryEntry(key);
  return {
    key,
    hero: {
      eyebrow: "BIZON",
      title: entry.title,
      lead: key === "bizon-center" ? BIZON_CENTER_TEMPORARY_COPY : "",
      imageUrl: null,
      imageAlt: entry.title,
    },
  };
}
