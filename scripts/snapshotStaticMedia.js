import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { htmlEscapeJsonString } from "next/dist/shared/lib/htmlescape.js";

export const MAX_SNAPSHOT_MEDIA_BYTES = 20 * 1024 * 1024;
export const SNAPSHOT_MEDIA_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "application/pdf",
]);

const TEXT_FILE_EXTENSIONS = new Set([".html", ".txt", ".json", ".js", ".css", ".xml", ".webmanifest"]);
const EXTENSION_BY_MIME = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["video/mp4", ".mp4"],
  ["application/pdf", ".pdf"],
]);
const HTML_QUOTE_ENTITY_AT_URL_END = /(?:&quot|&#0*34|&#x0*22|&apos|&#0*39|&#x0*27);?(?=[),;]*$)/i;

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function normalizePublicBase(publicMediaUrl) {
  if (typeof publicMediaUrl !== "string" || !publicMediaUrl.trim()) {
    throw new Error("S3_PUBLIC_URL is required to create a media snapshot");
  }
  const base = new URL(publicMediaUrl.trim());
  if (!new Set(["http:", "https:"]).has(base.protocol) || base.username || base.password || base.search || base.hash) {
    throw new Error("S3_PUBLIC_URL must be an HTTP(S) base URL without credentials, query, or fragment");
  }
  base.pathname = `${base.pathname.replace(/\/+$/, "")}/`;
  return base;
}

function canonicalUrl(candidate) {
  const normalized = candidate
    .replace(/&amp;/g, "&")
    .replace(/\\u0026/gi, "&");
  const quoteEntity = normalized.match(HTML_QUOTE_ENTITY_AT_URL_END);
  const withoutQuoteEntity = quoteEntity?.index == null
    ? normalized
    : normalized.slice(0, quoteEntity.index) + normalized.slice(quoteEntity.index + quoteEntity[0].length);
  return withoutQuoteEntity.replace(/[),;]+$/, "");
}

function trailingMarkupSuffix(candidate) {
  const normalized = candidate
    .replace(/&amp;/g, "&")
    .replace(/\\u0026/gi, "&");
  const quoteEntity = normalized.match(HTML_QUOTE_ENTITY_AT_URL_END);
  if (quoteEntity?.index == null) return normalized.match(/[),;]+$/)?.[0] ?? "";
  const beforeQuote = normalized.slice(0, quoteEntity.index);
  const afterQuote = normalized.slice(quoteEntity.index + quoteEntity[0].length);
  const punctuationBeforeQuote = beforeQuote.match(/[),;]+$/)?.[0] ?? "";
  const punctuationAfterQuote = afterQuote.match(/[),;]+$/)?.[0] ?? "";
  return `${punctuationBeforeQuote}${punctuationAfterQuote}`;
}

function managedMediaUrl(value, base) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.origin !== base.origin || !parsed.pathname.startsWith(base.pathname)) return null;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("S3 media URLs must be public, stable URLs without credentials, query, or fragment");
  }
  return parsed.href;
}

async function listTextFiles(directory, relative = "") {
  const entries = await readdir(path.join(directory, relative), { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const entryRelative = path.join(relative, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listTextFiles(directory, entryRelative));
    } else if (entry.isFile() && TEXT_FILE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      files.push(entryRelative);
    }
  }
  return files;
}

async function pathExists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

function contentType(response) {
  return (response.headers.get("content-type") ?? "").split(";", 1)[0].trim().toLowerCase();
}

function hasExpectedSignature(body, mimeType) {
  if (mimeType === "image/png") return body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === "image/jpeg") return body.length >= 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
  if (mimeType === "image/webp") return body.length >= 12 && body.toString("ascii", 0, 4) === "RIFF" && body.toString("ascii", 8, 12) === "WEBP";
  if (mimeType === "application/pdf") return body.subarray(0, 5).toString("ascii") === "%PDF-";
  if (mimeType === "video/mp4") return body.length >= 8 && body.toString("ascii", 4, 8) === "ftyp";
  return false;
}

