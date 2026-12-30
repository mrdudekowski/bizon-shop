import { AdminClientError } from "../client/errors";
import type { SeoFields } from "./types";

export function readSeoInput(
  input: { seoTitle?: unknown; seoDescription?: unknown },
  previous: SeoFields = {},
): Required<SeoFields> {
  function value(raw: unknown, fallback = ""): string {
    const field = raw === undefined ? fallback : raw;
    if (typeof field !== "string") throw new AdminClientError("publish_blocked");
    return raw === undefined ? field : field.trim();
  }
  return {
    seoTitle: value(input.seoTitle, previous.seoTitle),
    seoDescription: value(input.seoDescription, previous.seoDescription),
  };
}
