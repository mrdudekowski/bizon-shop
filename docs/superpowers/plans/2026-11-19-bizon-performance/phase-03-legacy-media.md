# Phase 03 — Legacy media compatibility and backfill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Reduce oversized legacy media while keeping every published reference available and reversible.

**Architecture:** Use a report-only inventory and dry-run first. Create new immutable derivatives; never write WebP bytes over a `.png` key. Switch references only through the approved ADR and retain old objects through rollback/cache windows.

**Tech Stack:** Backend Sharp pipeline, S3-compatible store, PostgreSQL/media usage mapping, checksum manifests, isolated object-store tests.

**Spec:** `docs/superpowers/plans/2026-11-19-bizon-performance/README.md`; approved ADR from Phase 02.

## Global Constraints

- Production storage/database writes require separate explicit approval.
- No object deletion in the backfill phase.
- Operations must be idempotent and report before/after bytes and checksums.
- Use the isolated CMS E2E database and local object store for write tests.

## Review Focus

- A media record can have several published references.
- Replacement may be staged and only become public at publication; preserve transaction boundaries.
- Failed DB persistence after object upload must compensate or record cleanup.
- Same URL with changed bytes conflicts with caches and static hash manifests; use a new key.
- Human visual review is required for quality, alpha, orientation, color, and crop.

---

### Task 1: Add report-only backfill inventory

**Files to inspect:** backend media usage/reference queries, `media` schema, published snapshot mapper.

- [ ] Emit a dry-run report with media ID, object key, current MIME/bytes/dimensions/hash, references, candidate derivative, and expected risk.
- [ ] Verify the report against all published field types and CMS asset usages.
- [ ] Require a second read-back/count check before any update plan.

### Task 2: Implement a reversible derivative operation only after ADR approval

- [ ] Reuse the existing Sharp validation and output policy where possible.
- [ ] Write new versioned object keys with correct extension, MIME, byte count, and hash.
- [ ] Keep old objects and references; store explicit old/new mapping and operation ID.
- [ ] Make retry idempotent and compensate partial storage/database failures.
- [ ] Add tests for valid PNG, transparent PNG, corrupt input, retry, DB failure, and rollback mapping.

### Task 3: Pilot, review, and gate

- [ ] Run one isolated fixture through the full flow.
- [ ] Visually compare original and derivative at target sizes; document accepted quality.
- [ ] Present a production dry-run report and request explicit approval before any live batch.

**Exit criteria:** Reversible pilot passes contract/storage tests and owner approves the exact batch. Old URLs remain available.

**Rollback:** Restore references to the recorded old URL; keep new objects for investigation. No cleanup in this phase.
