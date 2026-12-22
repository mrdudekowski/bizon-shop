import { afterEach, describe, expect, it, vi } from "vitest";
import { abortVideoUpload, beginVideoUpload, completeVideoUpload, MAX_VIDEO_UPLOAD_BYTES, VIDEO_PART_SIZE } from "./videoUpload";
import type { ObjectStore } from "./objectStore";

const oldEnv = { ...process.env };
afterEach(() => { process.env = { ...oldEnv }; vi.restoreAllMocks(); });

function store(): ObjectStore & { calls: string[] } {
  const calls: string[] = [];
  let headCalls = 0;
  return {
    calls,
    checkAvailable: vi.fn(async () => undefined),
    put: vi.fn(async () => undefined),
    delete: vi.fn(async () => undefined),
    createMultipartUpload: vi.fn(async () => ({ uploadId: "s3-upload" })),
    signUploadPart: vi.fn(async ({ partNumber }) => `https://s3.test/part/${partNumber}`),
    completeMultipartUpload: vi.fn(async () => { calls.push("complete"); }),
    abortMultipartUpload: vi.fn(async () => { calls.push("abort"); }),
    headObject: vi.fn(async () => {
      headCalls += 1;
      if (headCalls === 1) throw new Error("object_not_completed_yet");
      return { byteSize: 10, contentType: "video/mp4" };
    }),
  };
}

function query(rows: Record<string, unknown>[] = []) {
  const calls: string[] = [];
  const run = vi.fn(async (sql: string) => { calls.push(sql); return rows; });
  return { run, calls };
}

describe("video multipart upload service", () => {
  it("creates a scoped S3 upload and signed parts for an accepted MP4", async () => {
    process.env.S3_BUCKET = "test-bucket";
    process.env.S3_PUBLIC_URL = "https://cdn.test";
    const objectStore = store();
    const db = query([{ id: 44 }]);
    const result = await beginVideoUpload(db.run, objectStore, { ownerUserId: "user-7", name: "tractor.mp4", mimeType: "video/mp4", byteSize: VIDEO_PART_SIZE + 10 });
    expect(result).toMatchObject({ assetId: "44", status: "uploading", partSize: VIDEO_PART_SIZE, parts: [{ partNumber: 1 }, { partNumber: 2 }] });
    expect(objectStore.createMultipartUpload).toHaveBeenCalledWith(expect.objectContaining({ key: expect.stringMatching(/^bizon\/media\/videos\/[a-f0-9-]+\/source\.mp4$/) }));
    expect(db.run).toHaveBeenNthCalledWith(1, expect.any(String), expect.arrayContaining(["tractor.mp4", expect.stringMatching(/^source-[a-f0-9-]+\.mp4$/)]));
    expect(db.run).toHaveBeenCalledTimes(2);
  });

  it("uses a unique media filename when the same video name is uploaded again", async () => {
    process.env.S3_BUCKET = "test-bucket";
    process.env.S3_PUBLIC_URL = "https://cdn.test";
    const objectStore = store();
    const db = query([{ id: 44 }]);
    const input = { ownerUserId: "user-7", name: "tractor.mp4", mimeType: "video/mp4", byteSize: 10 };
    await beginVideoUpload(db.run, objectStore, input);
    await beginVideoUpload(db.run, objectStore, input);
    const mediaFilenames = [db.run.mock.calls[0][1]?.[1], db.run.mock.calls[2][1]?.[1]];
    expect(mediaFilenames[0]).not.toBe(mediaFilenames[1]);
  });

  it.each([
    { mimeType: "video/quicktime", byteSize: 10 },
    { mimeType: "video/mp4", byteSize: 0 },
    { mimeType: "video/mp4", byteSize: MAX_VIDEO_UPLOAD_BYTES + 1 },
    { mimeType: "video/mp4", byteSize: Number.MAX_SAFE_INTEGER },
  ])("rejects unsupported upload metadata %o before S3", async (metadata) => {
    process.env.S3_BUCKET = "test-bucket";
    process.env.S3_PUBLIC_URL = "https://cdn.test";
    const objectStore = store();
    await expect(beginVideoUpload(query().run, objectStore, { ownerUserId: "user-7", name: "file.mp4", ...metadata })).rejects.toMatchObject({ code: "publish_blocked" });
    expect(objectStore.createMultipartUpload).not.toHaveBeenCalled();
  });

  it("completes only a full contiguous part set, verifies S3 size, and persists the processing job atomically", async () => {
    const objectStore = store();
    const db = query([{ id: "session", media_id: 44, object_key: "bizon/media/videos/session/source.mp4", multipart_upload_id: "upload", expected_bytes: 10, part_count: 2, status: "uploading", expires_at: new Date(Date.now() + 10_000).toISOString() }]);
    const transaction = vi.fn(async (run: (query: typeof db.run) => Promise<unknown>) => run(db.run));
    const result = await completeVideoUpload({ query: db.run, transaction }, objectStore, { ownerUserId: "user-7", sessionId: "session", parts: [{ partNumber: 2, etag: "\"abcdef0123456789\"" }, { partNumber: 1, etag: "abcdef0123456789" }] });
    expect(result).toEqual({ assetId: "44", status: "processing" });
    expect(objectStore.completeMultipartUpload).toHaveBeenCalledWith(expect.objectContaining({ parts: [{ partNumber: 1, etag: "abcdef0123456789" }, { partNumber: 2, etag: "\"abcdef0123456789\"" }] }));
    expect(transaction).toHaveBeenCalledOnce();
    expect(db.calls.some((sql) => sql.includes("cms_video_processing_jobs"))).toBe(true);
  });

  it("does not trust client completion when parts or stored size do not match", async () => {
    const objectStore = store();
    const db = query([{ id: "session", media_id: 44, object_key: "source.mp4", multipart_upload_id: "upload", expected_bytes: 10, part_count: 1, status: "uploading", expires_at: new Date(Date.now() + 10_000).toISOString() }]);
    const transaction = vi.fn(async () => undefined);
    await expect(completeVideoUpload({ query: db.run, transaction }, objectStore, { ownerUserId: "user-7", sessionId: "session", parts: [] })).rejects.toMatchObject({ code: "publish_blocked" });
    (objectStore.headObject as ReturnType<typeof vi.fn>).mockResolvedValue({ byteSize: 9, contentType: "video/mp4" });
    await expect(completeVideoUpload({ query: db.run, transaction }, objectStore, { ownerUserId: "user-7", sessionId: "session", parts: [{ partNumber: 1, etag: "abcdef0123456789" }] })).rejects.toMatchObject({ code: "publish_blocked" });
    expect(transaction).toHaveBeenCalledOnce();
  });

  it("aborts only an upload session owned by the requesting user", async () => {
    const objectStore = store();
    const db = query([{ id: "session", media_id: 44, object_key: "source.mp4", multipart_upload_id: "upload" }]);
    await abortVideoUpload(db.run, objectStore, { ownerUserId: "user-7", sessionId: "session" });
    expect(objectStore.abortMultipartUpload).toHaveBeenCalledOnce();
    expect(db.calls.some((sql) => sql.includes("DELETE FROM media"))).toBe(true);
  });
});
