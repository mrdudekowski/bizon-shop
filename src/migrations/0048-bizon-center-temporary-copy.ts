import type { Migration } from "../migrationRunner";

const temporaryCopy =
  "BIZON CENTER — новое направление развития бренда BIZON. В настоящее время мы работаем над его концепцией и наполнением. Совсем скоро здесь появится больше информации. Следите за нашими обновлениями";
const temporaryCopySql = `'${temporaryCopy.replaceAll("'", "''")}'`;

/** Seed the approved temporary text into the blank BIZON Center draft without publishing or replacing edited content. */
export const bizonCenterTemporaryCopyMigration: Migration = {
  version: "202612170048",
  description: "Seed the approved temporary copy into the BIZON Center draft",
  sql: `
    UPDATE pages
    SET stub_hero_eyebrow = 'BIZON',
        stub_hero_title = 'BIZON Center',
        stub_hero_lead = ${temporaryCopySql},
        updated_at = now()
    WHERE key = 'bizon-center'
      AND status = 'draft'
      AND COALESCE(stub_hero_configured, false) = false
      AND NULLIF(BTRIM(COALESCE(stub_hero_eyebrow, '')), '') IS NULL
      AND NULLIF(BTRIM(COALESCE(stub_hero_title, '')), '') IS NULL
      AND NULLIF(BTRIM(COALESCE(stub_hero_lead, '')), '') IS NULL
      AND stub_hero_image_id IS NULL;
  `,
};
