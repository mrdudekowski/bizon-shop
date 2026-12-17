import assert from "node:assert/strict";
import test from "node:test";
import { TIRE_CATEGORIES as PUBLIC_CATEGORIES } from "../src/lib/catalog/tireCategories.ts";
import { TIRE_CATEGORIES as CMS_CATEGORIES } from "../frontend-cms/src/admin/domain/options.ts";
import { TIRE_CATEGORIES as BACKEND_CATEGORIES } from "../backend-app/src/admin/domain/options.ts";

// The three apps live on separate branches. Run with Node 24 in a combined checkout.
test("public, CMS and backend tire categories share the same order, including Winter", () => {
  const publicValues = PUBLIC_CATEGORIES.map((category) => category.value);
  assert.ok(publicValues.includes("winter"));
  assert.deepEqual(CMS_CATEGORIES.map((category) => category.value), publicValues);
  assert.deepEqual(BACKEND_CATEGORIES.map((category) => category.value), publicValues);
});
