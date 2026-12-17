# CMS Page Hero Image Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` or `superpowers:subagent-driven-development` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the CMS hero image editor show the actual public image frame at responsive reference viewports, support direct image dragging and focal settings per device, and clear a page's image slot safely.

**Architecture:** Define a versioned page-hero media contract consumed by the public app and mirrored by the CMS. The public layout mapping and CMS preview geometry must conform to that contract, with CI comparing the contract files on the `main-app` and `frontend-cms-push` branches. One CMS page-hero field will replace the separate hero interactions in `TextPageCanvas` and `StubFields`, while reusing current upload, media selection, alt-text, and draft-save behavior.

**Tech Stack:** Next.js 15, React 19, TypeScript, CSS Modules, Vitest/Testing Library, Playwright.

**Spec:** [2026-11-19-cms-page-hero-image-preview-design.md](../specs/2026-11-19-cms-page-hero-image-preview-design.md)

## Global Constraints

- Preview only the image frame; do not add title, breadcrumb, or page-copy preview.
- Preserve public `object-fit: cover` and the stored `focalX`, `focalY`, and `focalByViewport` data contract.
- Match public layout breakpoints: 767/768 px, 900/901 px, and 1279/1280 px; banner height uses `min(56vh, 100svh)` with a 16rem minimum.
- Preserve existing page URLs, page content, publication flow, and media-library assets.
- Clearing a slot changes the page draft only; it must not delete the underlying media asset.
- Keep the new behavior scoped to page hero images. Do not migrate product, gallery, or other photo previews in this change.
- Treat `frontend-cms` and the public app as independent Git roots. Do not depend on relative source imports between them.
- Do not commit, push, publish, or alter production content as part of implementation unless separately requested.

## Review Focus

- Banner height varies with viewport height, not only width; pin behavior with desktop, tablet, and mobile viewport width/height pairs.
- `aside` frame width changes at the 900 px layout breakpoint; test both sides of the breakpoint using the public container and column geometry.
- Legacy placements may have no `focalByViewport`; switching viewports must preserve the `focalX`/`focalY` fallback and editing one device must not change the other two.
- Dragging must move the rendered image in the expected direction under `object-fit: cover`; test portrait and landscape assets and the no-overflow axis.
- Clearing must remove the draft placement while leaving the media asset available in the library; verify save and reload.

---

### Task 1: Define the versioned public hero media contract

**Repository:** public app (`main-app` branch)

**Files:**
- Create: `src/lib/content/pageHeroMediaContract.json`
- Create: `src/lib/content/pageHeroMediaContract.ts`
- Create: `src/lib/content/pageHeroMediaContract.test.ts`
- Modify: `src/components/content/ServicePage.tsx`
- Modify: `src/components/content/PageHero.module.css` only where needed to bind existing breakpoints/sizing to the contract

**Interfaces:**
- Produce `pageHeroLayoutForPage(pageKey: string): "banner" | "aside"`; unknown valid page keys default to `aside`, matching current `PageHero` behavior.
- Produce `PAGE_HERO_MEDIA_CONTRACT` with `version`, banner page keys, viewport breakpoints, banner sizing rules, aside sizing rules, and reference viewport profiles: mobile `390×844`, tablet `768×1024`, desktop `1440×1000` CSS pixels. These match the public Playwright project dimensions.

- [ ] Write `pageHeroMediaContract.test.ts` cases for every current banner key (`branding`, `become-a-supplier`, `shop-become-a-supplier`, `delivery`, `shop-delivery`, `payment`, `shop-payment`, `warranty`, `shop-warranty`) and an aside/default key.
- [ ] Run `npm test -- --run src/lib/content/pageHeroMediaContract.test.ts`; confirm it fails because the contract does not exist yet.
- [ ] Add the JSON contract and typed helper; move `BANNER_MEDIA_PAGE_KEYS` out of `ServicePage.tsx` and use `pageHeroLayoutForPage` there.
- [ ] Add focused `PageHero.test.ts` assertions that the resolved layout and responsive focal CSS are applied for banner and aside modes, retaining the existing legacy-focal assertion.
- [ ] Run `npm test -- --run src/lib/content/pageHeroMediaContract.test.ts src/components/content/PageHero.test.ts`; expect all focused tests to pass.

### Task 2: Mirror the contract and implement CMS preview geometry

**Repository:** CMS (`frontend-cms-push` branch)

