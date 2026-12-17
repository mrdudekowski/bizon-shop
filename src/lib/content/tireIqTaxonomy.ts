export const TIRE_IQ_TAXONOMY = [
  { label: "Технологии производства шин", value: "production-technology" },
  { label: "Эксплуатация и обслуживание", value: "operation-maintenance" },
  { label: "Отраслевые новости", value: "industry-news" },
  { label: "Результаты испытаний", value: "test-results" },
  { label: "Экспертные статьи", value: "expert-articles" },
  { label: "Публикации о бренде в специализированных изданиях", value: "brand-publications" },
] as const;

export type TireIqTaxonomyValue = (typeof TIRE_IQ_TAXONOMY)[number]["value"];

/** Axle explainers are expert articles; published taxonomy has no per-axis value. */
export const TIRE_IQ_AXLES_KNOWLEDGE_HREF = "/tire-iq?topic=expert-articles#knowledge";

export type TireIqAxis = "steer" | "drive" | "trailer";

/** Keep the user's selected axis in the route without claiming articles have per-axis taxonomy. */
export function getTireIqAxisKnowledgeHref(axis: TireIqAxis): string {
  return `/tire-iq?topic=expert-articles&axis=${axis}#knowledge`;
}

export function getTireIqTaxonomyLabel(value: string): string {
  return TIRE_IQ_TAXONOMY.find((topic) => topic.value === value)?.label ?? value;
}
