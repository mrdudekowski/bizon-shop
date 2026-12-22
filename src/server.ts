import http from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { dispatchAdminCall } from "./adminDispatch";
import { isRequestOriginAllowed, localOriginHeaders } from "./adminCors";
import {
  authenticate,
  bootstrapAccounts,
  clearedSessionCookie,
  endSession,
  readSession,
  readSessionCookie,
  sessionCookie,
  startSession,
  type AuthenticatedAccount,
} from "./admin/server/adminAuth";
import { assertSchemaReady } from "./schemaReadiness";
import { checkBackendReadiness } from "./readiness";
import { createContentRevision, createRequestLogRecord } from "./requestTelemetry";
import { CART_SESSION_COOKIES, LEGACY_CART_SESSION_COOKIE, deleteCartSession, migratedCartToken, migrateCartSessions, parseCartKind, readCartSession, sanitizeTypedCartItems, saveCartSession } from "./cartSession";
import { insertRequest, type StoredRequestInput } from "./insertRequest";
import { startRequestEmailWorker } from "./requestEmailWorker";
import { startRequestTelegramWorker } from "./requestTelegramWorker";
import { AdminClientError, adminCodeFromDatabaseError, adminErrorStatus } from "./admin/client/errors";
import { LoginThrottle, type LoginAttemptTicket } from "./admin/server/loginThrottle";
import { createPostgresAdminClient, retryPendingMediaCleanup } from "./admin/server/postgresAdmin";
import { readJsonRequestBody, readRequestBody, RequestBodyTooLarge } from "./readRequestBody";
import { MediaCleanupRequired, MediaRejected, MAX_MEDIA_BYTES } from "./storage/putMedia";
import { hashSourceIp, normalizeRequest } from "./requests/normalizeRequest";
import { isHoneypotFilled, parseRequestBody, validateRequest } from "./requests/validateRequest";
import {
  PAGE_KEY_BY_SOURCE_FORM,
  answersFromFields,
  isConfiguredSourceForm,
  resolveRequestFormContract,
  loadPageForm,
  requestFromAnswers,
  stringValues,
} from "./content/pageForm";
import {
  AttachmentRejected,
  MAX_ATTACHMENT_BODY_BYTES,
  parseSingleFilePart,
  storeRequestAttachment,
} from "./requestAttachment";
import { getObjectStore } from "./storage/objectStore";
import { abortVideoUpload, beginVideoUpload, completeVideoUpload, VideoUploadError } from "./storage/videoUpload";
import { startVideoMediaWorker } from "./videoMediaWorker";
import { checkRateLimit, trustedClientAddress } from "./security/rateLimit";
import { getStaticSiteDeployStatus, isSiteAffectingPublicationMethod, triggerStaticSiteDeploy } from "./deploy/timewebApps";
import { publishedContentFailureDetails, readPublishedContentRevision, readPublishedContentSnapshot } from "./contentRevision";
import { serializeClientQueries } from "./databaseTransaction";
import {
  readArticleBySlug,
  readArticles,
  readTireIqCategories,
  readTireIqCategoryArticles,
  readTireIqArticleInCategory,
  readHomePatch,
  readShopHomePatch,
  readShopProductBySlug,
  readShopProducts,
  readShopCategories,
  readStubPatch,
  readTireModel,
  readTireModelsByType,
  readTireTypes,
  readTireVariants,
  readWheelModel,
  readWheelModelsByType,
  readWheelTypes,
  readWheelVariants,
  readWheelVariantsByType,
  type ReadDatabase,
} from "./publishedRead";

/** Only used to turn a request path into a URL; the request never leaves this process. */
const URL_BASE = "http://localhost";
const PORT = Number.parseInt(process.env.PORT ?? "4000", 10);
const CART_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const loginThrottle = new LoginThrottle();

function safeRequestErrorDetails(error: unknown): Record<string, string> {
  if (!error || typeof error !== "object") return { errorName: "UnknownError" };
  const source = error as Record<string, unknown>;
  const details: Record<string, string> = {};
  const safeFields = [
    ["name", "errorName"],
    ["code", "errorCode"],
    ["constraint", "dbConstraint"],
    ["table", "dbTable"],
    ["column", "dbColumn"],
  ] as const;
  for (const [field, output] of safeFields) {
    const value = source[field];
    if (typeof value === "string" && /^[A-Za-z0-9_.:-]{1,100}$/.test(value)) {
      details[output] = value;
    }
  }
  return details;
}

function startMediaCleanupWorker(): void {
  let running = false;
  const retry = async () => {
    if (running) return;
    running = true;
    try {
      await retryPendingMediaCleanup();
    } catch (error) {
      console.error("media.cleanup_worker_failed", { error: error instanceof Error ? error.message : "unknown" });
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void retry(), 60_000);
  timer.unref();
  void retry();
}

type JsonBody = unknown;

function sendJson(
  res: http.ServerResponse,
  status: number,
  body: JsonBody,
  extraHeaders: Record<string, string> = {},
) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    ...extraHeaders,
  });
  res.end(payload);
}

function sendPublishedJson(res: http.ServerResponse, status: number, body: JsonBody) {
  const revision = createContentRevision(JSON.stringify(body));
  sendJson(res, status, body, {
    "cache-control": "no-store",
    "x-content-revision": revision,
  });
}

