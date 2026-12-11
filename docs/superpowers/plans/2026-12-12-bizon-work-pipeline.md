# Комплексный pipeline BIZON — Execution Plan

> **Для исполнителей:** вести этапы по одному. Перед каждой реализацией использовать отдельный ограниченный план; настоящая очередь не разрешает общий рефакторинг сайта, CMS, backend и медиа.

**Goal:** На основании актуального кода, контрактов и проверяемых результатов сформировать согласованный backlog и последовательно довести публичный сайт, local content stack и CMS/admin до принятого состояния; мёртвый код очищать последним.

**Architecture:** Сначала read-only preflight и карта требований; затем критические опубликованные пути и приёмка текущих изменений; после этого аудит CMS/admin в связке с актуальными public routes; затем оптимизация по повторяемым baseline и изолированная интеграционная проверка. Каждый подтверждённый дефект или enhancement становится отдельным vertical-slice планом с владельцем API/данных, тестовой границей и пользовательской приёмкой.

**Tech Stack:** Next.js public app, `frontend-cms` (Next.js/React), `backend-app` (TypeScript API), PostgreSQL через backend, CMS/media object storage, Vitest, TypeScript, Playwright/browser viewport review, static export/performance audit scripts.

**Spec:** `docs/superpowers/specs/2026-12-11-bizon-work-pipeline-design.md`

## Global Constraints

- C: workspace is authoritative; D: is backup and must not be used for implementation.
- Root, `frontend-cms`, and `backend-app` are independent Git roots; inspect branch and staged/unstaged/untracked state before every stage.
- Treat every existing changed file as user-owned; never reset, clean, format, move, or include it without explicit task scope.
- BIZON Center keeps its existing shell and links. Content, full CMS integration, and its migration application remain parked until approved text, image, and facts arrive.
- The 02.12.2026 meeting protocol is not currently present in the C checkout. Do not invent its wording or treat comments as approved; record this missing source and continue from confirmed decisions.
- Every conclusion is labelled confirmed, hypothesis, requires decision/materials, blocked, or not run.
- PostgreSQL access is through backend-app. Before any write test, verify disposable DB identity, baseline schema, storage endpoint/bucket, test role, external-network fence, and cleanup. Stop if uncertain.
- No production/shared DB or storage mutation, real notification delivery, deploy, publish, merge, or push is authorized by this plan alone.
- Dead-code and build-artifact cleanup starts only in the final phase after affected surfaces are functionally accepted.

## Review Focus

- A page returns HTTP 200 while its published data is missing or stale — assert API payload/revision and visitor-visible content, not status alone (Task 2).
- A CMS field saves but fails to read back or publish to the public API — verify reload, published revision, and public output on an isolated test record (Tasks 4 and 6).
- Responsive viewport emulation reports requested size while CSS viewport differs — record `innerWidth`, `innerHeight`, and measured element geometry (Task 3).
- A category or page route visually implies a filter or content contract that the accepted specification explicitly excludes — compare behavior to the approved requirement before filing a defect (Tasks 1 and 3).
- An apparently dead route, fallback, migration, or media asset is still consumed by runtime/publication — prove readers/writers and supported URLs before removal (Task 7).

---

## File and evidence map

- `docs/superpowers/specs/2026-12-11-bizon-work-pipeline-design.md` — approved scope, order, and safety boundaries.
- `docs/superpowers/plans/2026-12-09-bizon-obligatory-corrections-pipeline.md` and `.../2026-12-09-bizon-obligatory-blocks/*.md` — current block requirements and historic verification claims to re-check.
- `src/app/(site)/**`, `src/components/**`, `src/lib/content/**`, `src/lib/catalog/**`, `src/constants/navigation.js` — public routes, rendering, navigation, catalog, and API clients.
- `frontend-cms/src/admin/**` — editor, media, page drafts, request inbox, labels, and access flows.
- `backend-app/src/server.ts`, `src/admin/**`, `src/publishedRead.ts`, `src/migrations/**`, `src/storage/**` — API boundaries, permissions, published reads, migrations, and storage.
- `docs/superpowers/audits/2026-12-12-bizon-*.md` — read-only audit outputs created by Tasks 1–5. Keep evidence and implementation changes separate.
- `docs/superpowers/plans/2026-12-12-bizon-*-implementation.md` — separate plans created after findings and reviewed before any corresponding implementation.

## Execution order

### Task 1: Establish baseline and reconcile source requirements

**Files:**
- Read: root `AGENTS.md`, applicable app instructions, protocol/specification files, current Git status in all three roots.
- Create: `docs/superpowers/audits/2026-12-12-bizon-baseline.md`

- [ ] Record C: root, CMS, and backend branch names and complete staged, unstaged, and untracked path lists before auditing.
- [ ] Inventory existing accepted-correction specs, recent homepage hero and wide-card plans, performance plans, CMS hero preview proposal, and current local runtime notes.
- [ ] Search bounded document locations for the original 02.12 meeting protocol and its DOCX comments. If absent, log exact searched roots and mark direct protocol verification blocked; do not broaden into inaccessible unrelated data.
- [ ] Build a requirement crosswalk with columns: source, exact requirement/decision, affected route or entity, implementation path, current evidence, acceptance state, missing input, next action.
- [ ] Classify each older plan's claims as historical until re-observed from current source/runtime.
- [ ] Review the crosswalk for contradictions, including approved decisions superseding protocol comments and proposed work being mistaken for mandatory scope.

