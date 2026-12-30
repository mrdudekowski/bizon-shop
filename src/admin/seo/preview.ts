import type { SeoValues } from "@/admin/domain/types";
import { formatTitle } from "./formatTitle";

export const TITLE_GUIDE = 65;
export const DESCRIPTION_GUIDE = 170;

export type Fallback = {
  title?: string;
  description?: string;
  home?: boolean;
};

export function preview(value: SeoValues, fallback: Fallback) {
  const manualTitle = value.seoTitle?.trim();
  const manualDescription = value.seoDescription?.trim();
  const rawTitle = manualTitle || fallback.title?.trim();
  const title = rawTitle ? formatTitle(rawTitle) : fallback.home ? formatTitle() : null;
  const description = manualDescription || fallback.description?.trim() || null;
  const titleLength = Array.from(title ?? "").length;
  const descriptionLength = Array.from(description ?? "").length;

  return {
    title,
    description,
    titleLength,
    descriptionLength,
    titleAuto: !manualTitle,
    descriptionAuto: !manualDescription,
    longTitle: titleLength > TITLE_GUIDE,
    longDescription: descriptionLength > DESCRIPTION_GUIDE,
  };
}
