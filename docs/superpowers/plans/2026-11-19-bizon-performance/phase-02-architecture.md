# Phase 02 — Architecture decision record Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Select one compatible image-delivery and static-build design before any schema or storage changes.

**Architecture:** Compare pre-generated object-store variants, CDN transformations, and export-time processing. Prefer the smallest change that preserves the verified public snapshot and failure-recovery contracts.

**Tech Stack:** Existing Sharp upload pipeline, S3-compatible object store, PostgreSQL media references, static Next export, Timeweb delivery.

**Spec:** `docs/superpowers/plans/2026-11-19-bizon-performance/README.md`

## Global Constraints

- Do not add a second image conversion path without proving why existing Sharp processing is insufficient.
- No irreversible schema, object, URL, or CMS behavior decisions without owner approval.
- Preserve content revision, hash validation, and static export atomicity.

## Review Focus

- Existing backend stores normalized WebP only for new JPEG/PNG uploads; separate-master retention is an owner policy decision.
- CDN choice must be based on actual Timeweb/S3 capabilities and cost, not assumed features.
- Static export needs immutable media URLs and stale-client compatibility.
- Keep transparency and visual fidelity for product imagery and technical diagrams.
- Build concurrency must be evaluated together with image-size reduction and memory.

---

### Task 1: Compare delivery options

- [ ] Evaluate pre-generated width variants in object storage, CDN-generated variants, and build-generated variants.
- [ ] Compare URL/API contract, format negotiation, cache key, versioning, export bytes, S3 requests, build memory, runtime dependency, and rollback.
- [ ] Evaluate image-only master retention separately from site derivatives; quantify storage and editorial value.

### Task 2: Write an ADR with one recommendation

- [ ] Define source/master policy, derivative sizes/format/fallback, naming/versioning, metadata contract, and responsible service.
- [ ] Define how legacy single-URL media remains readable during rollout.
- [ ] Define how responsive variants flow into the static manifest and HTML.
- [ ] Define deprecation conditions for old URLs and the minimum compatibility period.

### Task 3: Owner decision gate

- [ ] Present alternatives, risks, cost implications, API/schema changes, and recommended choice.
- [ ] Stop before code/storage changes until the owner approves the ADR and any original-retention decision.

**Exit criteria:** Approved ADR resolves delivery model, original retention, legacy compatibility, URL/versioning, and rollback. Plans 03/04 are updated to the selected model.

**Rollback:** None; decision-only phase.
