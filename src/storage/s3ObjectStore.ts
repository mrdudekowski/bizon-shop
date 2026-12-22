import { AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { UploadPartCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { readS3Env } from "./env";
import type { ObjectStore } from "./objectStore";

let client: S3Client | null = null;

function s3Client(): S3Client {
  if (client) return client;
  const env = readS3Env();
  client = new S3Client({
    region: env.region,
    endpoint: env.endpoint || undefined,
    forcePathStyle: env.forcePathStyle,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID?.trim() ?? "",
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY?.trim() ?? "",
    },
  });
  return client;
}

export function s3ObjectStore(): ObjectStore {
  return {
    async checkAvailable() {
      const env = readS3Env();
      await s3Client().send(new HeadBucketCommand({ Bucket: env.bucket }));
    },
    async put({ key, body, contentType }) {
      const env = readS3Env();
      await s3Client().send(
        new PutObjectCommand({
          Bucket: env.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
    },
    async delete({ key }) {
      const env = readS3Env();
      await s3Client().send(new DeleteObjectCommand({ Bucket: env.bucket, Key: key }));
    },
    async createMultipartUpload({ key, contentType }) {
      const env = readS3Env();
      const result = await s3Client().send(new CreateMultipartUploadCommand({ Bucket: env.bucket, Key: key, ContentType: contentType }));
      if (!result.UploadId) throw new Error("s3_upload_id_missing");
      return { uploadId: result.UploadId };
    },
    async signUploadPart({ key, uploadId, partNumber, expiresIn }) {
      const env = readS3Env();
      return getSignedUrl(s3Client(), new UploadPartCommand({ Bucket: env.bucket, Key: key, UploadId: uploadId, PartNumber: partNumber }), { expiresIn });
    },
    async completeMultipartUpload({ key, uploadId, parts }) {
      const env = readS3Env();
      await s3Client().send(new CompleteMultipartUploadCommand({ Bucket: env.bucket, Key: key, UploadId: uploadId, MultipartUpload: { Parts: parts.map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })) } }));
    },
    async abortMultipartUpload({ key, uploadId }) {
      const env = readS3Env();
      await s3Client().send(new AbortMultipartUploadCommand({ Bucket: env.bucket, Key: key, UploadId: uploadId }));
    },
    async headObject({ key }) {
      const env = readS3Env();
      const result = await s3Client().send(new HeadObjectCommand({ Bucket: env.bucket, Key: key }));
      return { byteSize: result.ContentLength ?? 0, contentType: result.ContentType };
    },
    async getStream({ key }) {
      const env = readS3Env();
      const result = await s3Client().send(new GetObjectCommand({ Bucket: env.bucket, Key: key }));
      if (!(result.Body instanceof Readable)) throw new Error("s3_body_not_stream");
      return result.Body;
    },
    async putFile({ key, path, contentType }) {
      const env = readS3Env();
      await s3Client().send(new PutObjectCommand({ Bucket: env.bucket, Key: key, Body: createReadStream(path), ContentType: contentType }));
    },
  };
}
