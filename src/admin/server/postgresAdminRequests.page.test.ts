import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock("pg", () => ({
  Pool: class {
    query(...args: unknown[]) {
      return mocks.query(...args);
    }
  },
}));

import { createPostgresAdminClient } from "./postgresAdmin";

afterEach(() => {
  vi.unstubAllEnvs();
  mocks.query.mockReset();
});

describe("request archive", () => {
  it("filters before pagination and returns totals independently of the visible slice", async () => {
    vi.stubEnv("DATABASE_URI", "postgres://test.invalid/bizon");
    const client = createPostgresAdminClient({ id: "1", login: "sales", role: "sales_manager", capabilities: [] });
    mocks.query.mockResolvedValueOnce({ rows: [{ total: 250, fresh: 201, working: 12, matches: 201 }] })
      .mockResolvedValueOnce({ rows: [{ id: 1, name: "Иван", phone: "+7 (999) 000-00-01" }] })
      .mockResolvedValue({ rows: [] });
    const result = await client.listRequestPage({ page: 5, status: "new", source: "cart", search: "+7 9990000001" });
    expect(result).toMatchObject({ total: 250, newCount: 201, inProgressCount: 12, matches: 201, page: 5, rows: [{ id: "1" }] });
    const [sql, params] = mocks.query.mock.calls[1];
    expect(sql).toMatch(/WHERE .*regexp_replace.*ORDER BY.*LIMIT.*OFFSET/s);
    expect(params).toEqual(["new", "cart", "+7 9990000001", "79990000001", 50, 200]);
  });
  it("reads an updated historical request by id regardless of its age", async () => {
    vi.stubEnv("DATABASE_URI", "postgres://test.invalid/bizon");
    const client = createPostgresAdminClient({ id: "1", login: "sales", role: "sales_manager", capabilities: [] });
    mocks.query.mockImplementation(async (sql: string) => ({
      rows: sql.includes("UPDATE requests") || sql.includes("FROM requests WHERE id") ? [{ id: 1, status: "closed" }] : [],
    }));
    await expect(client.updateRequestStatus("1", "closed")).resolves.toMatchObject({ id: "1", status: "closed" });
  });
});
