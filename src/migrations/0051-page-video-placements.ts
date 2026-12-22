import type { Migration } from "../migrationRunner";

export const pageVideoPlacementsMigration: Migration = {
  version: "202612220002",
  description: "Store responsive video placements for site page backgrounds",
  sql: `
    CREATE TABLE IF NOT EXISTS cms_page_video_placements (
      page_key enum_pages_key NOT NULL REFERENCES pages(key) ON DELETE CASCADE,
      placement_key text NOT NULL CHECK (placement_key IN ('hero', 'shopCampaign', 'expertise', 'branding')),
      media_id integer NOT NULL REFERENCES media(id) ON DELETE RESTRICT,
      focal_by_viewport jsonb NOT NULL DEFAULT '{}'::jsonb,
      scale_by_viewport jsonb NOT NULL DEFAULT '{}'::jsonb,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (page_key, placement_key)
    );
    CREATE INDEX IF NOT EXISTS cms_page_video_placements_media_id ON cms_page_video_placements (media_id);
  `,
};
