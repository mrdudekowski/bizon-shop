# Mobile video framing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep mobile video in cover framing and let CMS editors position and zoom the visible area.

**Architecture:** Keep the original video aspect ratio. Set mobile scale defaults and minimum to 1 in the CMS; apply the same viewport-specific clamp in backend writes and public rendering. Preserve 0.25–3 on desktop/tablet.

**Tech Stack:** React, TypeScript, Vitest, CSS object-fit/object-position.

**Spec:** `docs/superpowers/specs/2026-12-22-mobile-video-object-position-design.md`

## Global Constraints

- Mobile scales stay between 1 and 3.
- Desktop and tablet scales stay between 0.25 and 3.
- Do not change video encoding, focal-point drag math, or database schema.
- Treat old mobile scales below 1 as 1 at preview, write, and public render boundaries.

## Review Focus

- Portrait video inside a wider mobile frame: fills via `object-fit: cover` at scale 1.
- Drag after mobile cover: continues updating only mobile `focalByViewport`.
- Mobile slider: minimum 1 and maximum 3.
- Legacy mobile scale below 1: preview/public output use 1 and backend writes 1.
- Desktop/tablet scale below 1: remains supported.

---

### Task 1: Correct CMS mobile default and controls

**Files:**
- Modify: `frontend-cms/src/admin/media/VideoPlacementFields.tsx`
- Create: `frontend-cms/src/admin/media/VideoPlacementFields.videoScale.test.tsx`

**Interfaces:**
- Consumes: `VideoPlacement`, asset video metadata, and the selected viewport.
- Produces: 100% mobile default/minimum; separate mobile focal-position drag; preserved desktop/tablet scale behavior.

- [x] Remove aspect-ratio-derived mobile scale and the legacy auto-fit effect.
- [x] Start newly selected videos at scale 1 on all viewports; clamp mobile control to 1–3 and desktop/tablet to 0.25–3.
- [x] Test portrait video selection, position drag, zoom-in, and legacy mobile values below 1.

### Task 2: Enforce the mobile minimum in backend writes

**Files:**
- Create: `backend-app/src/admin/domain/videoPlacementScale.ts`
- Create: `backend-app/src/admin/domain/videoPlacementScale.test.ts`
- Modify: `backend-app/src/admin/server/postgresAdmin.ts`

**Interfaces:**
- Consumes: viewport and finite persisted scale.
- Produces: mobile clamp 1–3; desktop/tablet clamp 0.25–3.

- [x] Add a pure viewport-specific scale normalizer and focused parity test.
- [x] Use it in `writePageVideos`; retain the existing non-finite value rejection.

### Task 3: Enforce mobile cover in public video rendering

**Files:**
- Create: `main-app/src/lib/content/videoScale.ts`
- Create: `main-app/src/lib/content/videoScale.test.ts`
- Modify: `main-app/src/components/content/BackgroundVideo.tsx`
- Modify: `main-app/src/components/content/BackgroundVideo.test.tsx`

**Interfaces:**
- Consumes: published scale by viewport.
- Produces: mobile output never below 1; desktop/tablet output unchanged.

- [x] Add a public viewport scale normalizer.
- [x] Use it in `BackgroundVideo` and test legacy mobile scale normalization and desktop preservation.

### Task 4: Verify contracts

- [x] Run focused tests and typecheck in CMS, backend, and main-app.
- [x] Run `git diff --check` in all three repositories and inspect exact diffs.
