# BIZON backend API

The backend is the single application boundary for PostgreSQL. It serves the CMS admin API, public published-content read API, media operations, request intake and cart persistence. Development listens on `127.0.0.1:4000` and `::1:4000`; production listens on `0.0.0.0` at `PORT` or `4000`.

## Run locally

```powershell
npm install
Copy-Item .env.example .env
# Set DATABASE_URI and any required CMS/S3 settings in .env.
npm run db:migrate
npm run dev
```

Migrations are explicit. The server checks the migration ledger and does not apply schema DDL at startup. Run migrations only against the intended database.

The migrations in this repository are additive: they assume the existing BIZON core tables, including `users`, `media`, and `products`. Docker Compose starts an empty PostgreSQL database and does not create or import that baseline schema. A canonical baseline-schema provisioning or restore procedure is not included here, so a fresh empty database is not ready for `npm run db:migrate` by itself.

## Routes

- `GET /health` — process liveness; does not contact PostgreSQL.
- `GET /ready` — database connectivity and schema readiness.
- `POST /v1/admin/auth/login`, `GET /v1/admin/auth/session`, `POST /v1/admin/auth/logout` — CMS session lifecycle.
- `POST /v1/admin` — authenticated CMS operation dispatch using `{ method, args }`.
- `POST /v1/admin/assets`, `PUT /v1/admin/assets/:id`, `DELETE /v1/admin/assets/:id/replacement` — media upload/replacement operations.
- `POST /v1/admin/site-deploy/retry` — retry the public static-site deploy request.
- `GET /v1/content/revision` — read a stable digest of all published data used by static pages.
- `GET /v1/tires/*`, `GET /v1/wheels/*`, `GET /v1/shop/*`, `GET /v1/pages/*`, `GET /v1/articles*` — published read API.
- `POST /v1/requests` — validated lead submission. The Bizon site and BIZON Shop send separate requests (`sourceForm: tire_cart` and `sourceForm: shop_cart`) while using the same contact fields.
- `GET`, `PUT`, `DELETE /v1/cart?kind=bizon|shop` — isolated cart sessions. Bizon and Shop use separate `HttpOnly` cookies (`bizon-site-cart-session-v1` and `bizon-shop-cart-session-v1`); the database stores only token hashes.
- `POST /v1/cart/migrate` — splits a legacy mixed cart into the two typed sessions while preserving unmapped items for recovery.

## Request email notifications

Accepted requests and their email-outbox row are committed in the same PostgreSQL transaction. The backend worker sends mail asynchronously; SMTP failure never changes the already returned request-accepted response. Delivery state is exposed separately from the CRM request status in the CMS.

The additive migration `202611230001` must be applied before starting this version. The worker stays disabled until all backend-only variables are configured: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, and `REQUEST_NOTIFICATION_EMAIL_TO`. Confirm the exact Timeweb connection and sender values before enabling delivery. Restart the backend after changing runtime secrets.

`accepted_by_smtp` means the configured SMTP server accepted the message; it does not prove inbox placement. Tests inject a transport and do not send external email. Do not place SMTP secrets in CMS or public-site variables.

## Request Telegram notifications

Telegram has its own PostgreSQL outbox and backend worker, independent of email. Each accepted request and its Telegram outbox row are committed together. Telegram outages do not block request acceptance or change email delivery status.

Before starting this version, apply every pending backend migration through `202611230003` to the intended database. The Telegram worker remains disabled until backend-only secrets `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are both configured. The bot must have been started by the target user or added to the target group/channel with permission to post. Restart the backend after changing runtime secrets.

Notifications accumulated while Telegram configuration is absent or the service is unavailable remain in the outbox and are not discarded by age. Once configuration and connectivity return, the worker retries the full backlog. `accepted_by_telegram` means Telegram accepted every message part; it does not prove that a person read the message. Longer requests are sent as ordered plain-text parts. Delivery resumes from the last recorded part; a process crash after Telegram acceptance but before the database records progress can duplicate that last part (at-least-once delivery).

Tests use an injected fake HTTP transport and never send messages to Telegram. Do not put Telegram credentials in CMS, public-site variables, source control, logs, or test output. Do not run migration `202611230003` against a shared or production database as part of local implementation.

Browser origins for public routes are configured by `CORS_ALLOWED_ORIGINS`. CMS admin routes use the separate `CMS_ALLOWED_ORIGINS` list. Production must set both lists to the exact intended origins; the development defaults allow the public site on port `3000` and the CMS on port `3001` for their separate route groups.

For static-site freshness checks, set backend `PUBLIC_SITE_URL` to the HTTPS origin serving the public export. After Timeweb reports deployment success, the backend compares the exported `content-revision.json` against the digest captured after the CMS publication.

Unknown routes and slugs return 404. Database failures return generic errors without SQL text or connection details. The API emits request IDs and structured request logs.

## Checks

```powershell
npm run typecheck
npm test
```

# Video media processing

Video upload uses browser-to-S3 multipart requests. The backend creates upload sessions, checks ownership and object size, then queues durable FFmpeg work in PostgreSQL. It does not read the 500 MB source into an HTTP request buffer.

## Runtime requirements

- The backend uses bundled FFmpeg and ffprobe binaries for supported npm platforms. `VIDEO_FFMPEG_PATH` and `VIDEO_FFPROBE_PATH` override those paths; if an optional platform package is missing, the worker falls back to `ffmpeg` and `ffprobe` on `PATH`.
- Processing is sequential at one job per backend process because encoding is CPU intensive. A worker lease lets another process recover after a crash.
- Keep enough temporary disk for the source plus both MP4 outputs. The worker removes temporary files after each job.
- `VIDEO_FFMPEG_PRESET` can override the default `medium`; profile a disposable 30 second source before changing it.
- The backend migration `0050-video-media-upload` must be applied before enabling video upload.

## S3 CORS

Allow `PUT` from the exact CMS origin, allow the `content-type` request header, and expose the `ETag` response header. The browser uses that ETag to complete the multipart upload. Keep the bucket credentials only on the backend; signed part URLs are scoped to one object key and part number.

The current checkout has local FFmpeg binaries available. Timeweb runtime installation, CPU/RAM, temporary disk, S3 CORS, and a 500 MB processing run still need confirmation in the intended non-production Timeweb environment before publishing the CMS controls.
