import type { Migration } from "../migrationRunner";

const recoveryLead = "BIZON работает над развитием направления восстановления и утилизации шин. В настоящее время услуга находится на этапе разработки и пока недоступна. Информация о запуске появится на нашем сайте.";
const recoveryLeadSql = `'${recoveryLead.replaceAll("'", "''")}'`;

/** Adds CMS-managed Recovery carousel slides and migrates only legacy delivery copy. */
export const recoveryCarouselMigration: Migration = {
  version: "202612160047",
  description: "Add editable Recovery carousel slides and customer-approved copy",
  sql: `
    CREATE TABLE IF NOT EXISTS pages_recovery_carousel_slides (
      id text PRIMARY KEY,
      _parent_id integer NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      _order integer NOT NULL DEFAULT 0,
      title text NOT NULL DEFAULT '',
      alt text NOT NULL DEFAULT '',
      image_id integer REFERENCES media(id) ON DELETE SET NULL,
      UNIQUE (_parent_id, _order)
    );

    CREATE INDEX IF NOT EXISTS pages_recovery_carousel_parent_order_idx
      ON pages_recovery_carousel_slides (_parent_id, _order, id);

    UPDATE pages
    SET stub_hero_title = CASE
          WHEN btrim(COALESCE(stub_hero_title, '')) IN ('', 'Доставка', 'География поставок', 'Восстановление и утилизация')
            THEN 'Восстановление и утилизация шин'
          ELSE stub_hero_title
        END,
        stub_hero_lead = CASE
          WHEN btrim(COALESCE(stub_hero_lead, '')) = '' OR stub_hero_lead ILIKE '%достав%'
            THEN ${recoveryLeadSql}
          ELSE stub_hero_lead
        END,
        editorial_notice = CASE
          WHEN btrim(COALESCE(editorial_notice, '')) IN ('', 'Скоро')
            THEN 'Скоро / Coming soon'
          ELSE editorial_notice
        END,
        editorial_notice_configured = true,
        editorial_configured = true,
        stub_hero_configured = true,
        updated_at = now()
    WHERE key = 'delivery';
  `,
};
