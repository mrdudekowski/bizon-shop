# Video poster crossfade design

## Intent

When a published hero video loads, show its generated first-frame poster until playback actually starts, then crossfade to the moving video. This removes a sudden image change while keeping a usable visual fallback.

## Goals and constraints

- The poster remains visible during initial loading and if playback fails.
- After the browser emits `playing`, fade the video in and the poster out over 350 ms.
- On a new video load or playback error, restore the poster.
- Keep the generated poster as the video element's native `poster` and preserve the CMS hero image fallback when no video is published.
- Do not change reduced-motion behavior, video loading policy, or CMS data.

## Approaches

- **Crossfade first-frame poster to video (chosen):** use the existing generated first-frame poster as the stable base and fade layers after playback starts. It keeps visual continuity and existing failure fallback.
- **Hide the poster on `canplay`:** simpler, but `canplay` can arrive before playback starts, leaving a gap if autoplay is blocked.
- **Replace the CMS hero image with the video poster in saved content:** duplicates media state and risks losing the original image used when video is removed.

## Implementation boundary

Change only the public `BackgroundVideo` component and its CSS. The backend already creates `poster.webp` from the first source frame; CMS publication already sends its URL as `posterUrl`.

## Acceptance

The poster stays visible until `playing`; video and poster crossfade over 350 ms; an error returns to the poster; a page without a configured video continues using its CMS image.
