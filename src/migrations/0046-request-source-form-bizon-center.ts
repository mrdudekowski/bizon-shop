import type { Migration } from "../migrationRunner";

/** Commit the request source enum before any BIZON Center contact can use it. */
export const requestSourceFormBizonCenterMigration: Migration = {
  version: "202612110046",
  description: "Allow BIZON Center contact requests",
  sql: `ALTER TYPE enum_requests_source_form ADD VALUE IF NOT EXISTS 'bizon_center';`,
};
