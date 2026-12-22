# Video poster crossfade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the generated first-frame poster visible until hero video playback starts, then crossfade to video.

**Architecture:** Track playback state in `BackgroundVideo.tsx`. Keep both poster and video layers mounted while active and animate their opacity in the component CSS. Existing media extraction and CMS fallback stay as they are.

**Tech Stack:** React, TypeScript, CSS Modules, Next.js.

**Spec:** `docs/superpowers/specs/2026-12-22-video-poster-crossfade-design.md`

## Global Constraints

- Keep the first-frame poster visible during loading and on error.
- Use a 350 ms opacity crossfade after the `playing` event.
- Preserve existing reduced-motion and no-video fallback behavior.
- Do not modify CMS or backend data contracts.

## Review Focus

- Autoplay starts after poster is visible: crossfade begins only on `playing`.
- Playback errors: restore poster and avoid exposing a blank layer.
- Video source reloads: reset to poster while the new source loads.
- No configured video: hero's existing CMS image path remains unaffected.
- Reduced-motion preference: video remains disabled and poster remains visible.

---

### Task 1: Crossfade first-frame poster and hero video

**Files:**
- Modify: `src/components/content/BackgroundVideo.tsx`
- Modify: `src/components/content/BackgroundVideo.module.css`
- Test: `src/components/content/BackgroundVideo.test.tsx`

**Interfaces:**
- Consumes: `video.posterUrl`, existing video source URLs and focal/scale data.
- Produces: poster-first loading, playing-triggered 350 ms crossfade, poster fallback on error.

- [x] Add playback state that resets on `loadstart`, becomes true on `playing`, and returns to false on `error`.
- [x] Add complementary poster/video opacity states with a 350 ms transition.
- [x] Assert that the first-frame poster stays mounted and visible before playback and after load or playback failure.
- [x] Run focused test, typecheck, lint, and `git diff --check`.
- [x] Review the final diff; only the component, CSS, focused test, spec, and plan are changed.
