import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { createRequire } from "node:module";
import { chmodSync, copyFileSync } from "node:fs";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { buildPublicObjectUrl } from "./storage/publicObjectUrl";
import type { ObjectStore } from "./storage/objectStore";
import type { VideoUploadDatabase, VideoUploadQuery } from "./storage/videoUpload";

const execFile = promisify(execFileCallback);
const MAX_DURATION_SECONDS = 30;
const LEASE_MINUTES = 30;
const MAX_ATTEMPTS = 3;
const require = createRequire(import.meta.url);

function resolveBinary(envName: "VIDEO_FFMPEG_PATH" | "VIDEO_FFPROBE_PATH", packageName: string, fallback: string): string {
  const configured = process.env[envName]?.trim();
  if (configured) return configured;
  let packagedPath: string | undefined;
  try {
    const packaged = require(packageName) as { path?: unknown };
    if (typeof packaged.path === "string" && packaged.path.trim()) packagedPath = packaged.path;
  } catch { /* Some installer wrappers reject binaries before their mode can be fixed. */ }
  if (!packagedPath && process.platform === "linux") {
    const binary = envName === "VIDEO_FFMPEG_PATH" ? "@ffmpeg-installer/linux-x64/ffmpeg" : "@ffprobe-installer/linux-x64/ffprobe";
    try { packagedPath = require.resolve(binary); }
    catch { /* Optional Linux binary is absent; use the system PATH fallback. */ }
  }
  if (packagedPath) {
    if (process.platform === "win32") return packagedPath;
    const executablePath = join(tmpdir(), `bizon-${process.pid}-${envName === "VIDEO_FFMPEG_PATH" ? "ffmpeg" : "ffprobe"}`);
    try {
      copyFileSync(packagedPath, executablePath);
      chmodSync(executablePath, 0o755);
      return executablePath;
    } catch (error) {
      console.error("video_media.binary_prepare_failed", {
        binary: envName,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return fallback;
}

const FFMPEG_PATH = resolveBinary("VIDEO_FFMPEG_PATH", "@ffmpeg-installer/ffmpeg", "ffmpeg");
const FFPROBE_PATH = resolveBinary("VIDEO_FFPROBE_PATH", "@ffprobe-installer/ffprobe", "ffprobe");

type Probe = { streams?: { codec_name?: string; width?: number; height?: number; avg_frame_rate?: string }[]; format?: { duration?: string } };
type ClaimedJob = { id: string; media_id: string; source_key: string; attempt_count: number };

export class VideoProcessingError extends Error {
  constructor(readonly code: string, readonly retryable = false) { super(code); }
}

async function run(binary: string, args: string[], timeout = 20 * 60_000): Promise<string> {
  try {
    const result = await execFile(binary, args, { timeout, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
    return result.stdout;
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "process_failed";
    const details = error && typeof error === "object" ? error as { message?: unknown; path?: unknown; syscall?: unknown; stderr?: unknown } : {};
    const stderr = typeof details.stderr === "string" ? details.stderr.slice(-4000) : "";
    console.error("video_media.command_failed", {
      code,
      message: typeof details.message === "string" ? details.message : undefined,
      path: typeof details.path === "string" ? details.path : undefined,
      syscall: typeof details.syscall === "string" ? details.syscall : undefined,
      stderr: stderr || undefined,
    });
    throw new VideoProcessingError(code === "ENOENT" ? "ffmpeg_unavailable" : "video_processing_failed", code !== "ENOENT");
  }
}

async function probe(path: string): Promise<{ width: number; height: number; durationSeconds: number; fps: number; codec: string }> {
  const raw = await run(FFPROBE_PATH, ["-v", "error", "-show_streams", "-show_format", "-of", "json", path], 60_000);
  let result: Probe;
  try { result = JSON.parse(raw) as Probe; } catch { throw new VideoProcessingError("video_probe_failed"); }
  const stream = result.streams?.find((item) => item.width && item.height);
  const durationSeconds = Number(result.format?.duration);
  const [fpsNum, fpsDen = "1"] = String(stream?.avg_frame_rate ?? "0/1").split("/");
  const fps = Number(fpsNum) / Number(fpsDen);
  if (!stream?.width || !stream.height || !Number.isFinite(durationSeconds) || durationSeconds <= 0 || !Number.isFinite(fps)) {
    throw new VideoProcessingError("video_metadata_invalid");
  }
  return { width: stream.width, height: stream.height, durationSeconds, fps, codec: stream.codec_name ?? "" };
}

async function encode(input: string, output: string, maxWidth: number, maxHeight: number, sourceFps: number): Promise<void> {
  const filters = [
    `scale=w='min(${maxWidth},iw)':h='min(${maxHeight},ih)':force_original_aspect_ratio=decrease`,
    "scale=w='trunc(iw/2)*2':h='trunc(ih/2)*2'",
    "setsar=1",
  ];
  if (sourceFps > 30) filters.push("fps=30");
  await run(FFMPEG_PATH, [
    "-hide_banner", "-loglevel", "error", "-y", "-i", input, "-map", "0:v:0", "-an", "-sn", "-dn",
    "-vf", filters.join(","), "-c:v", "libx264", "-preset", process.env.VIDEO_FFMPEG_PRESET?.trim() || "medium", "-crf", "21",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-f", "mp4", output,
  ]);
}

async function poster(input: string, output: string): Promise<void> {
  await run(FFMPEG_PATH, ["-hide_banner", "-loglevel", "error", "-y", "-ss", "0", "-i", input, "-frames:v", "1", "-vf", "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease", "-c:v", "libwebp", "-quality", "82", output], 60_000);
}

async function download(stream: Readable, path: string): Promise<void> {
  await pipeline(stream, createWriteStream(path, { flags: "wx" }));
}

export async function processVideoJob(database: VideoUploadDatabase, store: ObjectStore, job: ClaimedJob): Promise<void> {
  const { query } = database;
  if (!store.getStream || !store.putFile || !store.delete) throw new VideoProcessingError("storage_unavailable");
  const directory = await mkdtemp(join(tmpdir(), "bizon-video-"));
  const source = join(directory, "source.mp4");
  const desktop = join(directory, "1080.mp4");
  const compact = join(directory, "720.mp4");
  const posterFile = join(directory, "poster.webp");
  const baseKey = job.source_key.slice(0, job.source_key.lastIndexOf("/"));
  const keys = [`${baseKey}/1080.mp4`, `${baseKey}/720.mp4`, `${baseKey}/poster.webp`];
  try {
    await download(await store.getStream({ key: job.source_key }), source);
    const inputMeta = await probe(source);
    if (inputMeta.codec !== "h264" || inputMeta.durationSeconds > MAX_DURATION_SECONDS) throw new VideoProcessingError("video_requirements_failed");
    await encode(source, desktop, 1920, 1080, inputMeta.fps);
    await encode(source, compact, 1280, 720, inputMeta.fps);
    await poster(source, posterFile);
    const [desktopMeta, compactMeta, desktopStat, compactStat, posterStat] = await Promise.all([probe(desktop), probe(compact), stat(desktop), stat(compact), stat(posterFile)]);
    if (desktopMeta.codec !== "h264" || compactMeta.codec !== "h264" || desktopStat.size <= 0 || compactStat.size <= 0 || posterStat.size <= 0 || desktopStat.size > 200 * 1024 * 1024 || compactStat.size > 200 * 1024 * 1024 || posterStat.size > 8 * 1024 * 1024) {
      throw new VideoProcessingError("video_output_invalid");
    }
    await Promise.all([
      store.putFile({ key: keys[0], path: desktop, contentType: "video/mp4" }),
      store.putFile({ key: keys[1], path: compact, contentType: "video/mp4" }),
      store.putFile({ key: keys[2], path: posterFile, contentType: "image/webp" }),
    ]);
    const desktopUrl = buildPublicObjectUrl(keys[0]);
    const compactUrl = buildPublicObjectUrl(keys[1]);
    const posterUrl = buildPublicObjectUrl(keys[2]);
    if (!desktopUrl || !compactUrl || !posterUrl) throw new VideoProcessingError("storage_unavailable");
    await database.transaction(async (tx) => {
      await tx("UPDATE media SET video_status = 'ready', video_metadata = $2::jsonb WHERE id = $1", [job.media_id, JSON.stringify({ durationSeconds: inputMeta.durationSeconds, width: inputMeta.width, height: inputMeta.height, posterUrl, renditions: { desktop: desktopUrl, compact: compactUrl } })]);
      await tx("UPDATE cms_video_processing_jobs SET status = 'ready', lease_until = NULL, updated_at = now() WHERE id = $1", [job.id]);
    });
  } catch (error) {
    await Promise.all(keys.map((key) => store.delete!({ key }).catch(() => undefined)));
    const code = error instanceof VideoProcessingError ? error.code : "video_processing_failed";
    const retryable = error instanceof VideoProcessingError ? error.retryable : true;
    const retry = retryable && job.attempt_count < MAX_ATTEMPTS;
    console.error("video_media.processing_failed", {
      mediaId: job.media_id,
      jobId: job.id,
      attempt: job.attempt_count,
      code,
      message: error instanceof Error ? error.message : String(error),
    });
    await database.transaction(async (tx) => {
      await tx("UPDATE media SET video_status = $2 WHERE id = $1", [job.media_id, retry ? "processing" : "failed"]);
      await tx("UPDATE cms_video_processing_jobs SET status = $2, last_error_code = $3, lease_until = NULL, next_attempt_at = now() + interval '2 minutes', updated_at = now() WHERE id = $1", [job.id, retry ? "retry_wait" : "failed", code]);
    });
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function processNextVideoJob(database: VideoUploadDatabase, store: ObjectStore): Promise<boolean> {
  const { query } = database;
  const rows = await query(
    `WITH next_job AS (
       SELECT id FROM cms_video_processing_jobs
       WHERE (status IN ('queued', 'retry_wait') AND next_attempt_at <= now()) OR (status = 'processing' AND lease_until < now())
       ORDER BY next_attempt_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE cms_video_processing_jobs AS job SET status = 'processing', attempt_count = attempt_count + 1,
       lease_until = now() + ($1::text || ' minutes')::interval, updated_at = now()
     FROM next_job WHERE job.id = next_job.id RETURNING job.id, job.media_id, job.source_key, job.attempt_count`,
    [LEASE_MINUTES],
  );
  if (!rows[0]) return false;
  const job = rows[0] as unknown as ClaimedJob;
  const heartbeat = setInterval(() => {
    void query("UPDATE cms_video_processing_jobs SET lease_until = now() + ($2::text || ' minutes')::interval, updated_at = now() WHERE id = $1 AND status = 'processing'", [job.id, LEASE_MINUTES]).catch(() => undefined);
  }, 60_000);
  heartbeat.unref();
  try { await processVideoJob(database, store, job); }
  catch { /* Recorded on the durable job row; next tick retries or exposes failed. */ }
  finally { clearInterval(heartbeat); }
  return true;
}

export async function expireVideoUploadSessions(query: VideoUploadQuery, store: ObjectStore): Promise<number> {
  if (!store.abortMultipartUpload) return 0;
  const rows = await query(
    `SELECT id, media_id, object_key, multipart_upload_id FROM cms_video_upload_sessions
     WHERE status = 'uploading' AND expires_at <= now() ORDER BY expires_at LIMIT 20`,
  );
  let expired = 0;
  for (const row of rows) {
    try {
      await store.abortMultipartUpload({ key: String(row.object_key), uploadId: String(row.multipart_upload_id) });
      await query("UPDATE cms_video_upload_sessions SET status = 'aborted' WHERE id = $1::uuid AND status = 'uploading'", [row.id]);
      await query("DELETE FROM media WHERE id = $1 AND video_status = 'uploading'", [row.media_id]);
      expired += 1;
    } catch { /* Retry cleanup on the next maintenance tick. */ }
  }
  return expired;
}

export function startVideoMediaWorker(database: VideoUploadDatabase, store: ObjectStore): void {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await processNextVideoJob(database, store); }
    catch (error) { console.error("video_media.worker_failed", { code: error instanceof VideoProcessingError ? error.code : "worker_error" }); }
    finally { busy = false; }
  };
  const timer = setInterval(() => void tick(), 10_000);
  timer.unref();
  const cleanup = setInterval(() => {
    void expireVideoUploadSessions(database.query, store).catch(() => undefined);
  }, 60_000);
  cleanup.unref();
  void tick();
}
