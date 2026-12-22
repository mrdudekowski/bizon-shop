import { randomUUID } from "node:crypto";
import { buildPublicObjectUrl } from "./publicObjectUrl";
import type { ObjectStore } from "./objectStore";

export const MAX_VIDEO_UPLOAD_BYTES = 500 * 1024 * 1024;
export const VIDEO_PART_SIZE = 16 * 1024 * 1024;
export const VIDEO_UPLOAD_TTL_SECONDS = 4 * 60 * 60;
export const VIDEO_SESSION_TTL_HOURS = 4;

export type VideoUploadQuery = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
export type VideoUploadDatabase = {
  query: VideoUploadQuery;
  transaction<T>(run: (query: VideoUploadQuery) => Promise<T>): Promise<T>;
};
export type VideoUploadErrorCode = "publish_blocked" | "storage_unavailable" | "upload_expired";

export class VideoUploadError extends Error {
  constructor(readonly code: VideoUploadErrorCode) { super(code); }
}

function multipartStore(store: ObjectStore) {
  if (!store.createMultipartUpload || !store.signUploadPart || !store.completeMultipartUpload || !store.abortMultipartUpload || !store.headObject) {
    throw new VideoUploadError("storage_unavailable");
  }
  return store as Required<Pick<ObjectStore, "createMultipartUpload" | "signUploadPart" | "completeMultipartUpload" | "abortMultipartUpload" | "headObject">>;
}

function fileName(value: unknown): string {
  if (typeof value !== "string") throw new VideoUploadError("publish_blocked");
  const clean = value.normalize("NFC").replace(/[\\/\u0000-\u001f]/g, "_").trim().slice(0, 180);
  if (!clean || !/\.mp4$/i.test(clean)) throw new VideoUploadError("publish_blocked");
  return clean;
}

export async function beginVideoUpload(
  query: VideoUploadQuery,
  store: ObjectStore,
  input: { ownerUserId: string; name: unknown; mimeType: unknown; byteSize: unknown },
): Promise<{ sessionId: string; assetId: string; status: "uploading"; partSize: number; parts: { partNumber: number; url: string }[] }> {
  const s3 = multipartStore(store);
  const name = fileName(input.name);
  const byteSize = Number(input.byteSize);
  if (input.mimeType !== "video/mp4" || !Number.isSafeInteger(byteSize) || byteSize <= 0 || byteSize > MAX_VIDEO_UPLOAD_BYTES) {
    throw new VideoUploadError("publish_blocked");
  }
  const partCount = Math.ceil(byteSize / VIDEO_PART_SIZE);
  if (partCount < 1 || partCount > 64) throw new VideoUploadError("publish_blocked");

  const sessionId = randomUUID();
  const objectKey = `bizon/media/videos/${sessionId}/source.mp4`;
  const publicUrl = buildPublicObjectUrl(objectKey);
  if (!publicUrl) throw new VideoUploadError("storage_unavailable");
  let uploadId: string | null = null;
  let assetId: string | null = null;
  try {
    ({ uploadId } = await s3.createMultipartUpload({ key: objectKey, contentType: "video/mp4" }));
    const media = await query(
      `INSERT INTO media (title, alt, filename, mime_type, url, object_key, declared_mime_type, filesize, video_status)
       VALUES ($1, '', $2, 'video/mp4', $3, $4, 'video/mp4', $5, 'uploading') RETURNING id`,
      // media.filename is unique. Keep the S3 object name stable inside its
      // per-session folder, but give each media row a unique filename.
      [name, `source-${sessionId}.mp4`, publicUrl, objectKey, byteSize],
    );
    if (!media[0]?.id) throw new Error("video_media_insert_empty");
    assetId = String(media[0].id);
    await query(
      `INSERT INTO cms_video_upload_sessions
       (id, media_id, owner_user_id, object_key, multipart_upload_id, filename, expected_bytes, part_size, part_count, status, expires_at)
       VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, 'uploading', now() + ($10::text || ' hours')::interval)`,
      [sessionId, assetId, input.ownerUserId, objectKey, uploadId, name, byteSize, VIDEO_PART_SIZE, partCount, VIDEO_SESSION_TTL_HOURS],
    );
    const parts = await Promise.all(Array.from({ length: partCount }, async (_, index) => {
      const partNumber = index + 1;
      return { partNumber, url: await s3.signUploadPart({ key: objectKey, uploadId: uploadId!, partNumber, expiresIn: VIDEO_UPLOAD_TTL_SECONDS }) };
    }));
    return { sessionId, assetId, status: "uploading", partSize: VIDEO_PART_SIZE, parts };
  } catch (error) {
    if (uploadId) await s3.abortMultipartUpload({ key: objectKey, uploadId }).catch(() => undefined);
    if (assetId) await query("DELETE FROM media WHERE id = $1", [assetId]).catch(() => undefined);
    if (error instanceof VideoUploadError) throw error;
    throw new VideoUploadError("storage_unavailable");
  }
}

