import { describe, expect, it } from "vitest";
import { TIRE_IQ_TAXONOMY, TIRE_IQ_AXLES_KNOWLEDGE_HREF, getTireIqAxisKnowledgeHref } from "./tireIqTaxonomy";

describe("Tire IQ taxonomy", () => {
  it("exposes the six topics agreed in the meeting protocol", () => {
    expect(TIRE_IQ_TAXONOMY).toEqual([
      { label: "Технологии производства шин", value: "production-technology" },
      { label: "Эксплуатация и обслуживание", value: "operation-maintenance" },
      { label: "Отраслевые новости", value: "industry-news" },
      { label: "Результаты испытаний", value: "test-results" },
      { label: "Экспертные статьи", value: "expert-articles" },
      { label: "Публикации о бренде в специализированных изданиях", value: "brand-publications" },
    ]);
  });

  it("keeps axle knowledge links under expert articles and retains the selected axle", () => {
    expect(TIRE_IQ_AXLES_KNOWLEDGE_HREF).toBe("/tire-iq?topic=expert-articles#knowledge");
    expect(getTireIqAxisKnowledgeHref("drive")).toBe("/tire-iq?topic=expert-articles&axis=drive#knowledge");
  });
});