**Files:**
- Create: `src/admin/pages/pageHeroMediaContract.json` (byte-for-byte copy of the public contract JSON)
- Create: `src/admin/pages/pageHeroPreviewGeometry.ts`
- Create: `src/admin/pages/pageHeroPreviewGeometry.test.ts`
- Create: `scripts/checkPageHeroMediaContract.mjs`
- Modify: `src/admin/pages/pageImageFrame.ts`
- Modify: `src/admin/pages/pageImageFrame.module.css`

**Interfaces:**
- Produce `pageHeroPreviewGeometry(input: { pageKey: string; viewportWidth: number; viewportHeight: number; pageContainerWidth?: number }): { layout: "banner" | "aside"; width: number; height: number }`.
- Produce `pageHeroReferenceViewport(viewport: "desktop" | "tablet" | "mobile"): { width: number; height: number }` using exactly mobile `390×844`, tablet `768×1024`, and desktop `1440×1000` CSS pixels.
- `width`/`height` represent the public CSS media box in CSS pixels before the editor scales the stage to fit.

- [ ] Add tests for both layouts and reference viewports, including width breakpoints 767/768, 900/901, 1279/1280 and at least two viewport heights for banner mode.
- [ ] Add tests for the `aside` grid-column width and min-height clamp, including a supplied `pageContainerWidth` and the mobile full-width media case.
- [ ] Run `npm test -- --run src/admin/pages/pageHeroPreviewGeometry.test.ts`; confirm the geometry helper is missing.
- [ ] Implement the geometry helper from the mirrored contract and replace the fixed `page-hero` ratio with a measured frame; scale the outer stage only, preserving inner frame dimensions and ratio.
- [ ] Implement `scripts/checkPageHeroMediaContract.mjs` to compare the CMS contract with `git show origin/main-app:src/lib/content/pageHeroMediaContract.json`; fail on missing branch/path, version mismatch, or byte mismatch.
- [ ] Run `git fetch origin main-app --depth=1` and `node scripts/checkPageHeroMediaContract.mjs`; expect the two contract files to match before continuing.
- [ ] Run `npm test -- --run src/admin/pages/pageHeroPreviewGeometry.test.ts src/admin/pages/pageImageFrame.test.ts`; expect all focused tests to pass.

### Task 3: Support direct image movement in the page image editor

**Repository:** CMS (`frontend-cms-push` branch)

**Files:**
- Create: `src/admin/pages/pageHeroImageDrag.ts`
- Create: `src/admin/pages/pageHeroImageDrag.test.ts`
- Modify: `src/admin/media/PlacementFields.tsx`
- Modify: `src/admin/media/PlacementFields.module.css`
- Modify: `src/admin/media/PlacementFields.ui.test.tsx`

**Interfaces:**
- Produce `pageHeroImageDragPosition(input: { current: { x: number; y: number }; deltaX: number; deltaY: number; frameWidth: number; frameHeight: number; naturalWidth: number; naturalHeight: number }): { x: number; y: number }`.
- Add optional page-hero preview inputs to `PlacementFields` without changing product/tire/wheel/file-editor defaults.

- [ ] Test dragging on each overflowing axis using the `object-fit: cover` rendered image dimensions; assert dragging the image right/down changes the CSS object-position so the rendered image follows the pointer, with values clamped to `[0, 1]`.
- [ ] Test an axis with no overflow leaves that axis unchanged and zero-sized/invalid image dimensions return the current normalized position.
- [ ] Run `npm test -- --run src/admin/pages/pageHeroImageDrag.test.ts`; confirm it fails before the helper is implemented.
- [ ] Add pointer-captured direct image dragging in `PlacementFields` for page hero only; call `setFocalPoint(value, activeViewport, nextPosition)` and rerender immediately.
- [ ] Keep keyboard arrows and accessible instructions on the preview; retain the existing focal-point interaction for non-hero frame fields unless they are already configured for direct dragging.
- [ ] Add UI tests proving the preview changes on pointer movement, device switching selects the corresponding saved focal value, and legacy fallback is retained.
- [ ] Run `npm test -- --run src/admin/pages/pageHeroImageDrag.test.ts src/admin/media/PlacementFields.ui.test.tsx`; expect all focused tests to pass.

### Task 4: Use one hero image field across both page editor branches

**Repository:** CMS (`frontend-cms-push` branch)

**Files:**
- Create: `src/admin/pages/PageHeroImageFields.tsx`
- Create: `src/admin/pages/PageHeroImageFields.ui.test.tsx`
- Modify: `src/admin/pages/PageEditor.tsx`
- Modify: `src/admin/pages/TextPageCanvas.tsx`
- Modify: `src/admin/pages/PageEditor.ui.test.tsx`
- Modify: `src/admin/pages/TextPageCanvas.module.css` only to remove obsolete hero-slot/dialog styling

