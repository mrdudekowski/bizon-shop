export type SignedVideoPart = { partNumber: number; url: string };
export type UploadedVideoPart = { partNumber: number; etag: string };

export function uploadSignedVideoParts(
  file: Blob,
  parts: SignedVideoPart[],
  partSize: number,
  onProgress: (sent: number, total: number) => void,
  signal?: AbortSignal,
  createXhr: () => XMLHttpRequest = () => new XMLHttpRequest(),
): Promise<UploadedVideoPart[]> {
  if (!Number.isSafeInteger(partSize) || partSize <= 0 || parts.length === 0) return Promise.reject(new Error("invalid_upload_session"));
  let uploadedBytes = 0;
  const uploaded: UploadedVideoPart[] = [];
  return parts.reduce<Promise<void>>(async (chain, part) => {
    await chain;
    if (signal?.aborted) throw new DOMException("Upload cancelled", "AbortError");
    const start = (part.partNumber - 1) * partSize;
    const end = Math.min(file.size, start + partSize);
    if (start < 0 || end <= start) throw new Error("invalid_upload_part");
    const chunk = file.slice(start, end);
    let attempt = 0;
    let bestInFlight = 0;
    while (true) {
      try {
        const etag = await new Promise<string>((resolve, reject) => {
          const xhr = createXhr();
          const abort = () => xhr.abort();
          signal?.addEventListener("abort", abort, { once: true });
          xhr.open("PUT", part.url);
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) {
              bestInFlight = Math.max(bestInFlight, Math.min(chunk.size, event.loaded));
              onProgress(Math.min(file.size, uploadedBytes + bestInFlight), file.size);
            }
          };
          xhr.onerror = () => reject(new Error("video_part_network_error"));
          xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
          xhr.onload = () => {
            if (xhr.status < 200 || xhr.status >= 300) return reject(new Error("video_part_upload_failed"));
            const value = xhr.getResponseHeader("ETag");
            if (!value) return reject(new Error("video_part_etag_missing"));
            resolve(value);
          };
          xhr.onloadend = () => signal?.removeEventListener("abort", abort);
          xhr.send(chunk);
        });
        uploadedBytes += chunk.size;
        onProgress(uploadedBytes, file.size);
        uploaded.push({ partNumber: part.partNumber, etag });
        break;
      } catch (error) {
        if (signal?.aborted || attempt >= 2) throw error;
        attempt += 1;
      }
    }
  }, Promise.resolve()).then(() => uploaded.sort((a, b) => a.partNumber - b.partNumber));
}