async function readJson(req: http.IncomingMessage): Promise<unknown> {
  return readJsonRequestBody(req);
}

type CartDatabase = ReadDatabase & {
  transaction<T>(run: (query: ReadDatabase["query"]) => Promise<T>): Promise<T>;
  withReadSnapshot<T>(run: (snapshot: ReadDatabase) => Promise<T>): Promise<T>;
};

function createPgDatabase(connectionString: string): CartDatabase {
  const pool = new pg.Pool({ connectionString });

  return {
    async query(sql, params) {
      const result = await pool.query(sql, params);
      return result.rows as Record<string, unknown>[];
    },
    async transaction(run) {
      const client = await pool.connect();
      const serializedClient = serializeClientQueries(client);
      try {
        await serializedClient.query("BEGIN");
        const result = await run(async (sql, params) => {
          const queryResult = await serializedClient.query(sql, params);
          return queryResult.rows as Record<string, unknown>[];
        });
        await serializedClient.query("COMMIT");
        return result;
      } catch (error) {
        await serializedClient.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    async withReadSnapshot(run) {
      const client = await pool.connect();
      const serializedClient = serializeClientQueries(client);
      try {
        await serializedClient.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        const snapshot = {
          query: async (sql: string, params: unknown[] = []) => {
            const result = await serializedClient.query(sql, params);
            return result.rows as Record<string, unknown>[];
          },
        } satisfies ReadDatabase;
        const result = await run(snapshot);
        await serializedClient.query("COMMIT");
        return result;
      } catch (error) {
        await serializedClient.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

function requireDatabase(): CartDatabase {
  const connectionString = process.env.DATABASE_URI;
  if (!connectionString) {
    throw new Error("DATABASE_URI is required for data routes");
  }
  return createPgDatabase(connectionString);
}

let db: CartDatabase | null = null;

function getDatabase(): CartDatabase {
  if (!db) {
    db = requireDatabase();
  }
  return db;
}

function isAuthPath(path: string): boolean {
  return path === "/v1/admin/auth/login" || path === "/v1/admin/auth/logout" || path === "/v1/admin/auth/session";
}

function authQuery() {
  const database = getDatabase();
  return (sql: string, params: unknown[] = []) => database.query(sql, params);
}

function isSecureRequest(req: http.IncomingMessage): boolean {
  const protocol = req.headers["x-forwarded-proto"];
  return process.env.NODE_ENV === "production" || String(protocol ?? "").split(",")[0]?.trim() === "https";
}

function readCartCookie(header: string | undefined, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      const token = decodeURIComponent(part.slice(separator + 1).trim());
      return token || null;
    } catch {
      return null;
    }
  }
  return null;
}

function cartCookie(name: string, token: string | null, secure: boolean): string {
  const attributes = [
    `${name}=${token ?? ""}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${token ? CART_SESSION_TTL_SECONDS : 0}`,
  ];
  if (secure) attributes.push("Secure");
  return attributes.join("; ");
}
function sessionOf(account: AuthenticatedAccount) {
  return { login: account.login, role: account.role, capabilities: account.capabilities };
}

async function currentAccount(req: http.IncomingMessage): Promise<AuthenticatedAccount | null> {
  const token = readSessionCookie(req.headers.cookie);
  if (token == null) return null;
  return readSession(authQuery(), token);
}

async function handleRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  requestId: string,
): Promise<void> {
  const method = req.method ?? "GET";
  const url = new URL(req.url ?? "/", URL_BASE);
  const path = url.pathname;

  const originHeaders = localOriginHeaders(path, req.headers.origin);
  for (const [name, value] of Object.entries(originHeaders)) res.setHeader(name, value);

  if (!isRequestOriginAllowed(path, method, req.headers.origin)) {
    sendJson(res, 403, { ok: false, code: "origin_not_allowed" });
    return;
  }

  if (path === "/health" && method === "GET") {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (path === "/ready" && method === "GET") {
    try {
      await checkBackendReadiness((sql) => getDatabase().query(sql));
      sendJson(res, 200, { ok: true });
    } catch {
      sendJson(res, 503, { ok: false });
    }
    return;
  }

  if (method === "OPTIONS") {
    res.writeHead(204, originHeaders);
    res.end();
    return;
  }

  if (method === "POST" && path === "/v1/admin/auth/login") {
    let attemptTicket: LoginAttemptTicket | null = null;
    try {
      const body = (await readJson(req)) as { login?: unknown; password?: unknown };
      const login = typeof body.login === "string" ? body.login : "";
      const password = typeof body.password === "string" ? body.password : "";
      const reservation = loginThrottle.begin(login);
      if (!reservation.allowed) {
        sendJson(res, 429, { ok: false, code: "login_throttled" }, {
          ...originHeaders,
          "retry-after": String(reservation.retryAfterSeconds),
        });
        return;
      }
      attemptTicket = reservation.ticket;
      const account = await authenticate(authQuery(), login, password);
      if (account == null) {
        loginThrottle.finish(attemptTicket, "failed");
        attemptTicket = null;
        sendJson(res, 401, { ok: false, code: "invalid_credentials" }, originHeaders);
        return;
      }
      const token = await startSession(authQuery(), account.id);
      loginThrottle.finish(attemptTicket, "succeeded");
      attemptTicket = null;
      sendJson(res, 200, { ok: true, result: sessionOf(account) }, {
        ...originHeaders,
        "set-cookie": sessionCookie(token, isSecureRequest(req)),
      });
    } catch (error) {
      if (attemptTicket) loginThrottle.finish(attemptTicket, "aborted");
      if (error instanceof RequestBodyTooLarge) {
        sendJson(res, 413, { ok: false, code: "request_too_large" }, originHeaders);
        return;
      }
      sendJson(res, 500, { ok: false, code: "storage_unavailable" }, originHeaders);
    }
    return;
  }

  if (method === "POST" && path === "/v1/admin/auth/logout") {
    try {
      const token = readSessionCookie(req.headers.cookie);
      if (token != null) await endSession(authQuery(), token);
      sendJson(res, 200, { ok: true, result: null }, {
        ...originHeaders,
        "set-cookie": clearedSessionCookie(isSecureRequest(req)),
      });
    } catch {
      sendJson(res, 500, { ok: false, code: "storage_unavailable" }, originHeaders);
    }
    return;
  }

  if (method === "GET" && path === "/v1/admin/auth/session") {
    try {
      const account = await currentAccount(req);
      if (account == null) {
        sendJson(res, 401, { ok: false, code: "unauthorized" }, originHeaders);
        return;
      }
      sendJson(res, 200, { ok: true, result: sessionOf(account) }, originHeaders);
    } catch {
      sendJson(res, 500, { ok: false, code: "storage_unavailable" }, originHeaders);
    }
    return;
  }

  const videoStatusMatch = /^\/v1\/admin\/assets\/video-upload\/([0-9]+)$/.exec(path);
  if ((method === "POST" && ["/v1/admin/assets/video-upload", "/v1/admin/assets/video-upload/complete", "/v1/admin/assets/video-upload/abort"].includes(path)) || (method === "GET" && videoStatusMatch)) {
    try {
      const account = await currentAccount(req);
      if (account == null) {
        sendJson(res, 401, { ok: false, code: "unauthorized" }, originHeaders);
        return;
      }
      if (account.role !== "admin" && !account.capabilities.includes("edit_site_pages")) {
        sendJson(res, 403, { ok: false, code: "forbidden" }, originHeaders);
        return;
      }
      const database = getDatabase();
      if (videoStatusMatch) {
        const rows = await database.query("SELECT id, video_status AS status, video_metadata AS metadata FROM media WHERE id = $1", [videoStatusMatch[1]]);
        if (!rows[0]) {
          sendJson(res, 404, { ok: false, code: "publish_blocked" }, originHeaders);
          return;
        }
        sendJson(res, 200, { ok: true, result: { assetId: String(rows[0].id), status: rows[0].status ?? "failed", metadata: rows[0].metadata ?? {} } }, originHeaders);
        return;
      }
      const body = await readJson(req) as { name?: unknown; mimeType?: unknown; byteSize?: unknown; sessionId?: unknown; parts?: unknown };
      const result = path.endsWith("/complete")
        ? await completeVideoUpload(database, getObjectStore(), { sessionId: body.sessionId, ownerUserId: account.id, parts: body.parts })
        : path.endsWith("/abort")
          ? await abortVideoUpload(database.query, getObjectStore(), { sessionId: body.sessionId, ownerUserId: account.id }).then(() => null)
          : await beginVideoUpload(database.query, getObjectStore(), { ownerUserId: account.id, name: body.name, mimeType: body.mimeType, byteSize: body.byteSize });
      sendJson(res, 200, { ok: true, result }, originHeaders);
    } catch (error) {
      const code = error instanceof VideoUploadError ? error.code : "internal_error";
      if (!(error instanceof VideoUploadError)) console.error("admin.video_upload_action_failed", { errorClass: error instanceof Error ? error.name : "unknown" });
      const status = error instanceof VideoUploadError
        ? code === "upload_expired" ? 410 : code === "storage_unavailable" ? 503 : 400
        : 500;
      sendJson(res, status, { ok: false, code }, originHeaders);
    }
    return;
  }

  const replacementMatch = /^\/v1\/admin\/assets\/(\d+)$/.exec(path);
  const cancelReplacementMatch = /^\/v1\/admin\/assets\/(\d+)\/replacement$/.exec(path);
  if (
    (method === "POST" && path === "/v1/admin/assets") ||
    (method === "PUT" && replacementMatch) ||
    (method === "DELETE" && cancelReplacementMatch)
  ) {
    try {
      const account = await currentAccount(req);
      if (account == null) {
        sendJson(res, 401, { ok: false, code: "unauthorized" }, originHeaders);
        return;
      }
      const client = createPostgresAdminClient(account);
      if (cancelReplacementMatch) {
        await client.cancelAssetReplacement(cancelReplacementMatch[1]);
        sendJson(res, 200, { ok: true, result: null }, originHeaders);
        return;
      }
      const name = url.searchParams.get("name") ?? "upload";
      const mimeType = url.searchParams.get("type") || String(req.headers["content-type"] ?? "");
      const body = await readRequestBody(req, MAX_MEDIA_BYTES);
      const result = replacementMatch
        ? await client.replaceAsset(replacementMatch[1], { name, mimeType, body })
        : await client.createAsset({ name, mimeType, body });
      sendJson(res, 200, { ok: true, result }, originHeaders);
    } catch (error) {
      const knownError = error instanceof AdminClientError
        || error instanceof MediaRejected
        || error instanceof MediaCleanupRequired;
      const databaseCode = adminCodeFromDatabaseError(error);
      const code = error instanceof AdminClientError || error instanceof MediaRejected
        ? error.code
        : error instanceof MediaCleanupRequired
          ? "media_cleanup_pending"
          : databaseCode ?? "internal_error";
      if (!knownError) {
        console.error(JSON.stringify({
          event: "admin.media_action_failed",
          errorClass: error instanceof Error ? error.name : "unknown",
          ...(databaseCode ? { databaseCode: (error as { code: string }).code } : {}),
        }));
      }
      sendJson(res, knownError || databaseCode ? adminErrorStatus(code) : 500, { ok: false, code }, originHeaders);
    }
    return;
  }

  if (method === "POST" && path === "/v1/admin") {
    try {
      const account = await currentAccount(req);
      if (account == null) {
        sendJson(res, 401, { ok: false, code: "unauthorized" }, originHeaders);
        return;
      }
      const body = (await readJson(req)) as { method?: string; args?: unknown[] };
      const outcome = await dispatchAdminCall(body, account, requestId);
      if (outcome.body.ok && isSiteAffectingPublicationMethod(body.method)) {
        let expectedRevision: string | null = null;
        try {
          expectedRevision = (await readPublishedContentRevision(getDatabase())).revision;
        } catch {
          console.error(JSON.stringify({ event: "site_deploy.content_revision_unavailable" }));
        }
        const deploy = await triggerStaticSiteDeploy();
        res.setHeader("x-bizon-site-deploy", deploy.status);
        if (deploy.deploymentId) {
          res.setHeader("x-bizon-site-deploy-id", deploy.deploymentId);
          if (expectedRevision) res.setHeader("x-bizon-content-revision", expectedRevision);
        }
      }
      sendJson(res, outcome.status, outcome.body, originHeaders);
    } catch (error) {
      if (error instanceof RequestBodyTooLarge) {
        sendJson(res, 413, { ok: false, code: "request_too_large" }, originHeaders);
        return;
      }
      if (error instanceof AdminClientError) {
        sendJson(res, adminErrorStatus(error.code), { ok: false, code: error.code }, originHeaders);
        return;
      }
      if (error instanceof SyntaxError) {
        sendJson(res, 400, { ok: false, code: "publish_blocked" }, originHeaders);
        return;
      }
      const databaseCode = adminCodeFromDatabaseError(error);
      const code = databaseCode ?? "internal_error";
      console.error(JSON.stringify({
        event: "admin.request_failed",
        errorClass: error instanceof Error ? error.name : "unknown",
        ...(databaseCode ? { databaseCode: (error as { code: string }).code } : {}),
      }));
      sendJson(res, adminErrorStatus(code), { ok: false, code }, originHeaders);
    }
    return;
  }

  if (method === "GET" && path === "/v1/admin/site-deploy/status") {
    try {
      const account = await currentAccount(req);
      if (account == null) {
        sendJson(res, 401, { ok: false, code: "unauthorized" }, originHeaders);
        return;
      }
      const deploymentId = url.searchParams.get("deploymentId") ?? "";
      const expectedRevision = url.searchParams.get("expectedRevision") ?? "";
      const result = await getStaticSiteDeployStatus(deploymentId, expectedRevision);
      sendJson(res, 200, { ok: true, result }, originHeaders);
    } catch {
      sendJson(res, 200, { ok: true, result: { status: "unavailable" } }, originHeaders);
    }
    return;
  }

  if (method === "POST" && path === "/v1/admin/site-deploy/retry") {
    try {
      const account = await currentAccount(req);
      if (account == null) {
        sendJson(res, 401, { ok: false, code: "unauthorized" });
        return;
      }
      if (account.role !== "admin") {
        sendJson(res, 403, { ok: false, code: "forbidden" });
        return;
      }
      let expectedRevision: string | null = null;
      try {
        const revisionResult = await readPublishedContentRevision(getDatabase());
        expectedRevision = revisionResult.revision;
      } catch {
        console.error(JSON.stringify({ event: "site_deploy.content_revision_unavailable" }));
      }
      const deploy = await triggerStaticSiteDeploy();
      res.setHeader("x-bizon-site-deploy", deploy.status);
      if (deploy.deploymentId) {
        res.setHeader("x-bizon-site-deploy-id", deploy.deploymentId);
        if (expectedRevision) res.setHeader("x-bizon-content-revision", expectedRevision);
      }
      if (deploy.status === "started") {
        sendJson(res, 200, { ok: true, result: deploy });
      } else {
        sendJson(res, deploy.status === "failed" ? 502 : 503, {
          ok: false,
          code: deploy.status === "failed" ? "site_deploy_failed" : "site_deploy_not_configured",
        });
      }
    } catch {
      sendJson(res, 500, { ok: false, code: "site_deploy_failed" });
    }
    return;
  }

  if (path === "/v1/cart") {
    const kind = parseCartKind(url.searchParams.get("kind"));
    if (!kind) {
      sendJson(res, 400, { ok: false, code: "invalid_cart_kind" });
      return;
    }
    const cookieName = CART_SESSION_COOKIES[kind];
    let cartToken = readCartCookie(req.headers.cookie, cookieName);
    if (method === "GET" && !cartToken) {
      sendJson(res, 200, { ok: true, hasSession: false, items: [] });
      return;
    }
    try {
      const database = getDatabase();
      if (method === "GET") {
        const items = await readCartSession(database, cartToken!);
        sendJson(res, 200, { ok: true, hasSession: items != null, items: sanitizeTypedCartItems(kind, items) });
        return;
      }
      if (method === "PUT") {
        const body = await readJson(req);
        if (!body || typeof body !== "object" || !Array.isArray((body as { items?: unknown }).items)) {
          sendJson(res, 400, { ok: false, code: "invalid_cart_items" });
          return;
        }
        if (!cartToken) cartToken = randomBytes(32).toString("base64url");
        const items = sanitizeTypedCartItems(kind, (body as { items: unknown }).items);
        await saveCartSession(database, cartToken, items);
        sendJson(res, 200, { ok: true }, { "set-cookie": cartCookie(cookieName, cartToken, isSecureRequest(req)) });
        return;
      }
      if (method === "DELETE") {
        if (cartToken) await deleteCartSession(database, cartToken);
        sendJson(res, 200, { ok: true }, { "set-cookie": cartCookie(cookieName, null, isSecureRequest(req)) });
        return;
      }
    } catch (error) {
      sendJson(res, error instanceof RequestBodyTooLarge ? 413 : 500, {
        ok: false,
        ...(error instanceof RequestBodyTooLarge ? { code: "request_too_large" } : {}),
      });
      return;
    }
  }

  if (method === "POST" && path === "/v1/cart/migrate") {
    try {
      const rawBody = await readJson(req);
      if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
        sendJson(res, 400, { ok: false, code: "invalid_cart_migration" });
        return;
      }
      const body = rawBody as { legacyCookieItems?: unknown; legacyStorageItems?: unknown; typedBizonItems?: unknown; typedShopItems?: unknown };
      if ((body.legacyCookieItems !== undefined && !Array.isArray(body.legacyCookieItems)) ||
          (body.legacyStorageItems !== undefined && !Array.isArray(body.legacyStorageItems)) ||
          (body.typedBizonItems !== undefined && !Array.isArray(body.typedBizonItems)) ||
          (body.typedShopItems !== undefined && !Array.isArray(body.typedShopItems))) {
        sendJson(res, 400, { ok: false, code: "invalid_cart_migration" });
        return;
      }
      const legacyToken = readCartCookie(req.headers.cookie, LEGACY_CART_SESSION_COOKIE);
      const bizonToken = readCartCookie(req.headers.cookie, CART_SESSION_COOKIES.bizon) ??
        (legacyToken ? migratedCartToken(legacyToken, "bizon") : randomBytes(32).toString("base64url"));
      const shopToken = readCartCookie(req.headers.cookie, CART_SESSION_COOKIES.shop) ??
        (legacyToken ? migratedCartToken(legacyToken, "shop") : randomBytes(32).toString("base64url"));
      const result = await migrateCartSessions(getDatabase(), {
        legacyToken, bizonToken, shopToken,
        legacyCookieItems: body.legacyCookieItems,
        legacyStorageItems: body.legacyStorageItems,
        typedBizonItems: body.typedBizonItems,
        typedShopItems: body.typedShopItems,
      });
      res.setHeader("set-cookie", [
        cartCookie(CART_SESSION_COOKIES.bizon, bizonToken, isSecureRequest(req)),
        cartCookie(CART_SESSION_COOKIES.shop, shopToken, isSecureRequest(req)),
        cartCookie(LEGACY_CART_SESSION_COOKIE, null, isSecureRequest(req)),
      ]);
      sendJson(res, 200, { ok: true, ...result });
    } catch (error) {
      sendJson(res, error instanceof RequestBodyTooLarge ? 413 : 500, {
        ok: false,
        code: error instanceof RequestBodyTooLarge ? "request_too_large" : "cart_migration_failed",
      });
    }
    return;
  }
  if (method === "POST" && path === "/v1/request-attachments") {
    try {
      const rateLimit = checkRateLimit(`request-attachments:${trustedClientAddress(req.socket.remoteAddress, req.headers["x-forwarded-for"]?.toString())}`);
      if (!rateLimit.allowed) {
        sendJson(res, 429, { ok: false, error: "rate_limit_exceeded", message: "Too many requests. Please try again later." }, {
          "retry-after": String(rateLimit.retryAfterSeconds),
        });
        return;
      }
      const body = await readRequestBody(req, MAX_ATTACHMENT_BODY_BYTES);
      const file = parseSingleFilePart(body, String(req.headers["content-type"] ?? ""));
      sendJson(res, 201, { ok: true, ...(await storeRequestAttachment(getObjectStore(), file)) });
    } catch (error) {
      if (error instanceof AttachmentRejected) {
        const status = error.code === "too_large" ? 413 : error.code === "storage_unavailable" ? 503 : 400;
        sendJson(res, status, { ok: false, error: error.code, message: "Could not accept the file" });
      } else if (error instanceof MediaRejected) {
        sendJson(res, 413, { ok: false, error: "too_large", message: "Could not accept the file" });
      } else {
        sendJson(res, 500, { ok: false, error: "attachment_failed", message: "Could not accept the file" });
      }
    }
    return;
  }
  if (method === "POST" && path === "/v1/requests") {
    let createStage = "rate_limit";
    try {
      const rateLimit = checkRateLimit(`requests:${trustedClientAddress(req.socket.remoteAddress, req.headers["x-forwarded-for"]?.toString())}`);
      if (!rateLimit.allowed) {
        sendJson(res, 429, { ok: false, error: "rate_limit_exceeded", message: "Too many requests. Please try again later." }, {
          "retry-after": String(rateLimit.retryAfterSeconds),
        });
        return;
      }
      let rawBody: unknown;
      createStage = "read_body";
      try {
        rawBody = await readJson(req);
      } catch (error) {
        if (error instanceof RequestBodyTooLarge) throw error;
        sendJson(res, 400, {
          ok: false,
          error: "invalid_request_body",
          message: "Invalid request body",
        });
        return;
      }
      createStage = "parse_body";
      const parsed = parseRequestBody(rawBody);
      if (!parsed.ok) {
        sendJson(res, 400, { ok: false, error: parsed.error, message: parsed.message });
        return;
      }
      const configuredSource = parsed.body.sourceForm;
      const formContract = resolveRequestFormContract(parsed.body.formContract, configuredSource);
      if (formContract === "invalid") {
        sendJson(res, 400, { ok: false, error: "invalid_form_contract", message: "Invalid form contract" });
        return;
      }
      if (formContract === "configured" && isConfiguredSourceForm(configuredSource)) {
        // Configured forms have no fixed `name` field, so they must not pass through validateRequest.
        if (isHoneypotFilled(parsed.body)) {
          sendJson(res, 400, { ok: false, error: "honeypot_triggered", message: "Request rejected" });
          return;
        }
        createStage = "load_configured_form";
        const configuredDatabase = getDatabase();
        const form = await loadPageForm(configuredDatabase, PAGE_KEY_BY_SOURCE_FORM[configuredSource]);
        if (!form) {
          sendJson(res, 400, { ok: false, error: "form_not_configured", message: "This form is not available" });
          return;
        }
        const values = stringValues(parsed.body as Record<string, unknown>);
        createStage = "validate_configured_form";
        const { answers, missing } = answersFromFields(form.fields, values);
        if (parsed.body.privacyConsent !== true && parsed.body.privacyConsent !== "true") {
          sendJson(res, 400, { ok: false, error: "missing_required_fields", message: "Please accept the personal data processing consent" });
          return;
        }
        if (missing.length > 0) {
          sendJson(res, 400, { ok: false, error: "missing_required_fields", message: "Please fill the required fields", missing });
          return;
        }
        const configuredAddress = trustedClientAddress(req.socket.remoteAddress, req.headers["x-forwarded-for"]?.toString());
        const stored = requestFromAnswers(answers, {
          sourceForm: configuredSource,
          sourcePage: values.sourcePage?.trim().slice(0, 300) || undefined,
          sourceIpHash: hashSourceIp(configuredAddress),
          userAgent: req.headers["user-agent"]?.slice(0, 300),
          attachmentUrl: values.attachmentUrl,
          formAnswers: {
            ...answers,
            "Согласие на обработку персональных данных": "Дано",
            "Документы согласия": "Согласие на обработку персональных данных; Политика конфиденциальности",
          },
        });
        createStage = "persist_configured_request";
        const configuredRequestId = await configuredDatabase.transaction((query) => insertRequest({ query }, stored));
        sendJson(res, 201, { ok: true, requestId: configuredRequestId, message: form.successMessage });
        return;
      }
      createStage = "validate_request";
      const validated = validateRequest(parsed.body);
      if (!validated.ok) {
        sendJson(res, 400, { ok: false, error: validated.error, message: validated.message });
        return;
      }
      const forwardedFor = req.headers["x-forwarded-for"]?.toString();
      const trustedAddress = trustedClientAddress(req.socket.remoteAddress, forwardedFor);
      const body = normalizeRequest(validated.body, {
        sourceIp: trustedAddress,
        userAgent: req.headers["user-agent"],
      }) as StoredRequestInput;
      createStage = "persist_request";
      const database = getDatabase() as ReadDatabase & {
        transaction<T>(run: (query: ReadDatabase["query"]) => Promise<T>): Promise<T>;
      };
      const requestId = await database.transaction((query) =>
        insertRequest({ query }, body),
      );
      sendJson(res, 201, { ok: true, requestId, message: "Заявка принята" });
    } catch (error) {
      if (!(error instanceof RequestBodyTooLarge)) {
        console.error(JSON.stringify({
          event: "request.create_failed",
          requestId,
          stage: createStage,
          ...safeRequestErrorDetails(error),
        }));
      }
      sendJson(res, error instanceof RequestBodyTooLarge ? 413 : 502, {
        ok: false,
        ...(error instanceof RequestBodyTooLarge
          ? { error: "request_too_large", message: "Request is too large" }
          : { error: "request_create_failed", message: "Could not save the request" }),
      });
    }
    return;
  }

  if (method !== "GET") {
    sendJson(res, 404, { ok: false });
    return;
  }

  try {
    const database = getDatabase();

    if (path === "/v1/content/revision") {
      const address = trustedClientAddress(req.socket.remoteAddress, req.headers["x-forwarded-for"]?.toString());
      const limit = checkRateLimit(`content-revision:${address}`);
      if (!limit.allowed) {
        sendJson(res, 429, { ok: false }, {
          "cache-control": "no-store",
          "retry-after": String(limit.retryAfterSeconds),
        });
        return;
      }
      try {
        const revision = await readPublishedContentRevision(database);
        sendJson(res, 200, revision, { "cache-control": "no-store" });
      } catch (error) {
        console.error(JSON.stringify({
          event: "published_content.revision_failed",
          ...publishedContentFailureDetails(error),
        }));
        sendJson(res, 503, { ok: false, code: "published_content_unavailable" }, { "cache-control": "no-store" });
      }
      return;
    }

    if (path === "/v1/content/snapshot") {
      const address = trustedClientAddress(req.socket.remoteAddress, req.headers["x-forwarded-for"]?.toString());
      const limit = checkRateLimit(`content-snapshot:${address}`);
      if (!limit.allowed) {
        sendJson(res, 429, { ok: false }, {
          "cache-control": "no-store",
          "retry-after": String(limit.retryAfterSeconds),
        });
        return;
      }
      try {
        const snapshot = await readPublishedContentSnapshot(database);
        sendJson(res, 200, snapshot, { "cache-control": "no-store" });
      } catch (error) {
        console.error(JSON.stringify({
          event: "published_content.snapshot_failed",
          ...publishedContentFailureDetails(error),
        }));
        sendJson(res, 503, { ok: false, code: "published_content_unavailable" }, { "cache-control": "no-store" });
      }
      return;
    }

    if (path === "/v1/tires/types") {
      sendPublishedJson(res, 200, await readTireTypes(database));
      return;
    }

    {
      const match = path.match(/^\/v1\/tires\/types\/([^/]+)$/);
      if (match) {
        const slug = decodeURIComponent(match[1]);
        const types = await readTireTypes(database);
        const tireType = types.find((entry) => entry.slug === slug);
        if (!tireType) {
          sendJson(res, 404, { ok: false });
          return;
        }
        sendPublishedJson(res, 200, tireType);
        return;
      }
    }

    {
      const match = path.match(/^\/v1\/tires\/types\/([^/]+)\/models$/);
      if (match) {
        const typeSlug = decodeURIComponent(match[1]);
        const types = await readTireTypes(database);
        const tireType = types.find((entry) => entry.slug === typeSlug);
        if (!tireType) {
          sendJson(res, 404, { ok: false });
          return;
        }
        sendPublishedJson(res, 200, await readTireModelsByType(database, typeSlug));
        return;
      }
    }

    {
      const match = path.match(/^\/v1\/tires\/models\/([^/]+)\/([^/]+)$/);
      if (match) {
        const typeSlug = decodeURIComponent(match[1]);
        const modelSlug = decodeURIComponent(match[2]);
        // Prefer slug path over numeric id/variants when the second segment is not "variants"
        if (modelSlug !== "variants") {
          const model = await readTireModel(database, typeSlug, modelSlug);
          if (!model) {
            sendJson(res, 404, { ok: false });
            return;
          }
          sendPublishedJson(res, 200, model);
          return;
        }
      }
    }

    {
      const match = path.match(/^\/v1\/tires\/models\/([^/]+)\/variants$/);
      if (match) {
        const modelId = decodeURIComponent(match[1]);
        sendPublishedJson(res, 200, await readTireVariants(database, modelId));
        return;
      }
    }

    if (path === "/v1/pages/home") {
      const home = await readHomePatch(database);
      if (!home) {
        sendJson(res, 404, { ok: false, code: "not_found" });
        return;
      }
      sendPublishedJson(res, 200, home);
      return;
    }

    if (path === "/v1/pages/shop-home") {
      const shopHome = await readShopHomePatch(database);
      if (!shopHome) {
        sendJson(res, 404, { ok: false, code: "not_found" });
        return;
      }
      sendPublishedJson(res, 200, shopHome);
      return;
    }

    {
      const match = path.match(/^\/v1\/pages\/([^/]+)$/);
      if (match && match[1] !== "home" && match[1] !== "shop-home") {
        const page = await readStubPatch(database, decodeURIComponent(match[1]));
        if (!page) {
          sendJson(res, 404, { ok: false, code: "not_found" });
          return;
        }
        sendPublishedJson(res, 200, page);
        return;
      }
    }

    if (path === "/v1/articles") {
      sendPublishedJson(res, 200, await readArticles(database));
      return;
    }

    if (path === "/v1/tire-iq/categories") {
      sendPublishedJson(res, 200, await readTireIqCategories(database));
      return;
    }

    {
      const nestedArticle = path.match(/^\/v1\/tire-iq\/categories\/([^/]+)\/articles\/([^/]+)$/);
      if (nestedArticle) {
        const article = await readTireIqArticleInCategory(database, decodeURIComponent(nestedArticle[1]), decodeURIComponent(nestedArticle[2]));
        if (!article) { sendJson(res, 404, { ok: false }); return; }
        sendPublishedJson(res, 200, article);
        return;
      }
      const category = path.match(/^\/v1\/tire-iq\/categories\/([^/]+)$/);
      if (category) {
        sendPublishedJson(res, 200, await readTireIqCategoryArticles(database, decodeURIComponent(category[1])));
        return;
      }
    }

    {
      const match = path.match(/^\/v1\/articles\/([^/]+)$/);
      if (match) {
        const slug = decodeURIComponent(match[1]);
        const article = await readArticleBySlug(database, slug);
        if (!article) {
          sendJson(res, 404, { ok: false });
          return;
        }
        sendPublishedJson(res, 200, article);
        return;
      }
    }

    if (path === "/v1/wheels/types") {
      sendPublishedJson(res, 200, await readWheelTypes(database));
      return;
    }

    {
      const modelsMatch = path.match(/^\/v1\/wheels\/types\/([^/]+)\/models$/);
      if (modelsMatch) {
        sendPublishedJson(res, 200, await readWheelModelsByType(database, decodeURIComponent(modelsMatch[1])));
        return;
      }
      const variantsMatch = path.match(/^\/v1\/wheels\/types\/([^/]+)\/variants$/);
      if (variantsMatch) {
        sendPublishedJson(
          res,
          200,
          await readWheelVariantsByType(database, decodeURIComponent(variantsMatch[1])),
        );
        return;
      }
      const typeMatch = path.match(/^\/v1\/wheels\/types\/([^/]+)$/);
      if (typeMatch) {
        const slug = decodeURIComponent(typeMatch[1]);
        const types = await readWheelTypes(database);
        const wheelType = types.find((entry) => entry.slug === slug);
        if (!wheelType) {
          sendJson(res, 404, { ok: false });
          return;
        }
        sendPublishedJson(res, 200, wheelType);
        return;
      }
    }

    {
      const match = path.match(/^\/v1\/wheels\/models\/([^/]+)\/variants$/);
      if (match) {
        sendPublishedJson(res, 200, await readWheelVariants(database, decodeURIComponent(match[1])));
        return;
      }
    }

    {
      const match = path.match(/^\/v1\/wheels\/models\/([^/]+)\/([^/]+)$/);
      if (match) {
        const model = await readWheelModel(
          database,
          decodeURIComponent(match[1]),
          decodeURIComponent(match[2]),
        );
        if (!model) {
          sendJson(res, 404, { ok: false });
          return;
        }
        sendPublishedJson(res, 200, model);
        return;
      }
    }

    if (path === "/v1/shop/categories") {
      sendPublishedJson(res, 200, await readShopCategories(database));
      return;
    }

    {
      const match = path.match(/^\/v1\/shop\/categories\/([^/]+)$/);
      if (match) {
        const slug = decodeURIComponent(match[1]);
        const categories = await readShopCategories(database);
        const category = categories.find((entry) => entry.slug === slug);
        if (!category) {
          sendJson(res, 404, { ok: false });
          return;
        }
        sendPublishedJson(res, 200, category);
        return;
      }
    }

    if (path === "/v1/shop/products") {
      const category = url.searchParams.get("category")?.trim();
      sendPublishedJson(res, 200, await readShopProducts(database, category || undefined));
      return;
    }

    {
      const match = path.match(/^\/v1\/shop\/products\/([^/]+)$/);
      if (match) {
        const product = await readShopProductBySlug(database, decodeURIComponent(match[1]));
        if (!product) {
          sendJson(res, 404, { ok: false });
          return;
        }
        sendPublishedJson(res, 200, product);
        return;
      }
    }

    sendJson(res, 404, { ok: false });
  } catch {
    sendJson(res, 500, { ok: false });
  }
}

const LISTEN_HOSTS = process.env.NODE_ENV === "production" ? ["0.0.0.0"] : ["127.0.0.1", "::1"];

const servers = LISTEN_HOSTS.map(() =>
  http.createServer((req, res) => {
    const requestId = randomUUID();
    const startedAt = performance.now();
    res.setHeader("x-request-id", requestId);
    res.once("finish", () => {
      console.info(JSON.stringify(createRequestLogRecord({
        method: req.method,
        url: req.url ?? "/",
        statusCode: res.statusCode,
        durationMs: performance.now() - startedAt,
        requestId,
        contentRevision: res.getHeader("x-content-revision")?.toString() ?? null,
      })));
    });
    void handleRequest(req, res, requestId);
  }),
);

async function prepareAuth(): Promise<void> {
  await assertSchemaReady(authQuery());
  await bootstrapAccounts(authQuery(), process.env);
}

prepareAuth().then(
  () => {
    console.log("CMS accounts ready");
    startMediaCleanupWorker();
    startVideoMediaWorker(getDatabase(), getObjectStore());
    startRequestEmailWorker((sql, params) => getDatabase().query(sql, params));
    startRequestTelegramWorker((sql, params) => getDatabase().query(sql, params));
    servers.forEach((server, index) => {
      const host = LISTEN_HOSTS[index];
      server.on("error", (error: NodeJS.ErrnoException) => {
        console.error(`backend-app cannot listen on ${host}:${PORT}:`, error.message);
      });
      server.listen(PORT, host, () => {
        console.log(`backend-app listening on ${host}:${PORT}`);
      });
    });
  },
  (error: unknown) => {
    console.error("Backend schema is not ready; backend was not started:", (error as Error).message);
    process.exitCode = 1;
  });
