import { afterEach, expect, it, vi } from "vitest";

import { checkSiteHost } from "../../../scripts/checkSiteHost.mjs";

const ciOrigin = "https://bizon-ci-fixture.invalid";
const e2eOrigin = "https://bizon-e2e.local.test";

it.each([
  "bizontires.example",
  "localhost",
  "preview.LOCALHOST.",
  "bizon-ci-fixture.invalid",
  "bizon-e2e.local.test",
  "127.0.0.2",
  "[::1]",
])("rejects %s in a public release", (host) => {
  expect(() => checkSiteHost(new URL(`https://${host}`))).toThrow();
});

it("accepts a public origin without a fixture mode", () => {
  checkSiteHost(new URL("https://tires.ru"));
});

it("accepts each fixture only in its own build mode", () => {
  checkSiteHost(new URL(ciOrigin), "ci");
  checkSiteHost(new URL(e2eOrigin), "e2e");
  expect(() => checkSiteHost(new URL(ciOrigin), "e2e")).toThrow();
  expect(() => checkSiteHost(new URL(e2eOrigin), "ci")).toThrow();
  expect(() => checkSiteHost(new URL(`${ciOrigin}:8443`), "ci")).toThrow();
  expect(() => checkSiteHost(new URL("https://bizontires.example"), "ci")).toThrow();
  expect(() => checkSiteHost(new URL("https://tires.ru"), "ci")).toThrow();
  expect(() => checkSiteHost(new URL("https://tires.ru"), "unknown")).toThrow();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("enforces the fixture mode in the production Next.js config", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("CONTENT_API_URL", "http://127.0.0.1:4001");
  vi.stubEnv("NEXT_PUBLIC_API_URL", "http://127.0.0.1:4001");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", ciOrigin);
  vi.stubEnv("BIZON_SEO_FIXTURE", undefined);
  await expect(import("../../../next.config.mjs")).rejects.toThrow(/SEO host/);

  vi.resetModules();
  vi.stubEnv("BIZON_SEO_FIXTURE", "ci");
  await expect(import("../../../next.config.mjs")).resolves.toBeDefined();
});