**Acceptance:** baseline report preserves all pre-existing worktree state; every known work item is classified; absent source files and unresolved decisions are explicit.

### Task 2: Verify local content and user-critical paths

**Files:**
- Read: public `src/lib/content/**`, `src/app/**`, `backend-app/src/server.ts`, `backend-app/src/publishedRead.ts`, CMS page/request APIs.
- Create: `docs/superpowers/audits/2026-12-12-bizon-content-runtime.md`

- [ ] Record local process/port ownership and readiness without changing server configuration. Call backend `/health` and `/ready` and record results.
- [ ] Read-only request `/v1/content/revision`, representative published page keys, `/v1/tires/types`, and a representative published tire model. Record HTTP status, response identity/fields, revision, request ID, and content marker without copying credentials.
- [ ] Check the actual site at its current C-backed local URL for home, catalog, representative model, Recovery, Homologation, and BIZON Center. Record title, visible heading, key content marker, and browser/runtime errors where observable.
- [ ] Trace any failure from browser request through API contract, backend read, schema/data availability, and rendering. Produce one evidence-backed root-cause statement per failure; distinguish missing BIZON Center data from other site content failures.
- [ ] Trace the existing model-request path through browser state, API validation, persistence, CMS request read-back, notification outbox state, and worker configuration. Do not submit a real notification or create non-disposable records.
- [ ] Check local CMS startup/readiness and page/request reads without changing credentials or content.
- [ ] If a critical flow cannot be safely exercised because the isolated DB/storage harness is missing, mark that boundary blocked and make harness preparation a separate implementation plan.

**Acceptance:** report distinguishes API readiness from published content correctness; no DB writes, publish, or real delivery occur; every divergence is assigned to its first proven layer or labelled unresolved.

### Task 3: Re-audit mandatory corrections and responsive UI

**Files:**
- Read: all 12 current obligatory-block specifications, public route/components/CSS and tests.
- Create: `docs/superpowers/audits/2026-12-12-bizon-site-acceptance.md`

- [ ] For each block except parked BIZON Center, compare current source and behavior to its acceptance criteria. Record current implementation, test evidence, GUI evidence, content dependency, and remaining acceptance step.
- [ ] Reconcile the category-route behavior with block 04: category from path is not automatically selected, and an empty category selection shows all models. Do not “fix” this accepted behavior as a Bugbot regression.
- [ ] Verify keyboard, focus, touch, scroll, mobile drawers, menus, forms, and document overflow on relevant main-site and Shop routes.
- [ ] Run the browser matrix at representative mobile (390 px), tablet (768 px), desktop (1280/1440 px), and wide (1920 px or greater) viewports; record actual `innerWidth/innerHeight`, card/media bounds, and `scrollWidth/clientWidth`.
- [ ] Compare the tire-card and homepage-Hero latest results against current CSS and assets. Re-capture screenshots if CSS/assets or runtime differ from the recorded plans.
- [ ] Verify all new and renamed routes, navigation/Footer links, sitemap behavior, old-route behavior, metadata, and safe placeholder states. Keep BIZON Center shell and links; do not implement its deferred content/CMS work.
- [ ] Label unavailable client acceptance, legal content, category mapping, and final copy as waiting inputs instead of passing them from fixture data.

**Acceptance:** every mandatory block is marked accepted, defect with repro, visually unaccepted, awaiting named input, deferred, or out of scope. No HTTP/test result substitutes for visual acceptance.

### Task 4: Deep CMS/admin parity audit

**Files:**
- Read: `frontend-cms/src/admin/**`, public page registry/section renderers, backend admin routes/types, published read contracts, migrations, and CMS/backend tests.
- Create: `docs/superpowers/audits/2026-12-12-bizon-cms-admin-map.md`

- [ ] Enumerate active public page routes and section/entity types; map each to CMS key/record, editor component and fields, backend validation/storage, publication/read route, media usage, and public renderer.
- [ ] Audit page editor: field discoverability/labels, current versus obsolete fields, draft autosave/reload, validation and error recovery, preview, publication/revision, and permissions checked at both UI and API.
- [ ] Audit homepage sections, page hero/media, catalog model/category/axis/size editors, SEO, request sources/forms, request inbox, notification state, and main/Shop separation.
- [ ] For each changed or new public page, check whether editors can produce the required approved output using existing fields; classify static hardcoding, schema gap, duplicate formatter/business rule, unreachable field, missing reader, or content wait separately.
- [ ] Trace entity examples through `CMS → API → backend → database/storage → published read/revision → public DOM`, and name exact first divergence. Include access-control behavior and save/read-back parity where safe.
- [ ] Inspect media byte/storage ownership, placement and focal fields, alt text, replace/clear semantics, and legacy URL fallback; do not delete or upload media during this audit.
- [ ] Build a findings register ranked by visitor/editor impact and dependency, each with evidence, owning repository/layer, acceptance criterion, required inputs, risk, and proposed bounded implementation slice.
- [ ] Create separate implementation-plan stubs only for approved findings with enough evidence; leave proposals such as the unfinished CMS hero-preview concept explicitly unapproved unless user confirms it.

