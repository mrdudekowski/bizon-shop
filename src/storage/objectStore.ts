import { s3ObjectStore } from "./s3ObjectStore";
import type { Readable } from "node:stream";

export type ObjectStore = {
  checkAvailable(): Promise<void>;
  put(input: { key: string; body: Buffer; contentType: string }): Promise<void>;
  delete(input: { key: string }): Promise<void>;
  createMultipartUpload?(input: { key: string; contentType: string }): Promise<{ uploadId: string }>;
  signUploadPart?(input: { key: string; uploadId: string; partNumber: number; expiresIn: number }): Promise<string>;
  completeMultipartUpload?(input: { key: string; uploadId: string; parts: { partNumber: number; etag: string }[] }): Promise<void>;
  abortMultipartUpload?(input: { key: string; uploadId: string }): Promise<void>;
  headObject?(input: { key: string }): Promise<{ byteSize: number; contentType?: string }>;
  getStream?(input: { key: string }): Promise<Readable>;
  putFile?(input: { key: string; path: string; contentType: string }): Promise<void>;
};

let override: ObjectStore | null = null;

/** ponytail: module override for vitest; HTTP layer can pass a store later if tests get an injection seam. */
export function setObjectStoreForTests(store: ObjectStore | null) {
  override = store;
}

export function getObjectStore(): ObjectStore {
  return override ?? s3ObjectStore();
}
