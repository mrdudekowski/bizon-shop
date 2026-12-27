import { afterEach, expect, it, vi } from "vitest";
import { readTireModel, readTireModelsByType } from "../../publishedRead";
import { createPostgresAdminClient } from "./postgresAdmin";

const query = vi.hoisted(() => vi.fn());
vi.mock("pg", () => ({ Pool: class { query = query; } }));

afterEach(() => {
  vi.unstubAllEnvs();
  query.mockReset();
});

it.each([{ positions: ["trailer", "drive"] }, { positions: [] }])(
  "reads the same published axles after changing the selection to $positions",
  async ({ positions }) => {
    vi.stubEnv("DATABASE_URI", "postgres://test.invalid/bizon");
    const db = {
      async query(sql: string) {
        if (/FROM tire_models\b/.test(sql)) {
          return [{ id: 24, name: "DSR188", slug: "dsr188", status: "published", tire_type_slug: "tbr", tire_type_name: "TBR" }];
        }
        if (sql.includes("FROM tire_models_selection_axles")) return [{ value: "steer" }];
        if (sql.includes("FROM tire_models_positions")) {
          const rows = positions.map(value => ({ value }));
          return sql.includes('ORDER BY "order"') ? rows : rows.reverse();
        }
        return [];
      },
    };
    query.mockImplementation(async (sql: string) => ({ rows: await db.query(sql) }));
    const client = createPostgresAdminClient({ id: "1", login: "admin", role: "admin", capabilities: [] });
    const record = await client.getTireModel("24");
    expect(record.publishedSnapshot?.selectionAxles).toEqual(positions);
    expect(record.draft.selectionAxles).toEqual(positions);
    expect((await readTireModel(db, "tbr", "dsr188"))?.selectionAxles).toEqual(positions);
    expect((await readTireModelsByType(db, "tbr"))[0].selectionAxles).toEqual(positions);
  },
);