**Interfaces:**
- `PageHeroImageFields` props: `{ pageKey: string; value: ImagePlacement | null | undefined; onChange(value: ImagePlacement | undefined): void; label?: string }`.
- The wrapper resolves layout/geometry from the contract and delegates upload, gallery selection, alt text, clear, and focal edits to the shared `PlacementFields` behavior.

- [ ] Add UI tests for empty slot, selected image, upload/select, image drag, alt text, viewport switching, and clear.
- [ ] Add a clear test asserting `onChange(undefined)` and no asset deletion/replacement API call.
- [ ] Run `npm test -- --run src/admin/pages/PageHeroImageFields.ui.test.tsx`; confirm the component is absent.
- [ ] Replace the `StubFields` page-hero `PlacementFields` instance with `PageHeroImageFields`, passing `draft.id` as `pageKey` and preserving the page draft's null/undefined serialization behavior.
- [ ] Replace only the hero `ImageSlot` in `TextPageCanvas` with `PageHeroImageFields`; keep the proof image slot and its behavior out of scope.
- [ ] Add integration assertions for a `TextPageCanvas` page (e.g. `delivery`) and a non-canvas page that the same page-hero control is rendered and saves the same placement data.
- [ ] Run `npm test -- --run src/admin/pages/PageHeroImageFields.ui.test.tsx src/admin/pages/PageEditor.ui.test.tsx`; expect all focused tests to pass.

### Task 5: Add save/reload and responsive browser verification

**Repository:** combined Bizon workspace and both branch CI workflows

**Files:**
- Create: `e2e/cms-media/page-hero-image-preview.spec.ts`
- Create: `e2e/page-hero-media-geometry.spec.ts`
- Modify: `playwright.cms-media.config.ts` only if the isolated E2E setup needs a public static preview server
- Create or modify: `../.github/workflows/page-hero-contract-parity.yml` in the public `main-app` Git root
- Modify: `.github/workflows/ci.yml` in the CMS Git root to fetch and verify the public contract before lint/typecheck/test/build

- [ ] Add an isolated E2E scenario that opens a CMS page, selects an image, sets distinct focal positions for mobile/tablet/desktop, saves the draft, reloads it, and verifies all three positions persist.
- [ ] In the same isolated E2E scope, clear the hero slot, save/reload, verify the slot is empty, and verify the library asset remains available.
- [ ] Add CMS browser checks for banner and aside frame bounds at the contract's reference viewport sizes. Compare `getBoundingClientRect()` values against `pageHeroPreviewGeometry`; assert the stage scale does not change the frame ratio.
- [ ] Add public browser checks in `e2e/page-hero-media-geometry.spec.ts` that capture the public `PageHero` media bounds and active focal CSS at matching reference sizes; assert the measured bounds conform to the contract.
- [ ] Include the 767/768, 900/901, and 1279/1280 boundary sizes, plus a short and tall desktop viewport to verify `vh`/`svh` behavior.
- [ ] Add CI parity validation that checks the contract JSON files have identical bytes and version on both branches; fail the build with the differing paths and versions.
- [ ] Run the focused isolated CMS browser test with `npm run test:e2e:cms-media -- e2e/cms-media/page-hero-image-preview.spec.ts`; expect the draft save/reload and clear scenarios to pass against the test database only.
- [ ] Run `npm run test:e2e -- e2e/page-hero-media-geometry.spec.ts` from the public app root; expect public frame geometry and focal breakpoints to match the contract.

### Task 6: Run scoped regression checks and document follow-up

**Files:**
- Modify: `docs/superpowers/specs/2026-11-19-cms-page-hero-image-preview-design.md` only if implementation reveals a verified contract correction
- Create: `docs/superpowers/plans/2026-11-19-cms-other-photo-previews-follow-up.md` after this hero feature passes QA

- [ ] Run CMS `npm run lint`, `npm run typecheck`, and `npm test`.
- [ ] Run public app `npm run lint`, `npm run typecheck`, `npm test`, and the targeted PageHero E2E test.
- [ ] Review the final diff for unintended changes to other `PlacementFields` consumers, `TextPageCanvas` proof images, product photos, publication API payloads, and media deletion behavior.
- [ ] Record exact commands/results, viewport dimensions, browser, and any blocked checks in the implementation report; do not label unrun checks as passing.
- [ ] Only after the hero feature and its responsive browser checks pass, inventory other CMS image upload/preview fields and create a separate follow-up proposal. Do not migrate those fields in this plan.
