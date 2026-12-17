import type {
  PublishBlocker,
  ShopProductDraft,
  TireDirectionDraft,
  TireModelDraft,
  WheelModelDraft,
  WheelTypeDraft,
} from "./types";
import { articleBodyHasText } from "../../articleBody";

function hasPrice(size: TireModelDraft["sizes"][number]): boolean {
  return size.priceOnRequest || typeof size.price === "number";
}

const EDITORIAL_PLACEHOLDER_MARKER = /редакционный\s+перевод\s*:/iu;

function hasEditorialPlaceholder(model: TireModelDraft): boolean {
  return [
    ...(model.features ?? []).map((feature) => feature.description),
    ...model.advantages.map((advantage) => advantage.description),
  ].some((text) => EDITORIAL_PLACEHOLDER_MARKER.test(text));
}

export function tireModelPublishBlockers(model: TireModelDraft, parentExists = true): PublishBlocker[] {
  const blockers: PublishBlocker[] = [];
  if (model.name.trim().length === 0) blockers.push("name");
  if (model.slug.trim().length === 0) blockers.push("slug");
  if (model.directionId.trim().length === 0 || !parentExists) blockers.push("direction");
  if (model.mainImage == null) blockers.push("mainImage");
  if (model.sizes.some((size) => size.size.trim().length === 0)) blockers.push("size");
  if (model.sizes.some((size) => !hasPrice(size))) blockers.push("price");
  if (hasEditorialPlaceholder(model)) blockers.push("editorialPlaceholder");

  const duplicate = duplicateSizeBlocker(model.sizes.map((size) => `${size.size.trim().toLowerCase()}|${(size.sku ?? "").trim().toLowerCase()}`));
  if (duplicate) blockers.push(duplicate);
  const skuDuplicate = duplicateSkuBlocker(model.sizes.map((size) => size.sku ?? ""));
  if (skuDuplicate) blockers.push(skuDuplicate);
  return blockers;
}

function identityBlockers(input: { name: string; slug: string; mainImage?: unknown }): PublishBlocker[] {
  const blockers: PublishBlocker[] = [];
  if (input.name.trim().length === 0) blockers.push("name");
  if (input.slug.trim().length === 0) blockers.push("slug");
  if (input.mainImage == null) blockers.push("mainImage");
  return blockers;
}

export function wheelTypePublishBlockers(draft: WheelTypeDraft): PublishBlocker[] {
  return nameAndSlug(draft);
}

export function tireDirectionPublishBlockers(draft: TireDirectionDraft): PublishBlocker[] {
  return nameAndSlug(draft);
}

function nameAndSlug(input: { name: string; slug: string }): PublishBlocker[] {
  const blockers: PublishBlocker[] = [];
  if (input.name.trim().length === 0) blockers.push("name");
  if (input.slug.trim().length === 0) blockers.push("slug");
  return blockers;
}

function duplicateSizeBlocker(keys: string[]): PublishBlocker | null {
  const seen = new Set<string>();
  for (const raw of keys) {
    const key = raw.trim().toLowerCase();
    if (key.length === 0 || key === "|") continue;
    if (seen.has(key)) return "duplicateSize";
    seen.add(key);
  }
  return null;
}

function duplicateSkuBlocker(skus: string[]): PublishBlocker | null {
  const seen = new Set<string>();
  for (const raw of skus) {
    const key = raw.trim().toLowerCase();
    if (key.length === 0) continue;
    if (seen.has(key)) return "duplicateSku";
    seen.add(key);
  }
  return null;
}

export function wheelModelPublishBlockers(model: WheelModelDraft, parentExists = true): PublishBlocker[] {
  const blockers: PublishBlocker[] = identityBlockers(model).filter((blocker) => blocker !== "mainImage");
  if (model.wheelTypeId.trim().length === 0 || !parentExists) blockers.push("direction");
  if (model.variants.some((variant) => variant.sizeLabel.trim().length === 0)) blockers.push("size");
  if (model.variants.some((variant) => !variant.priceOnRequest && typeof variant.price !== "number")) {
    blockers.push("price");
  }
  const duplicate = duplicateSizeBlocker(model.variants.map((variant) => variant.sizeLabel));
  if (duplicate) blockers.push(duplicate);
  const skuDuplicate = duplicateSkuBlocker(model.variants.map((variant) => variant.sku ?? ""));
  if (skuDuplicate) blockers.push(skuDuplicate);
  return blockers;
}

export function shopProductPublishBlockers(product: ShopProductDraft, parentExists = true): PublishBlocker[] {
  const blockers = identityBlockers(product);
  if (product.categoryId.trim().length === 0 || !parentExists) blockers.push("direction");
  if (!product.priceOnRequest && typeof product.price !== "number") blockers.push("price");
  if (product.variants.some((variant) => variant.size.trim().length === 0)) blockers.push("size");
  if (product.variants.some((variant) => !variant.priceOnRequest && typeof variant.price !== "number")) {
    blockers.push("price");
  }
  const duplicate = duplicateSizeBlocker(product.variants.map((variant) => JSON.stringify([
    variant.color,
    variant.size,
    variant.configuration ?? "",
  ].map((value) => value.trim().toLocaleLowerCase("ru-RU")))));
  if (duplicate) blockers.push(duplicate);
  const skuDuplicate = duplicateSkuBlocker(product.variants.map((variant) => variant.sku ?? ""));
  if (skuDuplicate) blockers.push(skuDuplicate);
  return blockers;
}

export function articlePublishBlockers(draft: { title: string; slug: string; body: unknown; categoryId?: string | null }): string[] {
  const blockers: string[] = [];
  if (draft.title.trim().length === 0) blockers.push("title");
  if (draft.slug.trim().length === 0) blockers.push("slug");
  if (!articleBodyHasText(draft.body)) blockers.push("body");
  if (!draft.categoryId) blockers.push("category");
  return blockers;
}
