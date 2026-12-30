import { spawn } from "node:child_process";
import { access, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import { publishedSnapshotProblem } from "../src/lib/content/snapshotContract.js";
import { EMPTY_TIRE_IQ_SLUG } from "../src/lib/content/tireIqStaticParams.js";
import { makeSeoReport } from "./seoExport.js";
import { createMediaSnapshot } from "./snapshotStaticMedia.js";
import { validateStaticExport } from "./validateStaticExport.js";

const { loadEnvConfig } = nextEnv;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "out");
const previousSnapshotPath = path.join(root, ".content-snapshot-previous");
const MAX_REVISION_ATTEMPTS = 3;
const MAX_API_RETRY_WAIT_MS = 1_500;

function retryAfterMilliseconds(response) {
  const value = response.headers?.get?.("retry-after");
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1_000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

function isRetryableFetchError(error) {
  return error?.retryable === true
    || error?.name === "AbortError"
    || error?.name === "TimeoutError"
    || error instanceof TypeError;
}

function validRevision(value) {
  return value != null
    && typeof value === "object"
    && value.schema === 1
    && typeof value.revision === "string"
    && /^sha256:[a-f0-9]{64}$/.test(value.revision);
}

function validSnapshot(value) {
  return publishedSnapshotProblem(value) === null;
}

async function readApiJson(response, endpoint) {
  if (typeof response.text !== "function") {
    try {
      return await response.json();
    } catch (error) {
      throw new Error(`${endpoint} returned invalid JSON (HTTP ${response.status})`, { cause: error });
    }
  }
  const body = await response.text();
  if (body.length === 0) {
    const error = new Error(`${endpoint} returned an empty HTTP ${response.status} body. The API process did not answer.`);
    error.retryable = true;
    throw error;
  }
  try {
    return JSON.parse(body);
  } catch (error) {
    const contentType = response.headers?.get?.("content-type") ?? "unknown";
    throw new Error(
      `${endpoint} returned invalid JSON (HTTP ${response.status}, content-type ${contentType}, ${Buffer.byteLength(body, "utf8")} bytes)`,
      { cause: error },
    );
  }
}

export async function fetchRevision({
  baseUrl = process.env.CONTENT_API_URL?.trim(),
  fetchImpl = fetch,
  wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
} = {}) {
  if (!baseUrl) throw new Error("CONTENT_API_URL is required to build a verified static site");
  const parsedBase = new URL(baseUrl);
  if (!new Set(["http:", "https:"]).has(parsedBase.protocol) || parsedBase.username || parsedBase.password || parsedBase.search || parsedBase.hash) {
    throw new Error("CONTENT_API_URL must be an HTTP(S) base URL without credentials, query, or fragment");
  }
  const url = new URL(`${parsedBase.href.replace(/\/+$/, "")}/v1/content/revision`);
  let totalWaitMs = 0;

  for (let attempt = 1; attempt <= MAX_REVISION_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        const error = new Error(`Content revision API returned HTTP ${response.status}`);
        error.retryable = new Set([408, 425, 429, 500, 502, 503, 504]).has(response.status);
        error.retryAfterMs = retryAfterMilliseconds(response);
        throw error;
      }
      const payload = await readApiJson(response, `Content revision API ${url.pathname}`);
      if (!validRevision(payload)) throw new Error("Content revision API returned an invalid payload");
      return payload;
    } catch (error) {
      if (!isRetryableFetchError(error) || attempt === MAX_REVISION_ATTEMPTS) throw error;
      const backoffMs = 500 * (2 ** (attempt - 1));
      const requestedWaitMs = Number.isFinite(error?.retryAfterMs) ? error.retryAfterMs : backoffMs;
      const delayMs = Math.min(requestedWaitMs, MAX_API_RETRY_WAIT_MS - totalWaitMs);
      if (delayMs > 0) {
        await wait(delayMs);
        totalWaitMs += delayMs;
      }
    }
  }

  throw new Error("Content revision API request attempts exhausted");
}

