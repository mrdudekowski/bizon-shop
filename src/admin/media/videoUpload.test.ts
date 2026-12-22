import { describe, expect, it, vi } from "vitest";
import { uploadSignedVideoParts } from "./videoUpload";

function fakeXhr(status = 200, etag = '"abcdef0123456789"'): XMLHttpRequest {
  const event = {} as ProgressEvent;
  const xhr = {
    status,
    upload: { onprogress: null as ((event: ProgressEvent) => void) | null },
    open: vi.fn(),
    send: vi.fn((chunk: Blob) => {
      xhr.upload.onprogress?.({ lengthComputable: true, loaded: chunk.size } as ProgressEvent);
      xhr.onload?.(event);
    }),
    abort: vi.fn(() => xhr.onabort?.(event)),
    getResponseHeader: vi.fn(() => etag),
    onprogress: null as ((event: ProgressEvent) => void) | null,
    onload: null as ((event: ProgressEvent) => void) | null,
    onerror: null as ((event: ProgressEvent) => void) | null,
    onabort: null as ((event: ProgressEvent) => void) | null,
    onloadend: null as ((event: ProgressEvent) => void) | null,
  };
  return xhr as unknown as XMLHttpRequest;
}

describe("video multipart upload progress", () => {
  it("reports bytes from real XHR upload events and returns each part ETag", async () => {
    const progress: number[] = [];
    const requests: string[] = [];
    const parts = await uploadSignedVideoParts(new Blob(["abcdefghij"]), [
      { partNumber: 1, url: "https://s3.test/one" },
      { partNumber: 2, url: "https://s3.test/two" },
    ], 5, (sent) => progress.push(sent), undefined, () => {
      const xhr = fakeXhr();
      xhr.open = vi.fn((_method: string, url: string) => { requests.push(url); });
      return xhr;
    });
    expect(progress).toEqual([5, 5, 10, 10]);
    expect(requests).toEqual(["https://s3.test/one", "https://s3.test/two"]);
    expect(parts).toEqual([{ partNumber: 1, etag: '"abcdef0123456789"' }, { partNumber: 2, etag: '"abcdef0123456789"' }]);
  });

  it("retries a failed part twice without advancing confirmed bytes", async () => {
    const progress: number[] = [];
    let attempts = 0;
    const parts = await uploadSignedVideoParts(new Blob(["data"]), [{ partNumber: 1, url: "https://s3.test/one" }], 8, (sent) => progress.push(sent), undefined, () => {
      attempts += 1;
      return fakeXhr(attempts < 3 ? 503 : 200);
    });
    expect(attempts).toBe(3);
    expect(progress.at(-1)).toBe(4);
    expect(progress.every((value, index) => index === 0 || value >= progress[index - 1]!)).toBe(true);
    expect(parts).toHaveLength(1);
  });

  it("stops before starting a part when cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    const createXhr = vi.fn(() => fakeXhr());
    await expect(uploadSignedVideoParts(new Blob(["data"]), [{ partNumber: 1, url: "https://s3.test/one" }], 8, vi.fn(), controller.signal, createXhr)).rejects.toMatchObject({ name: "AbortError" });
    expect(createXhr).not.toHaveBeenCalled();
  });
});
