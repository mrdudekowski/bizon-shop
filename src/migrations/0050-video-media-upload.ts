import type { Migration } from "../migrationRunner";

export const videoMediaUploadMigration: Migration = {
  version: "202612220001",
  description: "Track video media processing and multipart upload sessions",
  sql: `
    ALTER TABLE media
      ADD COLUMN IF NOT EXISTS video_status text,
      ADD COLUMN IF NOT EXISTS video_metadata jsonb NOT NULL DEFAULT '{}'::jsonb;
    DO $$ BEGIN
      ALTER TABLE media ADD CONSTRAINT media_video_status_check
        CHECK (video_status IS NULL OR video_status IN ('uploading', 'processing', 'ready', 'failed'));
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE TABLE IF NOT EXISTS cms_video_upload_sessions (
      id uuid PRIMARY KEY,
      media_id integer NOT NULL REFERENCES media(id) ON DELETE CASCADE,
      owner_user_id text NOT NULL,
      object_key text NOT NULL,
      multipart_upload_id text NOT NULL,
      filename text NOT NULL,
      expected_bytes bigint NOT NULL CHECK (expected_bytes > 0 AND expected_bytes <= 524288000),
      part_size integer NOT NULL,
      part_count integer NOT NULL CHECK (part_count > 0 AND part_count <= 64),
      status text NOT NULL CHECK (status IN ('uploading', 'processing', 'aborted', 'failed')),
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      completed_at timestamptz
    );
    CREATE INDEX IF NOT EXISTS cms_video_upload_sessions_expiry
      ON cms_video_upload_sessions (expires_at) WHERE status = 'uploading';
    CREATE TABLE IF NOT EXISTS cms_video_processing_jobs (
      id bigserial PRIMARY KEY,
      media_id integer NOT NULL REFERENCES media(id) ON DELETE CASCADE,
      source_key text NOT NULL,
      status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'retry_wait', 'ready', 'failed')),
      attempt_count integer NOT NULL DEFAULT 0,
      next_attempt_at timestamptz NOT NULL DEFAULT now(),
      lease_until timestamptz,
      last_error_code text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (media_id)
    );
  `,
};