export async function fetchPublishedSnapshot({
  baseUrl = process.env.CONTENT_API_URL?.trim(),
  fetchImpl = fetch,
  wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
} = {}) {
  if (!baseUrl) throw new Error("CONTENT_API_URL is required to build a verified static site");
  const parsedBase = new URL(baseUrl);
  if (!new Set(["http:", "https:"]).has(parsedBase.protocol) || parsedBase.username || parsedBase.password || parsedBase.search || parsedBase.hash) {
    throw new Error("CONTENT_API_URL must be an HTTP(S) base URL without credentials, query, or fragment");
  }
  const url = new URL(`${parsedBase.href.replace(/\/+$/, "")}/v1/content/snapshot`);
  let totalWaitMs = 0;
  for (let attempt = 1; attempt <= MAX_REVISION_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        const error = new Error(`Published content snapshot API returned HTTP ${response.status}`);
        error.retryable = new Set([408, 425, 429, 500, 502, 503, 504]).has(response.status);
        error.retryAfterMs = retryAfterMilliseconds(response);
        throw error;
      }
      const payload = await readApiJson(response, `Published content snapshot API ${url.pathname}`);
      const problem = publishedSnapshotProblem(payload);
      if (problem) throw new Error(`Published content snapshot API returned invalid data at ${problem}`);
      return payload;
    } catch (error) {
      if (!isRetryableFetchError(error) || attempt === MAX_REVISION_ATTEMPTS) throw error;
      const backoffMs = 500 * (2 ** (attempt - 1));
      const requestedWaitMs = Number.isFinite(error?.retryAfterMs) ? error.retryAfterMs : backoffMs;
      const delayMs = Math.min(requestedWaitMs, MAX_API_RETRY_WAIT_MS - totalWaitMs);
      if (delayMs > 0) {
        await wait(delayMs);
        totalWaitMs += delayMs;
      }
    }
  }

  throw new Error("Published content snapshot API request attempts exhausted");
}

