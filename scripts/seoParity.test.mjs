import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(file, "utf8").replaceAll("\r\n", "\n").trim();

// The site and CMS are built from independent branches and cannot import each other's modules.
test("site and CMS use the same title formatter", () => {
  const cms = process.env.SEO_CMS_FORMAT || "frontend-cms/src/admin/seo/formatTitle.ts";
  assert.equal(read("src/lib/seo/formatTitle.ts"), read(cms));
});
