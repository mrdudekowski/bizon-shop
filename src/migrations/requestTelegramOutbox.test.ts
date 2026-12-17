import { describe, expect, it } from "vitest";
import { MIGRATIONS, CURRENT_SCHEMA_VERSION } from "./index";
import { requestTelegramOutboxMigration } from "./0043-request-telegram-outbox";
import { bizonCenterPageKeyMigration } from "./0044-bizon-center-page-key";
import { bizonCenterPageMigration } from "./0045-bizon-center-page";
import { requestSourceFormBizonCenterMigration } from "./0046-request-source-form-bizon-center";
import { recoveryCarouselMigration } from "./0047-recovery-carousel";

describe("request Telegram outbox migration", () => {
  it("adds a durable, request-keyed queue with safe delivery states and progress", () => {
    const sql = requestTelegramOutboxMigration.sql;

    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS request_telegram_notifications/i);
    expect(sql).toMatch(/request_id integer NOT NULL UNIQUE REFERENCES requests\(id\) ON DELETE CASCADE/i);
    expect(sql).toContain("'queued'");
    expect(sql).toContain("'processing'");
    expect(sql).toContain("'retry_wait'");
    expect(sql).toContain("'accepted_by_telegram'");
    expect(sql).toContain("'failed_final'");
    expect(sql).toContain("manual_retry_count");
    expect(sql).toContain("next_attempt_at");
    expect(sql).toContain("locked_until");
    expect(sql).toContain("next_part_index");
    expect(sql).toContain("telegram_message_ids");
    expect(sql).toContain("accepted_at");
    expect(sql).toContain("last_error_code");
    expect(sql).toContain("request_telegram_notifications_due_idx");
    expect(sql).toContain("request_telegram_notifications_lease_idx");
  });

  it("keeps request Telegram migration before the later BIZON Center schema steps", () => {
    const telegramIndex = MIGRATIONS.indexOf(requestTelegramOutboxMigration);

    expect(requestTelegramOutboxMigration.version).toBe("202611230003");
    expect(telegramIndex).toBeGreaterThanOrEqual(0);
    expect(MIGRATIONS[telegramIndex - 1]?.version).toBe("202611230002");
    expect(MIGRATIONS[telegramIndex + 1]).toBe(bizonCenterPageKeyMigration);
    expect(MIGRATIONS[telegramIndex + 2]).toBe(bizonCenterPageMigration);
    expect(MIGRATIONS[telegramIndex + 3]).toBe(requestSourceFormBizonCenterMigration);
    expect(MIGRATIONS[telegramIndex + 4]).toBe(recoveryCarouselMigration);
    expect(MIGRATIONS).toContain(recoveryCarouselMigration);
    expect(CURRENT_SCHEMA_VERSION).toBe(MIGRATIONS.at(-1)?.version);
  });
});

describe("Recovery carousel migration", () => {
  it("adds ordered CMS-managed slides and only replaces known legacy delivery copy", async () => {
    const { recoveryCarouselMigration } = await import("./0047-recovery-carousel");
    const sql = recoveryCarouselMigration.sql;

    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS pages_recovery_carousel_slides/);
    expect(sql).toContain("REFERENCES pages(id) ON DELETE CASCADE");
    expect(sql).toContain("REFERENCES media(id) ON DELETE SET NULL");
    expect(sql).toContain("UNIQUE (_parent_id, _order)");
    expect(sql).toContain("WHERE key = 'delivery'");
    expect(sql).toContain("'Восстановление и утилизация шин'");
    expect(sql).toContain("'Скоро / Coming soon'");
    expect(sql).toMatch(/stub_hero_lead[\s\S]*ILIKE '%достав%'/);
    expect(sql).not.toContain("INSERT INTO pages_recovery_carousel_slides");
  });

  it("registers the migration after the current page and request-source schema", async () => {
    const { MIGRATIONS, CURRENT_SCHEMA_VERSION } = await import("./index");
    const { recoveryCarouselMigration } = await import("./0047-recovery-carousel");
    expect(MIGRATIONS.indexOf(recoveryCarouselMigration)).toBe(MIGRATIONS.indexOf(requestSourceFormBizonCenterMigration) + 1);
    expect(MIGRATIONS).toContain(recoveryCarouselMigration);
    expect(CURRENT_SCHEMA_VERSION).toBe(MIGRATIONS.at(-1)?.version);
  });
});
