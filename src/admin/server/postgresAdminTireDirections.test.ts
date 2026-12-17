import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock("pg", () => ({
  Pool: class {
    query(...args: unknown[]) {
      return mocks.query(...args);
    }

    async connect() {
      return {
        query(...args: unknown[]) {
          return mocks.query(...args);
        },
        release() {},
      };
    }
  },
}));

import { createPostgresAdminClient } from "./postgresAdmin";

afterEach(() => {
  vi.unstubAllEnvs();
  mocks.query.mockReset();
});

describe("tire direction creation defaults", () => {
  it("creates a new tire direction with showInMenu enabled", async () => {
    vi.stubEnv("DATABASE_URI", "postgres://test.invalid/bizon");
    mocks.query.mockImplementation(async (sql: string, values: unknown[] = []) => {
      if (sql.includes("INSERT INTO tire_types")) {
        return { rows: [{ id: 21, name: values[0], slug: values[1], show_in_menu: values[2], status: "draft" }] };
      }
      return { rows: [] };
    });

    const client = createPostgresAdminClient({ id: "1", login: "admin", role: "admin", capabilities: [] });
    const created = await client.createTireDirection({ name: "PCR" });

    expect(created.draft.showInMenu).toBe(true);
    expect(mocks.query).toHaveBeenCalledWith(
      expect.stringContaining("show_in_menu"),
      ["PCR", "pcr", true],
    );
  });
});
