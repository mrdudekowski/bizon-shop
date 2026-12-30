import { assert, describe, expect, it } from "vitest";
import { MIGRATIONS } from "./index";

const version = "202612290001";

describe("Tire IQ search fields migration", () => {
  it("follows page video placements in the unique, ascending migration history", () => {
    const versions = MIGRATIONS.map((migration) => migration.version);
    expect(versions).toContain(version);
    expect(versions[versions.indexOf(version) - 1]).toBe("202612220002");
    expect(versions).toEqual([...new Set(versions)].sort());
  });

  it.each(["tire_iq_articles", "tire_iq_categories"])(
    "adds optional text fields to %s without backfilling existing rows",
    (table) => {
      const sql = MIGRATIONS.find((migration) => migration.version === version)?.sql;
      assert(sql, `Missing migration ${version}`);
      const statement = sql.split(";").find((part) => part.includes(`ALTER TABLE ${table}`));
      expect(statement).toMatch(/ADD COLUMN IF NOT EXISTS seo_seo_title text\b/i);
      expect(statement).toMatch(/ADD COLUMN IF NOT EXISTS seo_seo_description text\b/i);
      expect(statement).not.toMatch(/\b(NOT NULL|DEFAULT)\b/i);
      expect(sql).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE)\b/i);
    },
  );
});
