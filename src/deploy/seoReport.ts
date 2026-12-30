import type { SeoBuildResult, SeoReport } from "../admin/domain/types";
import { isJsonResponse, publicSiteOrigin } from "./timewebApps";

type Stamp = Pick<SeoReport, "revision" | "builtAt">;
type Row = SeoReport["rows"][number];

export function compareBuild(marker: Stamp, report: Stamp): "matches" | "mismatch" {
  return marker.revision === report.revision && marker.builtAt === report.builtAt
    ? "matches" : "mismatch";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasStamp(value: unknown): value is Stamp & Record<string, unknown> {
  if (!isRecord(value) || value.schema !== 1 || typeof value.revision !== "string"
    || !/^sha256:[a-f0-9]{64}$/.test(value.revision) || typeof value.builtAt !== "string") return false;
  const date = new Date(value.builtAt);
  if (!Number.isFinite(date.getTime())) return false;
  const timestamp = date.toISOString();
  return value.builtAt === timestamp || value.builtAt === timestamp.replace(".000Z", "Z");
}

function isNormalizedHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 8192 || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password && url.href === value;
}

function isRow(value: unknown, origin: string): value is Row {
  return isRecord(value) && Object.keys(value).length === 6
    && typeof value.title === "string" && !!value.title.trim()
    && typeof value.description === "string" && !!value.description.trim()
    && typeof value.robots === "string"
    && typeof value.path === "string" && /^\/(?!\/)[^?#]*$/.test(value.path)
    && isNormalizedHttpsUrl(value.canonical) && value.canonical === origin + value.path
    // Product metadata can contain a CDN URL. The CMS shows it as text only.
    && (value.ogImage === null || isNormalizedHttpsUrl(value.ogImage));
}

function isReport(value: unknown, origin: string): value is SeoReport {
  if (!hasStamp(value) || Object.keys(value).length !== 5 || typeof value.confirmedByApi !== "boolean"
    || !Array.isArray(value.rows) || !value.rows.length) return false;
  const paths = new Set<string>();
  for (const row of value.rows) {
    if (!isRow(row, origin) || paths.has(row.path)) return false;
    paths.add(row.path);
  }
  return true;
}

async function readJson(url: URL, maxBytes: number, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    cache: "no-store", redirect: "error", signal,
    headers: { "cache-control": "no-cache", pragma: "no-cache" },
  });
  if (!response.ok || !isJsonResponse(response) || !response.body
    || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  // Also bound decompressed and chunked bodies, where Content-Length is insufficient.
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > maxBytes) return null;
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
}

export async function readSeoBuildReport(): Promise<SeoBuildResult> {
  const origin = publicSiteOrigin();
  if (!origin) return { status: "unavailable" };
  try {
    const signal = AbortSignal.timeout(10_000);
    const marker = await readJson(new URL("/content-revision.json", origin), 64 * 1024, signal);
    if (!hasStamp(marker)) return { status: "unavailable" };
    const report = await readJson(new URL("/seo-report.json", origin), 4 * 1024 * 1024, signal);
    if (!isReport(report, origin)) return { status: "unavailable" };
    if (compareBuild(marker, report) === "mismatch") return { status: "mismatch" };
    return { status: "matches", report };
  } catch {
    return { status: "unavailable" };
  }
}