**Acceptance:** all active public content surfaces have an owner and full data-path map; findings are reproducible and separated from content dependencies; no permissions, content, schema, or media state is mutated.

### Task 5: Measure performance and optimization opportunities

**Files:**
- Read: `docs/superpowers/plans/2026-11-19-bizon-performance/**`, existing audit scripts, current public static export/build scripts, backend image upload/storage path, CMS media flow, and serving headers.
- Create: `docs/superpowers/audits/2026-12-12-bizon-performance-baseline.md`

- [ ] Reconcile README, phase plans, execution log, current code and local artifacts; resolve the contradictory authorization/status claims before treating any pilot as approved implementation.
- [ ] Confirm the current frontend/backend release identity and measured public/static export baseline; keep fixture outputs separate from real content revisions.
- [ ] Measure media count/bytes/format and route usage read-only; relate current WebP upload behavior to existing PNG/WebP objects without inferring object age or origin.
- [ ] Measure build duration/peak memory, media snapshot cost, representative API response time/payload, CMS page-editor load/save response, and HTTP compression/cache behavior only where observable.
- [ ] Record actual measurement method, environment, sample count, result and limitation; avoid arbitrary budgets and non-repeatable one-off claims.
- [ ] Rank potential improvements by measured user impact, data-contract risk, cost, rollback, and dependencies; defer CDN/Timeweb changes, bulk conversions, storage changes, and production work pending explicit decisions.

**Acceptance:** each proposed optimization has a reproducible baseline and a separately documented ADR/decision dependency; nothing is changed or deployed in this task.

### Task 6: Prepare bounded implementation plans and test harness gates

**Files:**
- Create: one plan per accepted independent slice under `docs/superpowers/plans/2026-12-12-bizon-*-implementation.md`.
- Read: root/CMS/backend test scripts and isolated E2E configuration.

- [ ] Turn each accepted, evidence-backed finding into a focused spec or update an existing spec; do not put unrelated site, CMS, backend, and performance changes into one plan.
- [ ] Define files, API/data contracts, error behavior, migration compatibility, route/copy scope, test names/commands, browser sizes, and acceptance evidence for each plan.
- [ ] For CMS E2E, define app processes, isolated baseline schema, disposable PostgreSQL identity, local media bucket, credentials, readiness, external HTTP fence, unique records, cleanup, and failure artifacts. Verify the harness before writing test data.
- [ ] Classify existing failing checks before changing code/tests; never delete or weaken tests merely to get a green suite.
- [ ] Review each plan for full vertical-path coverage, meaningful independent test boundary, preservation of current user diff, and explicit BLOCKED/NOT RUN outputs.
- [ ] Present the prioritized plan set to the user for acceptance; implement only the next accepted slice and obtain its review before advancing.

**Acceptance:** each plan can be reviewed and completed independently; safe E2E prerequisites are proved or clearly blocked; no product-code change occurs in this planning task.

### Task 7: Final cleanup of dead code and artifacts

**Files:**
- Read: all accepted implementation diffs, route registry, imports, dynamic loading, feature flags, generated/static outputs, CMS key registry, database migrations, media usage records, API clients, and release telemetry where available.
- Create: `docs/superpowers/audits/2026-12-12-bizon-cleanup-candidates.md`

- [ ] Start only after affected features and user journeys are functionally accepted and the release candidate is frozen.
- [ ] For every candidate, search imports/readers/writers/routes, runtime and build references, CMS/database values, public URLs, compatibility fallbacks and Git history. Classify unknown consumers as retain/block, not dead.
- [ ] Separate source-code removals, obsolete styles, temporary preview routes, generated build outputs, local caches, and content/media records; each category gets its own safe handling.
- [ ] Create one small cleanup implementation plan at a time with pre-change regression evidence, exact deletions, post-change route/API/test checks, and recovery path.
- [ ] Verify target absolute paths before deleting local regenerable outputs; never run broad recursive delete against an unverified path.
- [ ] Run the focused regression suite and affected builds after each cleanup slice; retain migrations, old URL handling, media and database records until their consumers are disproved and migration/recovery policy is approved.

**Acceptance:** every deletion has evidence of no supported consumer and post-removal verification; uncertain legacy behavior is documented and retained.

## Stage handoff format

For every audit/implementation report, record: scope and repositories, branch and working-tree baseline, user scenario, expected versus actual, evidence and request IDs where safe, current result (`PASS`, `FAIL`, `BLOCKED`, `NOT RUN`), owner layer, test/environment, input dependencies, affected paths, next action, and review decision. Do not say “all tests pass,” “production-ready,” or “fully verified” beyond the exact checks observed.
