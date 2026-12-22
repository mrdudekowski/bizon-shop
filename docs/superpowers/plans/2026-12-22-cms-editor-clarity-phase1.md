# CMS Editor Clarity Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the shared editor navigation and save state understandable on narrow screens without changing save, review, or publication operations.

**Architecture:** Keep `documentTabs` as the single source for section selection and blockers. Add a mobile section selector to `BlockNav` while retaining desktop tabs and their keyboard semantics. Render one primary state in `DocumentReviewFooter`; move supporting metadata and blocker links to a disclosure above the action row on mobile.

**Tech Stack:** Next.js 15, React 19, CSS Modules/global CSS, Vitest and Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-22-cms-design-audit.md`, этап 1.

## Global Constraints

- No data, publish, role, or API contract changes.
- Preserve existing unsaved warning and blocker links.
- No write tests against the connected backend; UI tests use mocked client state.
- Mobile target: 320 and 390 CSS px; no page-level horizontal overflow.

## Review Focus

- A blocker in a hidden section must remain discoverable and focusable.
- Review state must never be labeled as publicly visible.
- A failed save must remain visible and announced.
- A long section name must fit without overlapping the bottom bar.
- Keyboard users must reach every section and the save action.

---

### Task 1: Mobile section selector

**Files:** Modify `src/admin/ui/DocumentUI.tsx`, `src/app/globals.css`. Test `src/admin/ui/DocumentUI.mobile.test.tsx`.

**Interfaces:** Consumes `useDocumentTabs()` and `activateDocumentTab(id)`. Produces a labeled select for mobile, sharing state with desktop tabs.

- [x] Write a test that registers three sections, selects the third, and confirms the active tab and visible panel change; confirm a blocker count appears in the option label.
- [x] Run the test and confirm it fails before implementation.
- [x] Add the select and CSS, keeping the existing tablist on desktop and preserving URL `tab` behavior.
- [x] Run the focused test and typecheck. Mobile width check remains blocked by the stale local server bundle.

### Task 2: Compact editor state and actions

**Files:** Modify `src/admin/ui/DocumentReviewFooter.tsx`, `src/admin/ui/DocumentUI.tsx`, `src/app/globals.css`. Test `src/admin/ui/DocumentReviewFooter.ui.test.tsx`.

**Interfaces:** Footer receives existing props unchanged. It derives one primary state from `dirty`, `saving`, `message`, review packs, and blockers; supporting feedback remains accessible in a disclosure. `DocumentActions` still receives actions and feedback but renders a compact mobile layout.

- [x] Add tests for dirty, saved, pending review and failed save copy, plus visible blocker access.
- [x] Run the tests and confirm at least one new assertion fails before implementation.
- [x] Implement primary state, supporting details and compact CSS without changing callbacks or backend operations.
- [x] Run focused tests, typecheck, and lint. Browser inspection later used a separate server for this checkout on port 3002 because port 3001 belonged to another worktree. At 320/390 px the editor section selector and compact action bar were visible without horizontal overflow.

### Task 3: Verification and record

**Files:** Update this plan's checkboxes and the specification's implementation note.

- [x] Run the relevant editor tests with bounded Vitest workers: 14/14 passed. The previous full suite had one reproducible `PageHeroImageFields` pointer-position failure outside the touched logic.
- [x] Verify `git diff --check` and inspect the diff for changes outside the approved UI scope.
- [x] Record visual check: `localhost:3002` served this checkout. The mobile action disclosure was checked closed and open; opening initially exposed a width defect, which was corrected and rechecked at 390 px. The backend API was unavailable to this server, so the populated editor and public-site result were not checked.
