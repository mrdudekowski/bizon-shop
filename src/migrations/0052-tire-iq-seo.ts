import type { Migration } from "../migrationRunner";

export const tireIqSeoMigration: Migration = {
  version: "202612290001",
  description: "Optional search fields on Tire IQ articles and categories",
  sql: `
    ALTER TABLE tire_iq_articles
      ADD COLUMN IF NOT EXISTS seo_seo_title text,
      ADD COLUMN IF NOT EXISTS seo_seo_description text;
    ALTER TABLE tire_iq_categories
      ADD COLUMN IF NOT EXISTS seo_seo_title text,
      ADD COLUMN IF NOT EXISTS seo_seo_description text;
  `,
};
