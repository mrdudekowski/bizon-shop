# Phase 07 — Staged release, production, and monitoring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Release the optimization in controlled increments with verified CMS rendering and a tested rollback.

**Architecture:** Release compatible backend/media contracts first, then frontend/export, then delivery settings. Keep prior assets available; observe each boundary before expanding rollout.

**Tech Stack:** Isolated CMS E2E DB/local object store, staging site, Timeweb App Platform, public API, browser, HTTP checks, field/synthetic performance data.

**Spec:** `docs/superpowers/plans/2026-11-19-bizon-performance/README.md`; approved ADR and earlier phase plans.

## Global Constraints

- Production deploy and production data/config changes require explicit approval immediately before the action.
- Preserve old URL/object access through rollback and cache expiry.
- Report local, staging, and production evidence separately.
- Do not commit or push unless separately requested.

## Review Focus

- Ensure deployed frontend/backend commits match the planned compatibility window.
- Check CMS save/publish state separately from public build status.
- Monitor missing derivatives and fallback rates.
- Verify compression and cache settings on the actual public domain.
- Retain a one-step rollback for each independently released layer.

---

### Task 1: Staging acceptance

- [ ] Deploy to a verified staging target with isolated test data and local/test storage.
- [ ] Verify new upload, save/read-back, publish, export, render, and old-record fallback.
- [ ] Check desktop/mobile visuals, links, alt text, layout stability, console/network errors, and image hashes.
- [ ] Confirm old release and URL rollback procedure with a rehearsal.

### Task 2: Prepare production change sheet

- [ ] List exact repo commits, migrations, object keys/counts, header changes, expected downtime, and rollback steps.
- [ ] Include data retention and compatibility window.
- [ ] Present this sheet and wait for the owner's explicit production approval.

### Task 3: Post-release verification after approval

- [ ] Verify deploy ID/commit, CMS revision, routes, media manifest, headers, and image errors.
- [ ] Compare bytes, build time, and Core Web Vitals against Phase 00 baseline.
- [ ] Watch error/fallback metrics through an agreed observation window.
- [ ] Roll back if agreed release gates fail; retain old media until compatibility expires.

**Exit criteria:** Production evidence shows correct revision, working CMS/public flow, expected weight reduction, no critical regressions, and known rollback.

**Rollback:** Redeploy last-known-good frontend/backend and restore prior setting values; restore references using recorded mapping. Do not delete either old or new objects during rollback.
