import type { Migration } from "../migrationRunner";

/** Commit this enum addition before a later transaction inserts a page using it. */
export const bizonCenterPageKeyMigration: Migration = {
  version: "202612110044",
  description: "Add the BIZON Center page key",
  sql: `ALTER TYPE enum_pages_key ADD VALUE IF NOT EXISTS 'bizon-center';`,
};
