# Phase 06 — Build reliability and CI budgets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Reduce avoidable build time and prevent artifact-weight or memory regressions from reaching deployment.

**Architecture:** Measure source context, dependency install, Next build, media snapshot, validation, and output separately. Reduce media bytes first; test any bounded parallel download only afterward.

**Tech Stack:** Node 22/Next.js 15, `buildWithContentRevision.js`, `snapshotStaticMedia.js`, static export validation, Timeweb build logs.

**Spec:** `docs/superpowers/plans/2026-11-19-bizon-performance/README.md`

## Global Constraints

- Do not weaken revision stability, checksums, atomic marker write, or export validation.
- Do not count `.dockerignore` savings unless the actual builder consumes Docker context.
- Do not use `build:ci` fixture as production build evidence.
- No arbitrary thresholds before baseline and owner agreement.

## Review Focus

- Download parallelism can raise peak memory; test with measured media after reduction.
- A failed API response must not silently publish stale content without the existing explicit fallback contract.
- Build cache must not reuse content from the wrong CMS revision.
- Full build must not overwrite owner artifacts in canonical checkout.
- Test/development dependencies can be build dependencies; do not prune by intuition.

---

### Task 1: Profile real build stages

**Files:** `package.json`, `scripts/buildWithContentRevision.js`, `scripts/snapshotStaticMedia.js`, `scripts/validateStaticExport.js`.

- [ ] Capture dependency install, Next compile, export, media download, validation, output size, and peak memory separately in a safe copy.
- [ ] Confirm whether deployment builder is direct Node or Docker; measure actual context if applicable.
- [ ] Record current `webpackMemoryOptimizations` setting; don't re-add it.
- [ ] Record per-file and aggregate media sizes and whether downloads are sequential.

### Task 2: Reduce then tune snapshot processing

- [ ] First consume optimized variants from Phases 03/04 and compare total bytes/build time.
- [ ] Add an aggregate media size/count budget with report-only mode before enforcement.
- [ ] Consider bounded concurrency only if profiling identifies download time as material and memory remains within platform limits.
- [ ] Add deterministic tests for retries, concurrency bounds, duplicate URLs, checksum, previous-release reuse, and partial failure.

### Task 3: Establish CI reporting and gate

- [ ] Emit machine-readable route, JS/CSS, media, total export, build-time, and memory metrics.
- [ ] Add approved budgets and clear per-file failure messages.
- [ ] Keep fixture build explicitly labeled and separate from real snapshot build.
- [ ] Verify an intentionally over-budget test fixture fails while a passing fixture remains valid.

**Exit criteria:** Reproducible stage profile, approved budgets, no regression in revision/checksum safety, and clean isolated real build.

**Rollback:** Disable only the new budget gate or concurrency setting; preserve the prior serial deterministic snapshot path.