export async function fetchPreviousMediaManifest({
  publicSiteUrl = process.env.PUBLIC_SITE_URL?.trim(),
  fetchImpl = fetch,
} = {}) {
  if (!publicSiteUrl) return null;
  let siteUrl;
  try {
    siteUrl = new URL(publicSiteUrl);
  } catch {
    return null;
  }
  if (siteUrl.protocol !== "https:" || siteUrl.username || siteUrl.password || siteUrl.pathname !== "/" || siteUrl.search || siteUrl.hash) {
    return null;
  }

  try {
    const response = await fetchImpl(new URL("/media-manifest.json", siteUrl), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const manifest = await response.json();
    return manifest?.schema === 1
      && typeof manifest.revision === "string"
      && /^sha256:[a-f0-9]{64}$/.test(manifest.revision)
      && Array.isArray(manifest.files)
      ? { siteUrl, manifest }
      : null;
  } catch {
    return null;
  }
}

export async function fetchPreviousContentSnapshot({
  publicSiteUrl = process.env.PUBLIC_SITE_URL?.trim(),
  fetchImpl = fetch,
} = {}) {
  if (!publicSiteUrl) return null;
  let siteUrl;
  try {
    siteUrl = new URL(publicSiteUrl);
  } catch {
    return null;
  }
  if (siteUrl.protocol !== "https:" || siteUrl.username || siteUrl.password || siteUrl.pathname !== "/" || siteUrl.search || siteUrl.hash) {
    return null;
  }
  try {
    const response = await fetchImpl(new URL("/content-snapshot.json", siteUrl), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const snapshot = await response.json();
    return validSnapshot(snapshot) ? snapshot : null;
  } catch {
    return null;
  }
}

export async function fetchPreviousMediaFile(pathname, siteUrl, fetchImpl = fetch) {
  if (!siteUrl || typeof pathname !== "string" || !/^\/snapshot-media\/[a-f0-9]{64}\.(jpg|png|webp|mp4|pdf)$/.test(pathname)) {
    throw new Error("Previous media path is invalid");
  }
  const response = await fetchImpl(new URL(pathname, siteUrl), {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Previous release media returned HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

export function apiProcessDidNotAnswer(error) {
  return error?.retryable === true && String(error?.message ?? "").includes("API process did not answer");
}

/** A live snapshot stays confirmed by the API. An empty proxy answer may reuse the previous public release. */
export async function resolvePublishedBuildSnapshot({
  fetchSnapshot,
  fetchArchivedSnapshot,
  warn = () => {},
}) {
  try {
    return { snapshot: await fetchSnapshot(), confirmedByApi: true };
  } catch (error) {
    if (!apiProcessDidNotAnswer(error)) throw error;
    const archived = await fetchArchivedSnapshot();
    if (!validSnapshot(archived)) throw error;
    warn("Content API process did not answer. Building from the previous public content snapshot.");
    return { snapshot: archived, confirmedByApi: false };
  }
}

export async function runStableRevisionBuild({
  fetchRevision,
  fetchSnapshot = undefined,
  skipLiveRevisionCheck = false,
  runBuild,
  runSnapshot = undefined,
  validateExport = undefined,
  writeMarker,
  previousOutputDir = null,
}) {
  const snapshot = fetchSnapshot ? await fetchSnapshot() : undefined;
  const before = snapshot
    ? { schema: snapshot.schema, revision: snapshot.revision }
    : await fetchRevision();
  await runBuild(snapshot);
  const mediaSnapshot = runSnapshot ? await runSnapshot(before, { previousOutputDir }) : undefined;
  if (validateExport) await validateExport(before);
  const after = skipLiveRevisionCheck ? before : await fetchRevision();
  if (before.revision !== after.revision) {
    throw new Error("Published content changed during the static build; refusing to mark this export as current");
  }
  if (mediaSnapshot === undefined && snapshot === undefined) await writeMarker(after);
  else await writeMarker(after, mediaSnapshot, snapshot);
}

/** Keep collected HTML rows local to a single revision check and its output directory. */
export function runValidatedExport({ resolved, outDir, siteUrl, ...build }) {
  const seoRows = [];
  return runStableRevisionBuild({
    ...build,
    fetchSnapshot: async () => resolved.snapshot,
    skipLiveRevisionCheck: !resolved.confirmedByApi,
    validateExport: ({ revision }) => validateStaticExport({
      outDir, siteUrl, revision,
      onSeoRow: (row) => seoRows.push(row),
    }),
    writeMarker: (revision, mediaSnapshot, contentSnapshot) => writeRevisionMarker(
      revision, mediaSnapshot, contentSnapshot, { rows: seoRows, confirmedByApi: resolved.confirmedByApi }, outDir,
    ),
  });
}

async function writeRevisionMarker(revision, mediaSnapshot, contentSnapshot, seo, outDir) {
  const markerPath = path.join(outDir, "content-revision.json");
  const markerTempPath = `${markerPath}.tmp`;
  const contentSnapshotPath = path.join(outDir, "content-snapshot.json");
  const contentSnapshotTempPath = `${contentSnapshotPath}.tmp`;
  await mkdir(outDir, { recursive: true });
  if (contentSnapshot) {
    await writeFile(contentSnapshotTempPath, `${JSON.stringify(contentSnapshot, null, 2)}\n`, "utf8");
    await rename(contentSnapshotTempPath, contentSnapshotPath);
  }
  const marker = {
    ...revision,
    builtAt: new Date().toISOString(),
    ...(mediaSnapshot ? { mediaSnapshot } : {}),
    ...(contentSnapshot ? { contentSnapshotPath: "/content-snapshot.json" } : {}),
  };
  const reportPath = path.join(outDir, "seo-report.json");
  const report = makeSeoReport(marker, seo.rows, seo.confirmedByApi);
  await writeFile(`${reportPath}.tmp`, `${JSON.stringify(report)}\n`, "utf8");
  await rename(`${reportPath}.tmp`, reportPath);
  await writeFile(markerTempPath, `${JSON.stringify(marker, null, 2)}\n`, "utf8");
  await rename(markerTempPath, markerPath);
}

async function pathExists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

/** Keep the last successful output available until build, media snapshot, and revision checks pass. */
export async function runAtomicStaticBuild({
  outDir,
  previousDir,
  runBuild,
  runSnapshot,
}) {
  if (!outDir || !previousDir || typeof runBuild !== "function" || typeof runSnapshot !== "function") {
    throw new Error("Atomic static build requires output paths and build/snapshot functions");
  }
  const transactionDir = path.join(path.dirname(outDir), `.content-snapshot-transaction-${randomUUID()}`);
  const activeBackup = path.join(transactionDir, "active-output");
  const previousBackup = path.join(transactionDir, "previous-output");
  let activeMoved = false;
  let previousMoved = false;
  let keepTransaction = false;
  await mkdir(transactionDir, { recursive: true });

  try {
    if (await pathExists(outDir)) {
      await rename(outDir, activeBackup);
      activeMoved = true;
    }
    if (await pathExists(previousDir)) {
      await rename(previousDir, previousBackup);
      previousMoved = true;
    }

    const previousOutputDir = activeMoved ? activeBackup : previousMoved ? previousBackup : null;
    await runBuild({ previousOutputDir });
    const snapshot = await runSnapshot({ previousOutputDir });

    if (activeMoved) {
      await mkdir(path.dirname(previousDir), { recursive: true });
      await rename(activeBackup, previousDir);
      activeMoved = false;
    } else if (previousMoved) {
      await rename(previousBackup, previousDir);
      previousMoved = false;
    }
    if (previousMoved) await rm(previousBackup, { recursive: true, force: true }).catch(() => {});
    return snapshot;
  } catch (error) {
    let rollbackError;
    try {
      await rm(outDir, { recursive: true, force: true });
      if (activeMoved) {
        await rename(activeBackup, outDir);
        activeMoved = false;
      }
      if (previousMoved) {
        await rename(previousBackup, previousDir);
        previousMoved = false;
      }
    } catch (failure) {
      rollbackError = failure;
      keepTransaction = true;
    }
    if (rollbackError) {
      throw new AggregateError([error, rollbackError], `Static build failed and rollback data was retained at ${transactionDir}`);
    }
    throw error;
  } finally {
    if (!keepTransaction) await rm(transactionDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function runNextBuild(snapshot) {
  const temporaryDirectory = snapshot ? await mkdtemp(path.join(tmpdir(), "bizon-static-build-")) : null;
  const snapshotFile = temporaryDirectory ? path.join(temporaryDirectory, "published-content.json") : null;
  if (snapshotFile) await writeFile(snapshotFile, `${JSON.stringify(snapshot)}\n`, "utf8");
  try {
    await new Promise((resolve, reject) => {
      const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
      const child = spawn(process.execPath, [nextBin, "build"], {
        cwd: root,
        env: snapshotFile ? { ...process.env, CONTENT_SNAPSHOT_FILE: snapshotFile } : process.env,
        stdio: "inherit",
      });
      child.once("error", reject);
      child.once("exit", (code, signal) => {
        if (code === 0) resolve();
        else reject(new Error(`Next.js build failed${signal ? ` with signal ${signal}` : ` with exit code ${code}`}`));
      });
    });
    const configuredOutputDirectory = process.env.NEXT_DIST_DIR?.trim();
    if (configuredOutputDirectory && configuredOutputDirectory !== ".next") {
      const source = path.resolve(root, configuredOutputDirectory);
      if (!source.startsWith(`${root}${path.sep}`)) {
        throw new Error("NEXT_DIST_DIR must stay inside the project directory");
      }
      if (await pathExists(outDir)) {
        throw new Error("Cannot adopt the isolated static export while the canonical out directory exists");
      }
      await rename(source, outDir);
    }
    // Next emits HTML even for a notFound() parameter. Never serve the build-only path.
    await rm(path.join(outDir, "tire-iq", EMPTY_TIRE_IQ_SLUG), { recursive: true, force: true });
  } finally {
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true }).catch(() => {});
  }
}

async function main() {
  loadEnvConfig(root);
  try {
    const previousRelease = await fetchPreviousMediaManifest();
    const resolved = await resolvePublishedBuildSnapshot({
      fetchSnapshot: () => fetchPublishedSnapshot(),
      fetchArchivedSnapshot: () => fetchPreviousContentSnapshot({
        publicSiteUrl: process.env.PUBLIC_SITE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim(),
      }),
      warn: (message) => console.warn(message),
    });
    await runAtomicStaticBuild({
      outDir,
      previousDir: previousSnapshotPath,
      runBuild: ({ previousOutputDir } = {}) => runValidatedExport({
        resolved,
        outDir,
        siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
        fetchRevision,
        runBuild: runNextBuild,
        previousOutputDir,
        runSnapshot: (revision, { previousOutputDir: previousReleaseDirectory } = {}) => createMediaSnapshot({
          outDir,
          previousOutputDir: previousReleaseDirectory,
          previousManifest: previousRelease?.manifest,
          fetchPreviousFile: previousRelease
            ? (pathname) => fetchPreviousMediaFile(pathname, previousRelease.siteUrl)
            : undefined,
          revision: revision.revision,
          publicMediaUrl: process.env.S3_PUBLIC_URL,
          publicOrigin: new URL(process.env.NEXT_PUBLIC_SITE_URL).origin,
        }),
      }),
      runSnapshot: async () => undefined,
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Static build revision verification failed");
    process.exitCode = 1;
  }
}

const isDirectExecution = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectExecution) await main();