export async function completeVideoUpload(
  database: VideoUploadDatabase,
  store: ObjectStore,
  input: { sessionId: unknown; ownerUserId: string; parts: unknown },
): Promise<{ assetId: string; status: "processing" }> {
  const s3 = multipartStore(store);
  const { query } = database;
  if (typeof input.sessionId !== "string" || !Array.isArray(input.parts)) throw new VideoUploadError("publish_blocked");
  const rows = await query(
    `SELECT id, media_id, object_key, multipart_upload_id, expected_bytes, part_count, status, expires_at
     FROM cms_video_upload_sessions WHERE id = $1::uuid AND owner_user_id = $2`,
    [input.sessionId, input.ownerUserId],
  );
  const row = rows[0];
  if (!row) throw new VideoUploadError("publish_blocked");
  if (row.status === "processing") return { assetId: String(row.media_id), status: "processing" };
  if (row.status !== "uploading" || new Date(String(row.expires_at)).getTime() <= Date.now()) throw new VideoUploadError("upload_expired");
  const partCount = Number(row.part_count);
  const parts = input.parts.map((part) => {
    const item = part as { partNumber?: unknown; etag?: unknown };
    const partNumber = Number(item?.partNumber);
    const etag = typeof item?.etag === "string" ? item.etag.trim() : "";
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > partCount || !/^"?[A-Fa-f0-9-]{8,100}"?$/.test(etag)) {
      throw new VideoUploadError("publish_blocked");
    }
    return { partNumber, etag };
  }).sort((a, b) => a.partNumber - b.partNumber);
  if (parts.length !== partCount || parts.some((part, index) => part.partNumber !== index + 1)) throw new VideoUploadError("publish_blocked");

  try {
    const objectKey = String(row.object_key);
    let head: { byteSize: number; contentType?: string } | null = null;
    try { head = await s3.headObject({ key: objectKey }); } catch { /* An incomplete multipart upload has no completed object yet. */ }
    if (!head) {
      try {
        await s3.completeMultipartUpload({ key: objectKey, uploadId: String(row.multipart_upload_id), parts });
      } catch (completionError) {
        // A concurrent retry may have completed this exact session already.
        try { head = await s3.headObject({ key: objectKey }); } catch { throw completionError; }
      }
      if (!head) head = await s3.headObject({ key: objectKey });
    }
    if (head.byteSize !== Number(row.expected_bytes) || head.contentType?.toLowerCase() !== "video/mp4") {
      try { await store.delete({ key: objectKey }); }
      catch {
        await query("INSERT INTO cms_media_cleanup (object_key, reason) VALUES ($1, 'video_upload_verification_failed') ON CONFLICT (object_key) DO NOTHING", [objectKey]);
      }
      await database.transaction(async (tx) => {
        await tx("UPDATE media SET video_status = 'failed' WHERE id = $1", [row.media_id]);
        await tx("UPDATE cms_video_upload_sessions SET status = 'failed' WHERE id = $1::uuid", [input.sessionId]);
      });
      throw new VideoUploadError("publish_blocked");
    }
    await database.transaction(async (tx) => {
      await tx("UPDATE media SET video_status = 'processing' WHERE id = $1", [row.media_id]);
      await tx("INSERT INTO cms_video_processing_jobs (media_id, source_key) VALUES ($1, $2) ON CONFLICT (media_id) DO NOTHING", [row.media_id, row.object_key]);
      await tx("UPDATE cms_video_upload_sessions SET status = 'processing', completed_at = now() WHERE id = $1::uuid", [input.sessionId]);
    });
  } catch (error) {
    if (error instanceof VideoUploadError) throw error;
    throw new VideoUploadError("storage_unavailable");
  }
  return { assetId: String(row.media_id), status: "processing" };
}

export async function abortVideoUpload(
  query: VideoUploadQuery,
  store: ObjectStore,
  input: { sessionId: unknown; ownerUserId: string },
): Promise<void> {
  const s3 = multipartStore(store);
  if (typeof input.sessionId !== "string") throw new VideoUploadError("publish_blocked");
  const rows = await query(
    `SELECT id, media_id, object_key, multipart_upload_id FROM cms_video_upload_sessions
     WHERE id = $1::uuid AND owner_user_id = $2 AND status = 'uploading'`,
    [input.sessionId, input.ownerUserId],
  );
  const row = rows[0];
  if (!row) throw new VideoUploadError("publish_blocked");
  try {
    await s3.abortMultipartUpload({ key: String(row.object_key), uploadId: String(row.multipart_upload_id) });
    await query("UPDATE cms_video_upload_sessions SET status = 'aborted' WHERE id = $1::uuid", [input.sessionId]);
    await query("DELETE FROM media WHERE id = $1 AND video_status = 'uploading'", [row.media_id]);
  } catch {
    throw new VideoUploadError("storage_unavailable");
  }
}
