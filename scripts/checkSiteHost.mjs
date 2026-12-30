/** @param {URL} url */
export function checkSiteHost(url, mode = "") {
  if (mode === "ci" && url.origin === "https://bizon-ci-fixture.invalid") return;
  if (mode === "e2e" && url.origin === "https://bizon-e2e.local.test") return;

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (mode || /(^|\.)(example|invalid|test|localhost)$/.test(host)
    || /^127\./.test(host) || host === "[::1]") {
    throw new Error("Unexpected public SEO host or fixture mode");
  }
}
