# Orchestrator — cross-plan reconciliation

**Status:** Read all phase plans and checked known contracts. Implementation remains gated on owner approval and several unresolved facts.

## Dependency graph

```text
00 baseline → 01 media inventory → 02 architecture decision → 03 legacy compatibility/backfill
                                                        └────→ 04 responsive frontend/export
03 + 04 → 06 build profiling/budgets
00 → 05 delivery policy (stage independently; production change still gated)
03 + 04 + 05 + 06 → 07 staged release and monitoring
```

Phase 03 and Phase 04 share the variant URL/data contract and must use the approved ADR. Phase 06's optimization of media downloads depends on Phase 03/04 reducing media bytes first.

## Inter-plan conflict register

| Risk / mismatch | Plans | Could break | Resolution in plans | Status |
|---|---|---|---|---|
| A prior diagnosis may assume there is no image conversion. Backend currently uses Sharp to convert new JPEG/PNG to WebP, capped at 1600 px. | 01, 02, 03 | Duplicate conversion, quality loss, wasted work | Reconcile the live backend commit and object lineage; extend existing path only if needed. | Open: live deploy identity and legacy object age |
| Prior master prompt proposed retaining originals; current uploader stores the transformed WebP and does not save a separate source object. | 02, 03 | Unplanned storage expansion or missing editorial master | Make retention an explicit ADR decision before changing upload/storage behavior. | Owner decision required before Phase 03 implementation |
| Published manifest still contains 28 PNG objects despite the current source uploader normalizing new PNG uploads. | 00, 01, 02, 03 | Incorrectly treating deployed or legacy files as safe to replace | Identify per-object path, usage, age, and active backend revision before any migration. | Open, no writes allowed |
| Responsive variants change public URLs/fields while static snapshot currently uses one URL and hashes downloaded bytes. | 02, 03, 04 | Broken old CMS records, wrong MIME, stale cached page | Define versioned variant contract and fallback; retain old objects until the compatibility window ends. | ADR required |
| Increasing snapshot concurrency can reduce build duration but increase peak memory; downloads are currently sequential and media total is large. | 03, 04, 06 | Recreate or worsen build OOM | Reduce image bytes first, profile memory, then consider bounded concurrency with tests. | Ordered dependency set |
| Hash assets and mutable HTML/revision data need different cache policies. | 04, 05, 07 | Stale content or repeated transfers | Keep path-scoped cache rules and test post-publish behavior on the serving layer. | Requires verified Timeweb config |
| `.dockerignore` savings were estimated, but repo has no Dockerfile and platform build mode is unconfirmed. | 00, 06 | Claiming nonexistent release/build savings | Confirm actual builder before counting context savings. | Unknown until Phase 00 |
| Local `out/` had a zero revision and zero media fixture; build evidence can be mistaken for release evidence. | 00, 06, 07 | Ship stale/fake content or overstate verification | Use fixture only for tests; real build needs revision-matched API snapshot and a separate safe output path. | Guard included |
| CMS “publish” and public site deploy are distinct states. | 03, 04, 07 | Editor sees success while site remains stale | Test save, publish, deploy status, public revision, and public DOM separately. | Guard included |
| Persistent root Compose DB is unsafe for disposable integration testing. | 03, 07 | Mutating local user data | Use isolated CMS E2E DB/local storage per backend/CMS rules. | Guard included |

## Shared contracts to freeze in Phase 02

- Media entity identity and usage references across CMS/backend/public read model.
- Current URL fallback and variant URL scheme.
- MIME, dimension, byte size, hash, focal point, alt text, and format negotiation fields.
- Original/master retention policy.
- Static `media-manifest` schema and content revision compatibility.
- Cache policy for hashed assets versus HTML/revision/manifest.
- Rollback mapping and minimum old-asset retention period.

## Gate result

The plans are internally ordered and do not propose simultaneous incompatible changes. Phase 03 cannot be implemented until Phase 01 establishes PNG lineage and Phase 02 resolves original retention and variant contract. Phase 04 depends on that contract. Phase 06 must follow byte reduction before concurrency work. Phase 05 can be staged separately after the actual Timeweb configuration is read and its cache rules are tested.

No production/database/storage/config changes, tests, builds, commits, or pushes were performed during planning.

## Owner decisions requested before implementation

1. Confirm whether newly uploaded original image files must be preserved as editable masters. Existing uploader stores normalized WebP only for JPEG/PNG.
2. Approve the recommended initial delivery direction after Phase 01: pre-generated variants in the current object store and static snapshot, with CDN transformation kept as a separately evaluated option.
3. Provide or authorize read-only evidence of the frontend/backend Timeweb build and web-server settings if inaccessible through public responses.

After these answers, update the ADR and dependent plans, then request approval of the complete reconciled plan set. Do not start implementation before that approval.
