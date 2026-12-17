# Phase 05 — HTTP compression and caching Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Reduce text transfer size and make repeat loads fast without serving stale CMS content.

**Architecture:** Configure the actual serving layer (Timeweb/Caddy/CDN) after confirming ownership and path-rule behavior. Keep policies separate for content-versioned assets and mutable documents.

**Tech Stack:** Timeweb App Platform web-server settings, Caddy, HTTP GET/HEAD, browser cache.

**Spec:** `docs/superpowers/plans/2026-11-19-bizon-performance/README.md`

## Global Constraints

- Do not change production settings or trigger deployment before explicit approval.
- Do not configure blanket immutable caching for HTML or mutable revision/manifests.
- Do not gzip already compressed raster images.

## Review Focus

- Confirm the setting applies to the site's actual domain and active application.
- Confirm `Vary: Accept-Encoding` and correct compressed response on supported clients.
- Verify uncompressed fallback remains valid.
- Ensure page/manifest updates are visible after CMS publication/deploy.
- Verify CDN and origin do not apply conflicting headers.

---

### Task 1: Verify current serving configuration

- [ ] Identify actual Timeweb app/domain and serving layer from authorized read-only evidence.
- [ ] Record current compression, header rules, redirect, and SPA fallback settings; mark unavailable fields unknown.
- [ ] Test baseline headers for HTML, `/content-revision.json`, `/media-manifest.json`, `/_next/static/*`, and `/snapshot-media/*`.

### Task 2: Prepare path-scoped policy

- [ ] Propose gzip/zstd for HTML, JS, CSS, JSON, XML, and text responses.
- [ ] Propose long immutable cache only for content-hashed assets.
- [ ] Propose revalidation/no-cache for HTML and content revision/manifests.
- [ ] Define policy for non-hashed `/public` assets based on whether names can change.
- [ ] Document precedence between Timeweb, Caddy, CDN, and object metadata.

### Task 3: Stage and verify after approval

- [ ] Apply settings in staging or approved test domain first.
- [ ] Check actual encoded and identity responses, MIME, cache headers, ETag, and update behavior.
- [ ] Request owner approval immediately before production setting change.
- [ ] Verify live headers and new-content visibility after deployment.

**Exit criteria:** Path policy is reviewed, staged checks pass, and production change has explicit approval and rollback values.

**Rollback:** Restore recorded prior web-server settings; verify direct requests and content refresh.
