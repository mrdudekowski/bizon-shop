import type { Migration } from "../migrationRunner";

/** Keep the page in draft until customer-approved copy and imagery are supplied. */
export const bizonCenterPageMigration: Migration = {
  version: "202612110045",
  description: "Create a draft CMS page for BIZON Center",
  sql: `
    INSERT INTO pages (key, title, status)
    SELECT 'bizon-center', 'BIZON Center', 'draft'
    WHERE NOT EXISTS (SELECT 1 FROM pages WHERE key = 'bizon-center');
  `,
};
