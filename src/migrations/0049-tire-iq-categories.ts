import type { Migration } from "../migrationRunner";

/** Adds first-class Tire IQ categories without assigning legacy articles by guesswork. */
export const tireIqCategoriesMigration: Migration = {
  version: "202612170049",
  description: "Add Tire IQ categories and optional article category relation",
  sql: `
    CREATE TABLE IF NOT EXISTS tire_iq_categories (
      id serial PRIMARY KEY,
      name text NOT NULL,
      slug text NOT NULL UNIQUE,
      sort_order integer NOT NULL DEFAULT 0,
      status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
      published_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    ALTER TABLE tire_iq_articles
      ADD COLUMN IF NOT EXISTS tire_iq_category_id integer
      REFERENCES tire_iq_categories(id) ON DELETE RESTRICT;

    CREATE INDEX IF NOT EXISTS tire_iq_categories_status_order_idx
      ON tire_iq_categories (status, sort_order, name, id);
    CREATE INDEX IF NOT EXISTS tire_iq_articles_category_status_idx
      ON tire_iq_articles (tire_iq_category_id, status, menu_order, title, id);
  `,
};
