import { describe, expect, it } from "vitest";

import { CHANGESET_IDLE_MS, resolveOpenChangeSet } from "./changeSetGrouping";
import { recordEditorMutation, type ChangeSetState } from "../client/applyChangeSet";
import type { ChangeSet } from "./types";

function pack(overrides: Partial<ChangeSet>): ChangeSet {
  return {
    id: "cs-1",
    authorUserId: "user-editor",
    authorLogin: "editor",
    status: "open",
    createdAt: "2026-09-28T10:00:00.000Z",
    updatedAt: "2026-09-28T10:00:00.000Z",
    submittedAt: null,
    reviewedAt: null,
    reviewedByLogin: null,
    reviewComment: null,
    entries: [],
    ...overrides,
  };
}

describe("resolveOpenChangeSet", () => {
  it("reuses the author's open pack inside the 30-minute window", () => {
    const existing = [pack({ id: "keep", updatedAt: "2026-09-28T10:00:00.000Z" })];
    const now = new Date("2026-09-28T10:12:00.000Z").getTime();
    expect(resolveOpenChangeSet({ existing, authorUserId: "user-editor", now })?.id).toBe("keep");
  });

  it("opens a new pack after 30 idle minutes", () => {
    const existing = [pack({ updatedAt: "2026-09-28T10:00:00.000Z" })];
    const now = new Date("2026-09-28T10:00:00.000Z").getTime() + CHANGESET_IDLE_MS;
    expect(resolveOpenChangeSet({ existing, authorUserId: "user-editor", now })).toBeNull();
  });

  it("reuses a returned pack and ignores another author's open pack", () => {
    const existing = [
      pack({ id: "theirs", authorUserId: "other", updatedAt: "2026-09-28T10:10:00.000Z" }),
      pack({ id: "mine", status: "returned", updatedAt: "2026-09-28T10:10:00.000Z" }),
    ];
    const now = new Date("2026-09-28T10:20:00.000Z").getTime();
    expect(resolveOpenChangeSet({ existing, authorUserId: "user-editor", now })?.id).toBe("mine");
  });

  it("does not reuse a pack already sent for review", () => {
    const existing = [pack({ status: "pending_review", updatedAt: "2026-09-28T10:10:00.000Z" })];
    const now = new Date("2026-09-28T10:12:00.000Z").getTime();
    expect(resolveOpenChangeSet({ existing, authorUserId: "user-editor", now })).toBeNull();
  });
});

describe("editor draft baseline", () => {
  function sequence() {
    const user = { id: "u1", login: "test", role: "editor" as const, disabled: false, capabilities: [] };
    const state: ChangeSetState = { session: user, users: [user], changeSets: [], assets: [] };
    function save(before: string, after: string, minute = 0, entityId = "about") {
      recordEditorMutation(state, { entityType: "page", entityId, entityTitle: entityId, operation: "update",
        before: { seoTitle: before }, after: { seoTitle: after }, now: new Date(1_700_000_000_000 + minute * 60_000) });
    }
    return { save, state };
  }
  it("compares the latest edit to the initial draft and releases a fully reverted document", () => {
    const { state, save } = sequence();
    save("A", "B");
    save("B", "C", 1);
    expect(state.changeSets[0].entries[0].fieldChanges[0]).toMatchObject({ before: { value: "A" }, after: { value: "C" } });
    save("C", "A", 2);
    expect(state.changeSets.filter(pack => pack.status === "open")).toHaveLength(0);
  });

  it("keeps other documents in the pack and reuses the same document after a long pause", () => {
    const { state, save } = sequence();
    save("A", "B");
    save("X", "Y", 1, "delivery");
    save("B", "C", 42);
    expect(state.changeSets).toHaveLength(1);
    save("C", "A", 43);
    expect(state.changeSets[0].entries.map(entry => entry.entityId)).toEqual(["delivery"]);
  });
});
