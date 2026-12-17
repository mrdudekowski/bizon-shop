# Execution log

Continuation 2026-11-19: implementation is isolated on branch `codex/performance-export` in `tmp/performance-export`. The authoritative updated execution log, export-first ADR and measured output report are in that worktree's same documentation directory. Root production source/output and backend/CMS repositories were not modified by the implementation. Local preview: `http://127.0.0.1:3015/`. Final local candidate: 499 tests passed, real published-content build passed; no commit/push/deploy.

Owner authorized starting work after clarifying that retained originals belong in media storage and are excluded from deployment. Production data/configuration changes and push remain separately gated.

## 2026-11-19 — baseline and local media pilot

- Added `scripts/auditProductionPerformance.mjs`: public GET baseline for four routes, content marker and media manifest; reports decoded bytes separately from declared content length. Route substring matches are explicitly not browser-download proof.
- Ran it against production: four HTTP 200 responses; no Content-Encoding or Cache-Control; 46 media objects, 56,318,146 bytes. PNG accounts for 53,712,081 bytes.
- Added `scripts/auditImageVariants.mjs`: local Sharp pilot using the backend's installed Sharp; verifies public media SHA-256 and length against the baseline before conversion. Sources stay in memory; preview derivatives are written to a dedicated temporary directory.
- Corrected initial candidate selection: a URL inside serialized homepage data does not imply an image element. Pilot now selects actual homepage `<img src>` PNGs.
- Actual homepage files are `tire1.png`, `tire2.png`, `tire3.png`, each 1254×1254. Total source bytes: 5,797,724. Same-dimension WebP quality 85: 277,204 bytes. At 640×640: 91,690 bytes. These are measured size savings only; visual approval remains pending.
- Source history shows the current 1600px WebP upload cap was added on 2026-10-29. No matching seed/import path for these named PNG objects was found in searched current source. Object age and active backend deployment SHA remain unconfirmed; do not claim historical origin as proved.
- No production S3, DB, CMS, hosting configuration or deploy mutations were performed. No commits/pushes. Existing untracked owner files preserved.

## Outstanding execution work

- Complete visual comparison and full asset-reference inventory, including routes outside the four sampled pages.
- Verify backend deployment identity and historical media lineage through authorized read-only deployment/metadata access.
- Finalize the original-storage access policy: current ObjectStore writes public delivery objects and has no separate private-master storage contract.
- Implement approved compatibility contract and exercise isolated storage/database tests before any live migration.
- Stage delivery-header changes, profile real build in isolated output, implement budgets and verify rollback.

Phase 00/01 are partially executed; the whole pipeline is not complete. Timing samples are not Core Web Vitals or statistically representative latency measurements.
