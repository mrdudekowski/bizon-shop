import { describe, expect, it } from "vitest";
import { makeSeoReport } from "../../../scripts/seoExport.js";

const stamp = { revision: `sha256:${"a".repeat(64)}`, builtAt: "2026-12-29T10:00:00Z" };
const row = {
  path: "/", title: "Главная", description: "Шины", canonical: "https://site.test/",
  robots: "index,follow", ogImage: "https://site.test/logo.png",
};

describe("public SEO report", () => {
  it("only serializes the public stamp and the six HTML fields", () => {
    const marker = { ...stamp, mediaSnapshot: { files: ["private"] }, contentSnapshotPath: "/content-snapshot.json" };
    const report = makeSeoReport(marker, [{ ...row, id: "private", draft: "unpublished" }], false);
    expect(JSON.parse(JSON.stringify(report))).toStrictEqual({
      schema: 1, ...stamp, confirmedByApi: false, rows: [row],
    });
  });

  it("uses the current build time on repeated releases and requires explicit API confirmation", () => {
    const rebuilt = { ...stamp, builtAt: "2026-12-29T11:00:00Z" };
    expect(makeSeoReport(stamp, [row], "true").confirmedByApi).toBe(false);
    expect(makeSeoReport(rebuilt, [row], true)).toStrictEqual({
      schema: 1, ...rebuilt, confirmedByApi: true, rows: [row],
    });
  });
});
