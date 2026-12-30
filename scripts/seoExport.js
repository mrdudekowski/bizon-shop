import { Window } from "happy-dom";

function rejectRequest() {
  throw new Error("Resource loading is disabled while reading static SEO metadata");
}

// DOMParser creates a fresh document per call. Build inputs must never run
// scripts, navigate frames or load files while we read the exported markup.
const window = new Window({
  settings: {
    enableJavaScriptEvaluation: false,
    disableJavaScriptFileLoading: true,
    enableCSSFileLoading: false,
    enableImageFileLoading: false,
    enableIframePageLoading: false,
    enableFileSystemHttpRequests: false,
    disableComputedStyleRendering: true,
    fetch: { interceptor: { beforeAsyncRequest: rejectRequest, beforeSyncRequest: rejectRequest } },
  },
});
const parser = new window.DOMParser();

function attr(node, name) {
  return node?.getAttribute(name)?.trim() ?? "";
}

/** Read only static head values and reject non-indexable sitemap entries. */
export function readSeoRow(html, routeUrl) {
  const route = new URL(routeUrl);
  const path = route.pathname;
  const head = parser.parseFromString(html, "text/html").head;
  const title = head.querySelector("title")?.textContent.trim() ?? "";
  const links = [...head.querySelectorAll("link[rel]")].filter((link) =>
    attr(link, "rel").toLowerCase().split(/\s+/).includes("canonical"));
  if (links.length !== 1) throw new Error(`Expected one canonical link: ${path}`);
  const canonical = attr(links[0], "href");
  if (canonical !== route.href) {
    throw new Error(`Static page canonical does not match its sitemap route: ${path}`);
  }

  const meta = [...head.querySelectorAll("meta")];
  const named = (name) => meta.filter((tag) => attr(tag, "name").toLowerCase() === name);
  const robots = named("robots").map((tag) => attr(tag, "content")).filter(Boolean).join(", ");
  const directives = [robots, ...named("googlebot").map((tag) => attr(tag, "content"))];
  if (directives.some((value) => /(?:^|[\s,])(noindex|none)(?:$|[\s,])/i.test(value))) {
    throw new Error(`Sitemap contains noindex: ${path}`);
  }
  if (meta.some((tag) => attr(tag, "http-equiv").toLowerCase() === "refresh")) {
    throw new Error(`Sitemap contains refresh: ${path}`);
  }
  if (!title) throw new Error(`Static page has no non-empty title: ${path}`);
  const description = attr(named("description")[0], "content");
  if (!description) throw new Error(`Static page has no non-empty description: ${path}`);
  const image = meta.find((tag) => attr(tag, "property").toLowerCase() === "og:image");
  return { path, title, description, canonical, robots, ogImage: attr(image, "content") || null };
}

/** Only the release stamp and validated public head fields belong in this file. */
export function makeSeoReport({ revision, builtAt }, rows, confirmedByApi) {
  return {
    schema: 1,
    revision,
    builtAt,
    confirmedByApi: confirmedByApi === true,
    rows: rows.map(({ path, title, description, canonical, robots, ogImage }) =>
      ({ path, title, description, canonical, robots, ogImage })),
  };
}
