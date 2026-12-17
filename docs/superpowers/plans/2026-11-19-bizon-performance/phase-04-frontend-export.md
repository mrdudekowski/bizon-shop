# Phase 04 — Responsive frontend and static export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make public pages select appropriately sized, optimized media without breaking static rendering or CMS fallbacks.

**Architecture:** Consume the variant contract chosen in the approved ADR. Because static export has no runtime image optimizer, render valid responsive source candidates directly or use the approved CDN URL contract.

**Tech Stack:** Next.js 15 static export, React, CMS published read model, `CatalogImage`, `snapshotStaticMedia.js`.

**Spec:** `docs/superpowers/plans/2026-11-19-bizon-performance/README.md`; approved ADR from Phase 02.

## Global Constraints

- Keep existing media fields readable during a staged contract migration.
- Preserve alt text, crop/focal settings, fallback behavior, SEO, and routes.
- Keep current lazy loading below the fold; prioritize only the real LCP image.

## Review Focus

- Older CMS records without variants must continue rendering.
- `srcset` candidates must match actual dimensions and format MIME.
- Explicit width/height or aspect ratio must prevent layout shift.
- Mobile/desktop art direction and focal points must remain correct.
- Export validation must verify every chosen local path or approved CDN URL.

---

### Task 1: Pin current behavior

**Files:** `src/components/catalog/CatalogImage.tsx`, page components, `src/lib/content` mappings.

- [ ] Add/extend behavior-level tests for existing `src`, alt, fallback, sizes, priority, and CMS content without derivatives.
- [ ] Capture representative home, catalog, article, and Tire IQ images at mobile/desktop widths.

### Task 2: Extend the public media contract

- [ ] Add only the variant fields defined by the approved ADR to backend/public types and frontend readers.
- [ ] Keep the current single image URL as the fallback during rollout.
- [ ] Add contract tests for missing, malformed, and valid variant sets.

### Task 3: Render responsive media

- [ ] Update `CatalogImage` or a dedicated image renderer to select the correct variant using width/format.
- [ ] Preserve alt, focal point, loading priority, and stable dimensions.
- [ ] Add tests that assert the rendered URL/candidate set and user-visible fallback.
- [ ] Run route-level visual checks at representative mobile and desktop sizes.

### Task 4: Validate static export output

- [ ] Extend `validateStaticExport.js` only for the approved variant contract.
- [ ] Check paths, MIME, sizes, and hashes; keep the content revision guard intact.
- [ ] Build in an isolated copy, not over canonical `out/` or `.next/`.

**Exit criteria:** Key routes select right-sized variants, legacy records still render, and export validation passes on a revision-matched real snapshot.

**Rollback:** Revert frontend to single-URL source while retaining new media keys; do not delete objects or revert published data automatically.
