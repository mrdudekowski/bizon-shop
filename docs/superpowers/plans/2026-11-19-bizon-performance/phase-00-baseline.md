# Phase 00 — Baseline and release identity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Produce a reproducible, read-only baseline and identify which source commits and content revision are actually deployed.

**Architecture:** Compare source, API, static export, HTTP host, and browser observations as separate boundaries. Do not infer deployment state from a local `out/` folder.

**Tech Stack:** Git, PowerShell/HTTP, Next.js static export, Timeweb App Platform, backend public API.

**Spec:** `docs/superpowers/plans/2026-11-19-bizon-performance/README.md`

## Global Constraints

- Preserve the listed dirty/untracked workspaces.
- Read-only production requests only.
- Do not use root persistent Docker DB or overwrite ignored `.next/` and `out/`.
- Do not report a local fixture as production evidence.

## Review Focus

- Branch/release mismatch: compare Git SHA or deployment ID for each app; record unknowns.
- CMS revision drift: compare public revision API and static `content-revision.json`.
- Cache behavior: record raw headers for HTML, markers, hashed JS/CSS, and media.
- Dirty state: capture `git status --short` before and after; no cleanup.
- Build evidence: retain full exit code, duration, and memory source if logs are provided.

---

### Task 1: Record checkout state

**Files:** No product files changed.

- [ ] Record branch, HEAD, upstream, and dirty status in all three repos.
- [ ] Record untracked paths verbatim; do not inspect private temporary contents unless necessary.
- [ ] Confirm current production branch settings only from an authorized read-only source; otherwise mark unknown.

### Task 2: Capture production HTTP baseline

- [ ] Request `/`, `/tire-iq/`, `/content-revision.json`, `/media-manifest.json` and a representative hashed JS/CSS file.
- [ ] Record status, bytes, `Content-Encoding`, `Cache-Control`, `ETag`, `Last-Modified`, TTFB, total time, date, and user agent.
- [ ] Use repeated reads and report the sample range; do not treat one timing as an SLO.
- [ ] Compare the served Tire IQ HTML to current source; distinguish stale browser document from live response.

### Task 3: Capture build/export baseline safely

- [ ] Inspect `package.json`, build scripts, ignore rules, output validation, and available logs.
- [ ] Identify whether Timeweb uses a direct Node build, Docker context, or another builder. Do not infer `.dockerignore` effect.
- [ ] Do not run a build in the canonical checkout. Use a disposable copy only after verifying required env/API access and disk capacity.
- [ ] Mark `build:ci` output with zero revision/media as fixture-only.

**Exit criteria:** Baseline table has source, API/content revision, deploy identity, headers, representative asset sizes, build mode, and explicit unknowns. Owner receives baseline for review.

**Rollback:** None; read-only phase.