async function downloadMedia(sourceUrl, { fetchImpl, maxBytes }) {
  const response = await fetchImpl(sourceUrl, {
    method: "GET",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Media snapshot download failed with HTTP ${response.status}`);

  const mimeType = contentType(response);
  if (!SNAPSHOT_MEDIA_TYPES.has(mimeType)) throw new Error(`Media snapshot has unsupported media type: ${mimeType || "missing"}`);
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) throw new Error("Media snapshot file exceeds the configured size limit");

  const body = Buffer.from(await response.arrayBuffer());
  if (!body.length || body.length > maxBytes) throw new Error("Media snapshot file is empty or exceeds the configured size limit");
  if (!hasExpectedSignature(body, mimeType)) throw new Error(`Media snapshot bytes do not match ${mimeType}`);
  return { body, mimeType, sha256: sha256(body) };
}

async function readPreviousMediaManifest(previousOutputDir, previousManifest) {
  if (previousManifest?.schema === 1 && Array.isArray(previousManifest.files)) {
    return new Map(previousManifest.files
      .filter((file) => typeof file?.sourceUrl === "string")
      .map((file) => [file.sourceUrl, file]));
  }
  if (!previousOutputDir) return new Map();
  try {
    const parsed = JSON.parse(await readFile(path.join(previousOutputDir, "media-manifest.json"), "utf8"));
    if (parsed?.schema !== 1 || !Array.isArray(parsed.files)) return new Map();
    return new Map(parsed.files
      .filter((file) => typeof file?.sourceUrl === "string")
      .map((file) => [file.sourceUrl, file]));
  } catch {
    return new Map();
  }
}

async function reusePreviousMedia(sourceUrl, previousOutputDir, previousFiles, maxBytes, fetchPreviousFile) {
  const previous = previousFiles.get(sourceUrl);
  if (!previous || (!previousOutputDir && typeof fetchPreviousFile !== "function")) return null;
  if (typeof previous.path !== "string"
    || !/^\/snapshot-media\/[a-f0-9]{64}\.(jpg|png|webp|mp4|pdf)$/.test(previous.path)
    || !SNAPSHOT_MEDIA_TYPES.has(previous.mimeType)
    || !/^[a-f0-9]{64}$/.test(previous.sha256)
    || !Number.isSafeInteger(previous.byteSize)
    || previous.byteSize <= 0
    || previous.byteSize > maxBytes) return null;

  let body;
  try {
    if (previousOutputDir) {
      const previousPath = path.resolve(previousOutputDir, `.${previous.path}`);
      const mediaRoot = path.resolve(previousOutputDir, "snapshot-media");
      if (!previousPath.startsWith(`${mediaRoot}${path.sep}`)) return null;
      body = await readFile(previousPath);
    } else {
      body = Buffer.from(await fetchPreviousFile(previous.path, previous));
    }
    if (body.length !== previous.byteSize
      || sha256(body) !== previous.sha256
      || !hasExpectedSignature(body, previous.mimeType)) return null;
    return { body, mimeType: previous.mimeType, sha256: previous.sha256, reusedFromPreviousRelease: true };
  } catch {
    return null;
  }
}

// Next exports metadata as HTML, React props in .txt, and those props escaped
// once more inside self.__next_f.push. The same file can also be a local asset.
function isMetadataImage(content, offset, textRecord) {
  const prefix = content.slice(Math.max(0, offset - 80), offset).replaceAll("\\", "");
  if (textRecord) return textRecord === "jsonld" && /"(?:image|logo)"\s*:\s*"$/.test(prefix);
  if (/<meta\s+(?:property="og:image"|name="twitter:image")\s+content="$/.test(prefix)) return true;
  if (/(?:\{"property":"og:image"|\{"name":"twitter:image"),"content":"$/.test(prefix)) return true;
  if (!/"(?:image|logo)"\s*:\s*"$/.test(prefix)) return false;

  // An ordinary component may have an "image" prop too. Stay inside the
  // JSON-LD script or its serialized __html string, up to the first unescaped quote.
  const type = "application/ld+json";
  const start = content.lastIndexOf(type, offset);
  if (start < 0) return false;
  const context = content.slice(start + type.length, offset);
  if (context.startsWith('">')) return !context.includes("</script>");
  const props = context.startsWith('\\"') ? context.replace(/\\(["\\])/g, "$1") : context;
  return /^","dangerouslySetInnerHTML":\{"__html":"(?:[^"\\]|\\.)*$/.test(props);
}

// Flight T records have a hexadecimal UTF-8 byte count and no trailing newline.
// The script referencing a long JSON-LD string may follow the string itself.
function mapFlight(chunks, transform) {
  const stream = chunks.join("");
  // A push boundary can split a metadata property or the URL itself, even
  // without T records. Only a single plain chunk is safe to process directly.
  if (chunks.length === 1 && !/:T[a-f0-9]+,/.test(stream)) return [transform(stream)];
  const references = /"type":"application\/ld\+json","dangerouslySetInnerHTML":\{"__html":"\$([a-f0-9]+)"/g;
  const jsonLdIds = new Set(Array.from(stream.matchAll(references), (match) => match[1]));
  const bytes = Buffer.from(stream);
  const output = chunks.map(() => "");
  let chunk = 0;
  let chunkOffset = 0;
  let changed = false;
  function append(original, rewritten) {
    if (original !== rewritten) changed = true;
    output[chunk] += rewritten;
    chunkOffset += original.length;
    while (chunk < chunks.length && chunkOffset >= chunks[chunk].length) {
      chunkOffset -= chunks[chunk++].length;
    }
  }

  for (let pos = 0; pos < bytes.length;) {
    const header = /^([a-f0-9]+):T([a-f0-9]+),/.exec(bytes.toString("utf8", pos, pos + 32));
    if (!header) {
      const newline = bytes.indexOf(10, pos);
      const end = newline === -1 ? bytes.length : newline + 1;
      const row = bytes.toString("utf8", pos, end);
      append(row, transform(row));
      pos = end;
      continue;
    }
    const start = pos + header[0].length;
    const end = start + parseInt(header[2], 16);
    if (end > bytes.length) throw new Error("Truncated Flight text record in static export");
    const text = bytes.toString("utf8", start, end);
    const value = transform(text, jsonLdIds.has(header[1]) ? "jsonld" : "text");
    append(header[0], header[1] + ":T" + Buffer.byteLength(value).toString(16) + ",");
    if (text) append(text, value);
    pos = end;
  }
  return changed ? output : chunks;
}

function mapExport(relativePath, content, transform) {
  if (relativePath.endsWith(".txt")) return mapFlight([content], transform)[0];
  if (!relativePath.endsWith(".html") || !content.includes("self.__next_f.push([1,")) return transform(content);

  // Next can put a header and its payload in separate inline script pushes.
  const pushes = [...content.matchAll(/self\.__next_f\.push\(\[1,("[^<]*?")\]\)<\/script>/g)];
  if (!pushes.length) return transform(content);
  const chunks = pushes.map((push) => JSON.parse(push[1]));
  const mapped = mapFlight(chunks, transform);
  let cursor = 0;
  let html = "";
  for (const [index, push] of pushes.entries()) {
    html += transform(content.slice(cursor, push.index));
    html += chunks[index] === mapped[index] ? push[0]
      : push[0].replace(push[1], () => htmlEscapeJsonString(JSON.stringify(mapped[index])));
    cursor = push.index + push[0].length;
  }
  return html + transform(content.slice(cursor));
}

/** Copy managed files to the export, keeping ordinary asset paths local to the serving host. */
export async function createMediaSnapshot({
  outDir,
  previousOutputDir = undefined,
  previousManifest = undefined,
  fetchPreviousFile = undefined,
  revision,
  publicMediaUrl,
  publicOrigin = undefined,
  fetchImpl = fetch,
  maxBytes = MAX_SNAPSHOT_MEDIA_BYTES,
  now = () => new Date().toISOString(),
}) {
  if (!outDir || typeof revision !== "string" || !/^sha256:[a-f0-9]{64}$/.test(revision)) {
    throw new Error("A static output directory and valid content revision are required for the media snapshot");
  }
  const base = normalizePublicBase(publicMediaUrl);
  const textFiles = await listTextFiles(outDir);
  const previousFiles = await readPreviousMediaManifest(previousOutputDir, previousManifest);
  const contents = new Map();
  const referencedUrls = new Set();

  for (const relativePath of textFiles) {
    const content = await readFile(path.join(outDir, relativePath), "utf8");
    contents.set(relativePath, content);
    mapExport(relativePath, content, (segment) => {
      for (const match of segment.matchAll(/https?:\/\/[^\s"'<>\\]+/g)) {
        const url = managedMediaUrl(canonicalUrl(match[0]), base);
        if (url) referencedUrls.add(url);
      }
      return segment;
    });
  }

  const files = [];
  const replacements = new Map();
  for (const sourceUrl of [...referencedUrls].sort()) {
    let downloaded;
    try {
      downloaded = await downloadMedia(sourceUrl, { fetchImpl, maxBytes });
    } catch (error) {
      downloaded = await reusePreviousMedia(sourceUrl, previousOutputDir, previousFiles, maxBytes, fetchPreviousFile);
      if (!downloaded) {
        const message = error instanceof Error ? error.message : "Media snapshot download failed";
        const sourcePath = new URL(sourceUrl).pathname;
        throw new Error(
          `${message} for ${sourcePath}. Ensure this object is publicly readable at S3_PUBLIC_URL or available in a verified previous release.`,
          { cause: error },
        );
      }
    }
    const extension = EXTENSION_BY_MIME.get(downloaded.mimeType);
    const relativePath = `snapshot-media/${downloaded.sha256}${extension}`;
    const targetPath = path.join(outDir, relativePath);
    await mkdir(path.dirname(targetPath), { recursive: true });
    await writeFile(targetPath, downloaded.body);
    replacements.set(sourceUrl, `/${relativePath}`);
    const parsed = new URL(sourceUrl);
    files.push({
      sourceKey: decodeURIComponent(parsed.pathname.slice(base.pathname.length)),
      sourceUrl,
      path: `/${relativePath}`,
      mimeType: downloaded.mimeType,
      byteSize: downloaded.body.length,
      sha256: downloaded.sha256,
      ...(downloaded.reusedFromPreviousRelease ? { reusedFromPreviousRelease: true } : {}),
    });
  }

  for (const [relativePath, original] of contents) {
    const page = publicOrigin && /\.(?:html|txt)$/i.test(relativePath);
    const rewritten = mapExport(relativePath, original, (segment, textRecord) => segment.replace(/https?:\/\/[^\s"'<>\\]+/g, (raw, offset) => {
      const sourceUrl = managedMediaUrl(canonicalUrl(raw), base);
      const localPath = sourceUrl ? replacements.get(sourceUrl) : undefined;
      if (!localPath) return raw;
      const url = page && isMetadataImage(segment, offset, textRecord) ? new URL(localPath, publicOrigin).href : localPath;
      return url + trailingMarkupSuffix(raw);
    }));
    const remaining = [...rewritten.matchAll(/https?:\/\/[^\s"'<>\\]+/g)]
      .map(([url]) => managedMediaUrl(canonicalUrl(url), base))
      .filter(Boolean);
    if (remaining.length > 0) throw new Error("Media snapshot left an external S3 reference in the static output");
    if (rewritten !== original) await writeFile(path.join(outDir, relativePath), rewritten, "utf8");
  }

  const manifest = { schema: 1, revision, generatedAt: now(), files };
  const manifestPath = path.join(outDir, "media-manifest.json");
  const temporaryManifestPath = `${manifestPath}.tmp`;
  await writeFile(temporaryManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  await rename(temporaryManifestPath, manifestPath);

  const manifestSha256 = sha256(Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8"));
  return { manifestPath: "/media-manifest.json", manifestSha256, mediaCount: files.length };
}
