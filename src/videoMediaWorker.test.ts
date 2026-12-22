import { describe, expect, it, vi } from "vitest";
import { expireVideoUploadSessions, processNextVideoJob } from "./videoMediaWorker";
import type { ObjectStore } from "./storage/objectStore";

function store(): ObjectStore {
  return { checkAvailable: vi.fn(), put: vi.fn(), delete: vi.fn(), abortMultipartUpload: vi.fn(async () => undefined) };
}

describe("video processing worker queue", () => {
  it("claims one durable job with a lease and returns when the queue is empty", async () => {
    const query = vi.fn(async () => []);
    const transaction = vi.fn(async () => undefined);
    expect(await processNextVideoJob({ query, transaction }, store())).toBe(false);
    expect(query.mock.calls[0]?.[0]).toContain("FOR UPDATE SKIP LOCKED");
    expect(query.mock.calls[0]?.[0]).toContain("lease_until");
  });

  it("aborts expired S3 multipart sessions and removes their temporary media records", async () => {
    const query = vi.fn(async (sql: string) => sql.includes("SELECT id, media_id")
      ? [{ id: "session", media_id: 44, object_key: "bizon/media/videos/session/source.mp4", multipart_upload_id: "upload" }]
      : []);
    const objectStore = store();
    expect(await expireVideoUploadSessions(query, objectStore)).toBe(1);
    expect(objectStore.abortMultipartUpload).toHaveBeenCalledWith({ key: "bizon/media/videos/session/source.mp4", uploadId: "upload" });
    expect(query.mock.calls.some(([sql]) => sql.includes("DELETE FROM media"))).toBe(true);
  });
});
