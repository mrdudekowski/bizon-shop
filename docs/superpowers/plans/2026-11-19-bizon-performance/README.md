# BIZON site performance pipeline — planning brief

**Status:** plans prepared for owner review; implementation is not authorized yet.

## Problem and intent

The public site is a Next.js static export. Production checks previously found a large media snapshot, many PNG objects, no HTTP content encoding, and no explicit cache policy. The backend already converts new JPEG/PNG uploads into a single WebP display object, so the remaining PNG weight may be legacy media or a deployed-backend/version mismatch. The pipeline must establish that cause before migration.

The objective is to reduce image transfer, static release size, and build time while preserving CMS publication, current routes, image references, and rollback capability.

## Current repositories and boundaries

- `Bizon-main-app` — branch `main-app`, HEAD `5b9430e`; source and static-export pipeline.
- `backend-app` — branch `backend-app`, HEAD `c9d6fc3`; owns PostgreSQL and media upload/storage contracts.
- `frontend-cms` — branch `frontend-cms-push`, HEAD `cc3b5c5`; browser editor and upload client.
- Current owner workspaces contain unrelated untracked `skills-lock.json`, `tmp/`, and backend `.superpowers/`; preserve them.
- Do not use the persistent root Docker database for integration tests. Backend rules require the isolated CMS E2E database and local object store.

## Verified technical anchors

- `backend-app/src/storage/putMedia.ts` validates image bytes, converts JPEG/PNG to WebP, caps the display edge at 1600 px, and persists the converted body. It does not persist a second original object.
- `scripts/snapshotStaticMedia.js` downloads referenced media, retains its response MIME, hashes it, writes it under `out/snapshot-media/`, and rewrites exported URLs. It downloads files sequentially and limits individual files, not the total snapshot.
- `next.config.mjs` sets `output: "export"` and `images.unoptimized: true`.
- `CatalogImage` uses `next/image`, but with static export and `unoptimized` there is no runtime image optimizer to create responsive derivatives.
- `validateStaticExport.js` verifies routes, local media files, file sizes, and SHA-256. `buildWithContentRevision.js` verifies revision stability before marking the export.
- Production manifest contained 46 files / 53.71 MB, including 28 PNGs / 51.22 MB. Production HTTP lacked `Content-Encoding` and `Cache-Control`.
- Local `out/` previously contained a zero-revision CI fixture; it is not a production artifact or size baseline.

## Decisions still open

1. **Legacy PNG cause:** determine whether each object predates the current uploader, bypasses it, or reflects a deployed backend that differs from source. Do not bulk-convert until proven.
2. **Original retention:** current uploader stores the normalized WebP and not a separate source master. Decide whether future uploads must retain originals; this changes storage cost and backend contract.
3. **Image delivery:** compare pre-generated S3 variants with an image CDN. Initial recommendation: preserve the existing static snapshot contract and publish pre-generated variants into it; reconsider CDN only with verified provider/config/cost and rollback details.
4. **Timeweb settings:** current compression/cache configuration and build-context behavior are not confirmed in this plan. Verify before attributing savings or changing settings.
5. **Budgets:** establish from measurements and owner approval; do not introduce arbitrary thresholds.

## Proposed phase order

`00 baseline → 01 media inventory → 02 architecture decision → 03 media compatibility/backfill → 04 public rendering/export → 05 HTTP delivery → 06 build/CI budgets → 07 staged release and monitoring`.

Phase 05 can be prepared independently, but production changes remain gated. Phase 06 concurrency work depends on Phase 03/04 media-size reduction and measured memory so parallel downloads do not worsen peak memory.

## Global safety gates

- Read-only audit first; preserve all existing dirty paths.
- No production DB/S3/CMS writes, mass transformations, Timeweb configuration changes, deploys, commits, or pushes without separate explicit approval.
- Keep old object URLs and files available through rollout and cache expiry. Never overwrite a PNG key with WebP bytes.
- Test behavior at frontend, API/storage, static export, staging host, and production boundaries separately.
- A local test fixture or successful build is not production evidence.
- Before implementation, the orchestrator must complete `orchestrator-reconciliation.md` and receive owner approval of the reconciled plans.

## Plans

- [Phase 00 — Baseline and release identity](phase-00-baseline.md)
- [Phase 01 — Media inventory and root-cause map](phase-01-media-inventory.md)
- [Phase 02 — Architecture decision record](phase-02-architecture.md)
- [Phase 03 — Legacy media compatibility and backfill](phase-03-legacy-media.md)
- [Phase 04 — Responsive frontend and static export](phase-04-frontend-export.md)
- [Phase 05 — HTTP compression and caching](phase-05-delivery.md)
- [Phase 06 — Build reliability and CI budgets](phase-06-build-ci.md)
- [Phase 07 — Staging, production rollout, and monitoring](phase-07-release.md)
- [Orchestrator — Cross-plan reconciliation](orchestrator-reconciliation.md)
