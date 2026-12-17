/** HTTP client for backend-app published content. No database access. */

import { readFile } from "node:fs/promises";
import { isPublishedContentSnapshot, resolvePublishedSnapshotResponse, type PublishedContentSnapshot } from "./publishedSnapshot";
import { publishedSnapshotProblem } from "./snapshotContract.js";

export type PublishedFetchResult<T> =
  | { kind: "ok"; data: T; status: number; requestId: string | null; durationMs: number }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | { kind: "invalid_payload" }
  | { kind: "disabled" };

export class PublishedApiError extends Error {
  constructor(readonly kind: "unavailable" | "invalid_payload" | "not_found", message?: string) {
    super(message ?? `Published content API ${kind}`);
    this.name = "PublishedApiError";
  }
}

export function isStaticBuild(): boolean {
  return process.env.NODE_ENV === "production";
}

export function publishedApiEnabled(): boolean {
  const url = process.env.CONTENT_API_URL;
  return typeof url === "string" && url.trim().length > 0;
}

function joinContentApiUrl(path: string): string {
  const base = (process.env.CONTENT_API_URL ?? "").trim().replace(/\/+$/, "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${base}${suffix}`;
}

export async function fetchPublishedJson<T>(path: string): Promise<T | null> {
  const result = await fetchPublishedResult<T>(path);
  if (result.kind === "ok") return result.data;
  if (result.kind === "not_found" || result.kind === "disabled") return null;
  throw new PublishedApiError(result.kind);
}

export async function fetchPublishedList<T>(
  path: string,
  isValidItem: (item: unknown) => boolean = isRecord,
): Promise<T[]> {
  const result = await fetchPublishedResult<unknown>(path);
  if (result.kind === "ok") {
    if (Array.isArray(result.data) && result.data.every(isValidItem)) return result.data as T[];
    logPublishedFailure(path, "invalid_payload", result.status, result.requestId, result.durationMs);
    throw new PublishedApiError("invalid_payload");
  }
  if (result.kind === "not_found") {
    logPublishedFailure(path, "missing_list_route", 404, null, 0);
    throw new PublishedApiError("unavailable");
  }
  if (result.kind === "disabled") throw new PublishedApiError("unavailable");
  throw new PublishedApiError(result.kind);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function logPublishedFailure(
  path: string,
  reason: string,
  status: number | null,
  requestId: string | null,
  durationMs: number,
) {
  const safePath = new URL(path, "http://localhost").pathname;
  console.warn(JSON.stringify({
    event: "published_api.failure",
    path: safePath,
    status,
    durationMs: Math.max(0, Math.round(durationMs)),
    requestId,
    reason,
  }));
}

function responseRequestId(response: Response): string | null {
  return response.headers?.get?.("x-request-id") ?? null;
}

let cachedSnapshotPath: string | null = null;
let cachedSnapshot: Promise<PublishedContentSnapshot> | null = null;

async function readBuildSnapshot(path: string): Promise<PublishedContentSnapshot> {
  if (cachedSnapshotPath !== path || !cachedSnapshot) {
    cachedSnapshotPath = path;
    cachedSnapshot = readFile(path, "utf8").then((source) => {
      const payload: unknown = JSON.parse(source);
      if (!isPublishedContentSnapshot(payload)) {
        const problem = publishedSnapshotProblem(payload) ?? "invalid_snapshot";
        throw new Error(`Invalid published content snapshot file at ${problem}`);
      }
      return payload;
    });
  }
  return cachedSnapshot;
}

async function fetchFromBuildSnapshot(path: string): Promise<PublishedFetchResult<unknown>> {
  const snapshotPath = process.env.CONTENT_SNAPSHOT_FILE?.trim();
  if (!snapshotPath) return { kind: "disabled" };
  const startedAt = Date.now();
  try {
    const snapshot = await readBuildSnapshot(snapshotPath);
    const response = resolvePublishedSnapshotResponse(snapshot, path);
    if (response.status === 404) return { kind: "not_found" };
    return {
      kind: "ok",
      data: response.body,
      status: 200,
      requestId: null,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    const reason = error instanceof Error && error.message.startsWith("Invalid published content snapshot file at ")
      ? error.message.slice("Invalid published content snapshot file at ".length)
      : "invalid_snapshot";
    logPublishedFailure(path, reason, null, null, Date.now() - startedAt);
    return { kind: "invalid_payload" };
  }
}

export async function fetchPublishedResult<T>(path: string): Promise<PublishedFetchResult<T>> {
  if (!publishedApiEnabled()) return { kind: "disabled" };

  if (process.env.CONTENT_SNAPSHOT_FILE?.trim()) {
    return await fetchFromBuildSnapshot(path) as PublishedFetchResult<T>;
  }

  let response: Response;
  const startedAt = Date.now();
  try {
    response = await fetch(joinContentApiUrl(path), {
      // In development, editorial changes must be visible after publication without
      // clearing Next's persistent fetch cache. Production builds keep the cache.
      cache: process.env.NODE_ENV === "development" ? "no-store" : "force-cache",
    });
  } catch {
    logPublishedFailure(path, "network_error", null, null, Date.now() - startedAt);
    return { kind: "unavailable" };
  }

  if (response.status === 404) {
    if (!path.startsWith("/v1/pages/")) return { kind: "not_found" };
    try {
      const payload: unknown = await response.json();
      if (isRecord(payload) && payload.code === "not_found") return { kind: "not_found" };
    } catch {
      // A page endpoint must return an explicit not_found code for an absent CMS row.
    }
    logPublishedFailure(path, "unexpected_page_404", 404, responseRequestId(response), Date.now() - startedAt);
    return { kind: "invalid_payload" };
  }
  if (!response.ok) {
    logPublishedFailure(
      path,
      "http_error",
      response.status,
      responseRequestId(response),
      Date.now() - startedAt,
    );
    return { kind: "unavailable" };
  }

  try {
    return {
      kind: "ok",
      data: (await response.json()) as T,
      status: response.status,
      requestId: responseRequestId(response),
      durationMs: Date.now() - startedAt,
    };
  } catch {
    logPublishedFailure(
      path,
      "invalid_json",
      response.status,
      responseRequestId(response),
      Date.now() - startedAt,
    );
    return { kind: "invalid_payload" };
  }
}
