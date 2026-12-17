# Phase 01 — Media inventory and root-cause map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Explain every large published media object by source, reference, transform history, and rendered purpose.

**Architecture:** Join public manifests and source-level references first; use a sanitized, read-only CMS/backend export only if required to resolve an asset's age or usage. No media writes.

**Tech Stack:** TypeScript/Node scripts, published content snapshot, `media-manifest.json`, CMS media listing, Sharp metadata reads.

**Spec:** `docs/superpowers/plans/2026-11-19-bizon-performance/README.md`

## Global Constraints

- No production DB/S3/CMS writes or deletions.
- Do not expose credentials, private editor data, or unneeded personal data in reports.
- Preserve existing IDs, URLs, and uploaded objects.

## Review Focus

- Legacy PNGs may predate `putMedia` normalization; confirm object creation/deploy history before labeling.
- Transparent PNG/SVG technical diagrams may require lossless or vector treatment.
- One asset may be referenced from multiple page/entity fields; enumerate every usage.
- Static `public/` files and S3 media are separate populations.
- Dimensions and visible crop matter as much as MIME/bytes.

---

### Task 1: Inventory the live static media manifest

- [ ] Group by MIME, bytes, source key, and content hash; list largest assets and route references.
- [ ] Compare manifest revision to `content-revision.json` and public backend revision.
- [ ] Mark PNG source keys that current backend code would now convert to WebP as `origin-unconfirmed`, not automatically obsolete.

### Task 2: Map media to public rendering

**Files to inspect:** `src/components/catalog/CatalogImage.tsx`, page/catalog/article components, `scripts/snapshotStaticMedia.js`.

- [ ] Map each large object to route, component, viewport role, loading priority, rendered dimensions, alt text, and fallback.
- [ ] Separate above-fold/LCP resources from lazy images and deployment-only assets.
- [ ] Capture image dimensions and format without changing storage.

### Task 3: Trace CMS upload and current object lineage

**Files to inspect:** `frontend-cms/src/admin/media/uploadLibraryFile.ts`, admin client upload contract, `backend-app/src/storage/putMedia.ts`, media table/API mapping.

- [ ] Document frontend-to-backend upload, validation, Sharp conversion, object key, database fields, and replacement/deletion behavior.
- [ ] Verify whether production backend commit matches the source implementation.
- [ ] For PNGs still served from S3, establish whether they are old objects, a manual import, a local fallback, or a deployment mismatch.
- [ ] Record whether original upload bytes exist. Current source stores the converted display object for JPEG/PNG, not a separate master.

**Exit criteria:** Every asset above the proposed threshold has a verified source, usage, and safe action category: keep, derive, replace-with-compatibility, or unresolved. No write actions performed.

**Rollback:** None; read-only phase.
