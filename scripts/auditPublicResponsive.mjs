#!/usr/bin/env node

import { mkdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_BASE_URL = "http://localhost:3000";
const DEFAULT_OUTPUT_DIR = "tmp/responsive-audit-2026-12-16/run-01";
const DEFAULT_VIEWPORTS = [
  "320x568",
  "390x844",
  "768x1024",
  "1024x768",
  "1440x900",
  "1920x1080",
  "2560x1440",
  "3840x2160",
];

const SUPPLEMENTAL_ROUTES = [
  "/branding",
  "/selection",
  "/models/view/?type=tbr&model=dsr158",
  "/cart",
  "/shop/cart/",
  "/delivery/",
  "/delivery-geography/",
];

export function normalizeRouteEntry(value, baseUrl) {
  const parsed = new URL(value, baseUrl);
  return `${parsed.pathname}${parsed.search}`;
}

export function parseViewportSpec(value) {
  const match = /^(\d+)x(\d+)(?:@(\d+(?:\.\d+)?))?$/.exec(String(value));
  if (!match) throw new Error(`Invalid viewport "${value}"; expected WIDTHxHEIGHT or WIDTHxHEIGHT@DPR.`);
  const width = Number(match[1]);
  const height = Number(match[2]);
  const deviceScaleFactor = Number(match[3] ?? 1);
  if (width <= 0 || height <= 0 || deviceScaleFactor <= 0) {
    throw new Error(`Viewport dimensions and DPR must be positive: "${value}".`);
  }
  return { width, height, deviceScaleFactor };
}

export function viewportName({ width, height, deviceScaleFactor = 1 }) {
  const dpr = Number.isInteger(deviceScaleFactor) ? deviceScaleFactor : String(deviceScaleFactor).replace(".", "p");
  return `${width}x${height}@${dpr}x`;
}

export function classifyDocumentWidth(clientWidth, scrollWidth, tolerance = 1) {
  return scrollWidth - clientWidth > tolerance ? "overflow" : "pass";
}

export function classifyVisibility({ display, visibility, opacity, width, height, position = "static", overflow = "visible" }) {
  const opacityValue = Number.parseFloat(opacity ?? "1");
  const visuallyClipped = position === "absolute" && width <= 1 && height <= 1 && overflow === "hidden";
  return display === "none"
    || visibility === "hidden"
    || visibility === "collapse"
    || opacityValue <= 0.01
    || width <= 0
    || height <= 0
    || visuallyClipped
    ? "hidden"
    : "visible";
}

export function classifyInternalScroller({ visible, overflowX, clientWidth, scrollWidth, tolerance = 1 }) {
  if (!visible || !["auto", "scroll", "overlay"].includes(overflowX)) return "none";
  return scrollWidth - clientWidth > tolerance ? "scrollable" : "no-overflow";
}

export function classifyHttpStatus(route, status) {
  if (status === 404 && ["/branding", "/branding/", "/delivery", "/delivery/"].includes(route)) return "expected-not-found";
  if (status >= 500) return "server-error";
  if (status >= 400) return "unexpected-http-error";
  return "pass";
}

export function classifyImageLoad({ visible, complete, naturalWidth, requestFailed = false }) {
  if (!visible) return "hidden";
  if (requestFailed) return "network-unavailable";
  if (!complete) return "loading";
  return naturalWidth > 0 ? "loaded" : "broken";
}

export function isNavigationTransitionError(error, requestedUrl, finalUrl) {
  const message = error instanceof Error ? error.message : String(error);
  return requestedUrl !== finalUrl
    && /execution context was destroyed|interrupted by another navigation/i.test(message);
}

function parseArgs(argv) {
  const options = {
    baseUrl: DEFAULT_BASE_URL,
    outputDir: DEFAULT_OUTPUT_DIR,
    routes: null,
    viewports: DEFAULT_VIEWPORTS.map(parseViewportSpec),
    captureSections: false,
    includeSupplemental: true,
    settleMs: 650,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--capture-sections") options.captureSections = true;
    else if (arg === "--no-supplemental") options.includeSupplemental = false;
    else if (arg === "--base-url" && next) { options.baseUrl = next; index += 1; }
    else if (arg === "--output-dir" && next) { options.outputDir = next; index += 1; }
    else if (arg === "--routes" && next) { options.routes = next.split(",").map((route) => route.trim()).filter(Boolean); index += 1; }
    else if (arg === "--viewports" && next) { options.viewports = next.split(",").map(parseViewportSpec); index += 1; }
    else if (arg === "--settle-ms" && next) { options.settleMs = Number(next); index += 1; }
    else throw new Error(`Unknown or incomplete option: ${arg}`);
  }

  return options;
}

function printHelp() {
  process.stdout.write([
    "Read-only responsive audit of a local public site.",
    "",
    "Usage:",
    "  node scripts/auditPublicResponsive.mjs [options]",
    "",
    "Options:",
    `  --base-url URL             Local app URL (default ${DEFAULT_BASE_URL})`,
    `  --output-dir PATH          New directory under repo root (default ${DEFAULT_OUTPUT_DIR})`,
    "  --routes /,/shop/          Comma-separated routes; otherwise load sitemap.xml",
    `  --viewports SPECS          Comma-separated WIDTHxHEIGHT[@DPR] (default ${DEFAULT_VIEWPORTS.join(",")})`,
    "  --capture-sections         Scroll to and screenshot each visible section/heading",
    "  --no-supplemental          Do not add legacy/client routes to the sitemap list",
    "  --settle-ms N              Wait after each section scroll (default 650)",
    "  --help                     Show this help",
    "",
    "Only localhost and 127.0.0.1 base URLs are accepted. Existing output directories are never overwritten.",
  ].join("\n"));
}

function assertSafeLocalBase(baseUrl) {
  const url = new URL(baseUrl);
  if (!new Set(["localhost", "127.0.0.1", "::1"]).has(url.hostname)) {
    throw new Error(`Refusing non-local base URL: ${url.origin}`);
  }
  return url.origin;
}

function resolveOutputDir(outputDir) {
  const resolved = path.resolve(REPO_ROOT, outputDir);
  const relative = path.relative(REPO_ROOT, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Output directory must stay inside the repository root.");
  }
  return resolved;
}

async function ensureNewOutputDir(outputDir) {
  try {
    await access(outputDir);
    throw new Error(`Refusing to overwrite existing audit directory: ${outputDir}`);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  await mkdir(outputDir, { recursive: true });
  await mkdir(path.join(outputDir, "screenshots"), { recursive: true });
}

async function writeJson(outputDir, name, value) {
  await writeFile(path.join(outputDir, name), `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function loadRouteManifest(page, baseUrl, routeOverrides, includeSupplemental) {
  let routes;
  if (routeOverrides) {
    routes = routeOverrides;
  } else {
    const response = await page.goto(`${baseUrl}/sitemap.xml`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (!response || response.status() >= 400) throw new Error(`Could not read local sitemap (status ${response?.status() ?? "no response"}).`);
    const locations = await page.locator("loc").allTextContents();
    if (!locations.length) throw new Error("The local sitemap contains no <loc> routes.");
    routes = locations.map((location) => normalizeRouteEntry(location, baseUrl));
  }

  if (includeSupplemental) routes.push(...SUPPLEMENTAL_ROUTES);
  return [...new Set(routes.map((route) => normalizeRouteEntry(route, baseUrl)))];
}

function routeSlug(route) {
  const parsed = new URL(route, DEFAULT_BASE_URL);
  const parts = parsed.pathname.split("/").filter(Boolean);
  const pathSlug = parts.length ? parts.join("-") : "home";
  const querySlug = parsed.search ? `-${Buffer.from(parsed.search).toString("base64url").slice(0, 24)}` : "";
  return `${pathSlug}${querySlug}`.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 90);
}

async function waitForPageSettled(page, settleMs, waitForLoad = true) {
  let previousUrl = "";
  let stablePolls = 0;
  for (let poll = 0; poll < 18 && stablePolls < 3; poll += 1) {
    await page.waitForTimeout(100);
    const currentUrl = page.url();
    stablePolls = currentUrl === previousUrl ? stablePolls + 1 : 0;
    previousUrl = currentUrl;
  }
  if (waitForLoad) await page.waitForLoadState("load", { timeout: 8_000 }).catch(() => undefined);
  try {
    await page.evaluate(async () => {
      await Promise.race([
        document.fonts?.ready ?? Promise.resolve(),
        new Promise((resolve) => setTimeout(resolve, 3_000)),
      ]);
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/execution context was destroyed/i.test(message)) throw error;
      if (waitForLoad) await page.waitForLoadState("load", { timeout: 8_000 }).catch(() => undefined);
  }
  await page.waitForTimeout(settleMs);
}

async function waitForKnownRedirect(page, route, baseUrl) {
  const expectedTargets = new Map([
    ["/selection", "/models/"],
    ["/selection/", "/models/"],
    ["/delivery-geography", "/recovery/"],
    ["/delivery-geography/", "/recovery/"],
  ]);
  const parsed = new URL(route, `${baseUrl}/`);
  const expectedPath = expectedTargets.get(parsed.pathname);
  if (!expectedPath) return null;
  await page.waitForURL((url) => url.pathname.replace(/\/?$/, "/") === expectedPath, { timeout: 10_000 }).catch(() => undefined);
  return expectedPath;
}

async function collectGeometryAfterNavigation(page, settleMs) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await collectGeometry(page);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/execution context was destroyed/i.test(message) || attempt === 2) throw error;
      await waitForPageSettled(page, settleMs, false);
    }
  }
  throw new Error("Could not collect geometry after route navigation settled.");
}

async function collectGeometry(page) {
  const geometry = await page.evaluate(() => {
    const textOf = (element) => (element.innerText || element.textContent || "").replace(/\s+/g, " ").trim().slice(0, 180);
    const boxOf = (element) => {
      const rect = element.getBoundingClientRect();
      return {
        x: Math.round(rect.x * 100) / 100,
        y: Math.round((rect.y + window.scrollY) * 100) / 100,
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100,
      };
    };
    const isDisplayed = (element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const visuallyClipped = style.position === "absolute"
        && rect.width <= 1
        && rect.height <= 1
        && style.overflow === "hidden";
      return style.display !== "none"
        && style.visibility !== "hidden"
        && !visuallyClipped
        && Number.parseFloat(style.opacity || "1") > 0.01
        && rect.width > 0
        && rect.height > 0;
    };
    const visibilityStyleOf = (element) => {
      const style = getComputedStyle(element);
      const box = boxOf(element);
      return {
        display: style.display,
        visibility: style.visibility,
        opacity: style.opacity,
        width: box.width,
        height: box.height,
        position: style.position,
        overflow: style.overflow,
      };
    };
    const inViewport = (element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0
        && rect.bottom > 0 && rect.right > 0
        && rect.top < window.innerHeight && rect.left < window.innerWidth;
    };
    const main = document.querySelector("main") || document.body;
    const headings = [...main.querySelectorAll("h1,h2,h3")].map((element) => {
      const style = getComputedStyle(element);
      return {
        tag: element.tagName,
        text: textOf(element),
        className: typeof element.className === "string" ? element.className : "",
        visible: isDisplayed(element),
        visibilityStyle: visibilityStyleOf(element),
        inViewport: inViewport(element),
        box: boxOf(element),
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        display: style.display,
        maxWidth: style.maxWidth,
        minWidth: style.minWidth,
        gridTemplateColumns: style.gridTemplateColumns,
      };
    });
    const semanticSections = [...main.querySelectorAll("section")].map((element, index) => ({
      index,
      heading: textOf(element.querySelector("h1,h2,h3") || element),
      className: typeof element.className === "string" ? element.className : "",
      visible: isDisplayed(element),
      visibilityStyle: visibilityStyleOf(element),
      box: boxOf(element),
    }));
    const controls = [...main.querySelectorAll("a,button,input,select,textarea,[role=button]")].map((element) => ({
      tag: element.tagName,
      role: element.getAttribute("role"),
      text: textOf(element),
      label: element.getAttribute("aria-label") || element.labels?.[0]?.innerText?.trim() || "",
      type: element.getAttribute("type"),
      visible: isDisplayed(element),
      visibilityStyle: visibilityStyleOf(element),
      inViewport: inViewport(element),
      disabled: "disabled" in element ? element.disabled : false,
      box: boxOf(element),
    }));
    const images = [...document.images].map((element) => {
      const visible = isDisplayed(element);
      return {
        src: element.currentSrc || element.src,
        alt: element.alt,
        loading: element.loading,
        complete: element.complete,
        naturalWidth: element.naturalWidth,
        naturalHeight: element.naturalHeight,
        state: !visible
          ? "hidden"
          : !element.complete
            ? "loading"
            : element.naturalWidth > 0 ? "loaded" : "broken",
        visible,
        visibilityStyle: visibilityStyleOf(element),
        inViewport: inViewport(element),
        box: boxOf(element),
      };
    });
    const internalScrollers = [...main.querySelectorAll("*")].filter((element) => {
      if (!isDisplayed(element)) return false;
      const style = getComputedStyle(element);
      return element.scrollWidth > element.clientWidth + 1
        && ["auto", "scroll", "overlay"].includes(style.overflowX);
    }).map((element) => ({
      tag: element.tagName,
      className: typeof element.className === "string" ? element.className : "",
      text: textOf(element),
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      overflowX: getComputedStyle(element).overflowX,
      box: boxOf(element),
    }));
    const mainSections = semanticSections.length
      ? semanticSections
      : headings.filter((heading) => heading.visible && ["H1", "H2"].includes(heading.tag)).map((heading, index) => ({
        index,
        heading: heading.text,
        className: heading.className,
        visible: heading.visible,
        visibilityStyle: heading.visibilityStyle,
        box: heading.box,
        fallbackHeading: true,
      }));

    return {
      title: document.title,
      finalUrl: `${location.pathname}${location.search}`,
      h1: textOf(main.querySelector("h1") || document.createElement("span")),
      viewport: { innerWidth: window.innerWidth, innerHeight: window.innerHeight, dpr: window.devicePixelRatio },
      document: {
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth > 1,
      },
      mainBox: boxOf(main),
      semanticSectionCount: semanticSections.length,
      sections: mainSections,
      headings,
      controls,
      images,
      internalScrollers,
      pendingRevealCount: document.querySelectorAll('[data-scroll-reveal-state="pending"]').length,
    };
  });
  for (const group of [geometry.headings, geometry.sections, geometry.controls, geometry.images]) {
    for (const item of group) {
      item.visibilityState = classifyVisibility(item.visibilityStyle);
      item.visible = item.visibilityState === "visible";
    }
  }
  for (const scroller of geometry.internalScrollers) {
    scroller.state = classifyInternalScroller({
      visible: true,
      overflowX: scroller.overflowX,
      clientWidth: scroller.clientWidth,
      scrollWidth: scroller.scrollWidth,
    });
  }
  return geometry;
}

async function captureSections(page, geometry, outputDir, viewport, route, settleMs) {
  const main = page.locator("main").first();
  const semanticCount = geometry.semanticSectionCount;
  const targets = semanticCount
    ? await main.locator("section").evaluateAll((elements) => elements.map((element, index) => ({
      index,
      text: (element.querySelector("h1,h2,h3")?.innerText || element.innerText || "section").replace(/\s+/g, " ").trim().slice(0, 80),
    })))
    : await main.locator("h1,h2").evaluateAll((elements) => elements.map((element, index) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const visuallyClipped = style.position === "absolute"
        && rect.width <= 1
        && rect.height <= 1
        && style.overflow === "hidden";
      return {
        index,
        text: (element.innerText || "heading").replace(/\s+/g, " ").trim().slice(0, 80),
        visible: style.display !== "none" && style.visibility !== "hidden" && !visuallyClipped && rect.width > 1 && rect.height > 1,
      };
    }).filter((target) => target.visible));
  const screenshots = [];

  for (const target of targets) {
    const locator = semanticCount ? main.locator("section").nth(target.index) : main.locator("h1,h2").nth(target.index);
    const displayed = await locator.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
    }).catch(() => false);
    if (!displayed) {
      screenshots.push({ ...target, status: "skipped-hidden" });
      continue;
    }

    await locator.evaluate((element) => element.scrollIntoView({ block: "start", behavior: "instant" }));
    await page.evaluate(() => window.scrollBy(0, -Math.min(96, window.scrollY)));
    await page.waitForTimeout(settleMs);
    const current = await locator.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y + window.scrollY), width: Math.round(rect.width), height: Math.round(rect.height) };
    });
    const id = `section-${String(target.index + 1).padStart(2, "0")}`;
    const relativePath = path.join("screenshots", viewportName(viewport), `${routeSlug(route)}-${id}.png`);
    await page.screenshot({ path: path.join(outputDir, relativePath), animations: "disabled", caret: "hide" });
    screenshots.push({ ...target, status: "captured", screenshot: relativePath, geometry: current ?? null });
  }

  return screenshots;
}

async function runAudit(options) {
  const baseUrl = assertSafeLocalBase(options.baseUrl);
  if (!Number.isFinite(options.settleMs) || options.settleMs < 0 || options.settleMs > 10_000) {
    throw new Error("--settle-ms must be between 0 and 10000.");
  }
  const outputDir = resolveOutputDir(options.outputDir);
  await ensureNewOutputDir(outputDir);

  const browser = await chromium.launch({ headless: true });
  const manifestPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  let routes;
  try {
    routes = await loadRouteManifest(manifestPage, baseUrl, options.routes, options.includeSupplemental);
  } finally {
    await manifestPage.close();
  }
  await writeJson(outputDir, "routes.json", routes.map((route, index) => ({ index, route })));

  const geometryResults = [];
  const consoleErrors = [];
  const networkErrors = [];
  const runConfig = {
    startedAt: new Date().toISOString(),
    baseUrl,
    outputDir: path.relative(REPO_ROOT, outputDir),
    routes,
    viewports: options.viewports,
    captureSections: options.captureSections,
    settleMs: options.settleMs,
    browser: await browser.version(),
    node: process.version,
  };
  await writeJson(outputDir, "run.json", runConfig);

  try {
    for (const viewport of options.viewports) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: viewport.deviceScaleFactor,
        reducedMotion: "no-preference",
      });
      const page = await context.newPage();
      let failedRequestsForCurrentRoute = new Set();
      page.setDefaultNavigationTimeout(30_000);
      page.setDefaultTimeout(10_000);
      page.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push({ route: page.url(), viewport: viewportName(viewport), text: message.text() });
      });
      page.on("pageerror", (error) => consoleErrors.push({ route: page.url(), viewport: viewportName(viewport), text: error.message, source: "pageerror" }));
      page.on("requestfailed", (request) => {
        const failure = request.failure()?.errorText ?? "unknown";
        failedRequestsForCurrentRoute.add(request.url());
        networkErrors.push({
          route: page.url(),
          viewport: viewportName(viewport),
          request: request.url(),
          failure,
          classification: failure === "net::ERR_ABORTED" ? "navigation-cancelled" : "request-failed",
        });
      });

      for (let index = 0; index < routes.length; index += 1) {
        const route = routes[index];
        const result = {
          route,
          viewport: viewportName(viewport),
          viewportSpec: viewport,
          startedAt: new Date().toISOString(),
        };
        failedRequestsForCurrentRoute = new Set();
        process.stdout.write(`[${viewportName(viewport)}] ${index + 1}/${routes.length} ${route}\n`);
        try {
          const requestedUrl = new URL(route, `${baseUrl}/`).href;
          let response;
          try {
            response = await page.goto(requestedUrl, { waitUntil: "domcontentloaded" });
          } catch (error) {
            if (!isNavigationTransitionError(error, requestedUrl, page.url())) throw error;
            result.navigationTransition = {
              kind: "client-or-meta-redirect",
              requestedUrl,
              observedUrl: page.url(),
              message: error instanceof Error ? error.message : String(error),
            };
          }
          result.status = response?.status() ?? null;
          result.httpStatusState = result.status === null ? "not-observed" : classifyHttpStatus(route, result.status);
          result.expectedClientRedirect = await waitForKnownRedirect(page, route, baseUrl);
          await waitForPageSettled(page, options.settleMs, options.captureSections);
          result.geometry = await collectGeometryAfterNavigation(page, options.settleMs);
          for (const image of result.geometry.images) {
            if (image.state === "broken" && failedRequestsForCurrentRoute.has(image.src)) {
              image.state = classifyImageLoad({
                visible: image.visible,
                complete: image.complete,
                naturalWidth: image.naturalWidth,
                requestFailed: true,
              });
            }
          }
          result.finalUrl = page.url();
          if (options.captureSections) {
            result.screenshots = await captureSections(page, result.geometry, outputDir, viewport, route, options.settleMs);
          }
        } catch (error) {
          result.error = error instanceof Error ? error.message : String(error);
          result.finalUrl = page.url();
        }
        result.finishedAt = new Date().toISOString();
        geometryResults.push(result);
        await writeJson(outputDir, "geometry.json", geometryResults);
        await writeJson(outputDir, "console-errors.json", consoleErrors);
        await writeJson(outputDir, "network-errors.json", networkErrors);
      }

      await context.close();
    }
  } finally {
    await browser.close();
  }

  const summary = {
    finishedAt: new Date().toISOString(),
    routeCount: routes.length,
    viewportCount: options.viewports.length,
    resultCount: geometryResults.length,
    navigationErrors: geometryResults.filter((result) => result.error).length,
    httpFailures: geometryResults.filter((result) => ["server-error", "unexpected-http-error"].includes(result.httpStatusState))
      .map(({ route, viewport, status, finalUrl, httpStatusState }) => ({ route, viewport, status, finalUrl, httpStatusState })),
    documentOverflows: geometryResults.filter((result) => result.geometry?.document?.overflow).map(({ route, viewport, geometry }) => ({ route, viewport, document: geometry.document })),
    brokenVisibleImages: geometryResults.flatMap((result) => (result.geometry?.images ?? [])
      .filter((image) => image.state === "broken")
      .map((image) => ({ route: result.route, viewport: result.viewport, src: image.src, box: image.box }))),
    consoleErrorCount: consoleErrors.length,
    networkErrorCount: networkErrors.length,
    abortedRequestCount: networkErrors.filter((entry) => entry.classification === "navigation-cancelled").length,
    networkUnavailableImages: geometryResults.flatMap((result) => (result.geometry?.images ?? [])
      .filter((image) => image.state === "network-unavailable")
      .map((image) => ({ route: result.route, viewport: result.viewport, src: image.src, box: image.box }))),
  };
  await writeJson(outputDir, "summary.json", summary);
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  return summary;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }
  await runAudit(options);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  });
}
