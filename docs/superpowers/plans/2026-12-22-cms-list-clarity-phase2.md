# CMS List Clarity Phase 2

**Goal:** Reduce scanning effort in publications, requests and media while preserving explicit publication, status and deletion controls.

**Spec:** `docs/superpowers/specs/2026-12-22-cms-design-audit.md`, этап 2.

## Constraints

- UI and local filtering only. No API, permission, publication or data changes.
- Destructive operations retain text and the existing confirmation step.
- List load failures must not look like empty data.
- Existing edited and untracked files outside this scope remain untouched.

## Work and evidence

- [x] Publications: add «Требует решения», «Черновики», «История» presets; default to items needing attention. Put draft restoration in a secondary menu, leaving publication explicit. Existing bulk confirmation remains.
- [x] Requests: retain name, source, time, phone and status in the row; add «Новые / В работе / Все» presets; place form answers, attachments, order items and email diagnostics in a disclosure. Telegram delivery state remains accessible in the row. Preserve status update and retry callbacks.
- [x] Media: expose search and type by default; move cascading usage filters and sort to a disclosure with a reset action. Collapse per-file placements and deletion history. Preserve detach/delete confirmations.
- [x] Distinguish initial media or request load failure from a genuinely empty list.
- [x] Run focused component tests for these screens and regressions. Final bounded suite: 310/310 passed across 58 files. Typecheck passed, lint exited with zero errors and 28 existing warnings. Static production build passed.
- [x] Inspect the current checkout at 320 and 390 CSS px through a separate dev server on port 3002. The page had no horizontal overflow with closed controls. Opening the mobile action menu exposed a width overflow; the popup width was corrected and the 390 px check showed `scrollWidth === clientWidth`. At 320 px a further inset adjustment was made after finding a 2 px clipped edge; final inset not remeasured.

## Limits and next checks

- The separate server used the published snapshot because its configured API was unavailable. Populated publication, request and media rows were verified with component fixtures, not a live backend.
- Keyboard order, 200% zoom, actual mobile devices and the complete CMS → backend → public publication path remain unverified.
- The final 320 px inset adjustment to the mobile action popup was made after its 390 px overflow check; the production build and full suite passed, but that last inset was not measured again in browser.
