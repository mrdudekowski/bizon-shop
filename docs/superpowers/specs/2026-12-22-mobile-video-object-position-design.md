# Mobile video framing design

## Intent

Make mobile video framing behave like a cover crop. The source video keeps its original aspect ratio; the editor chooses the visible part by dragging its position and may zoom in.

## Goals and constraints

- Mobile default scale is 100%, so the video covers the preview and public container without shrinking inside it.
- Mobile scale range is 100–300%; drag continues to edit the mobile focal position.
- Desktop and tablet keep their current 25–300% scale range.
- New uploads and gallery selections start at 100% on all viewports.
- Existing mobile scales below 100% are treated as 100% in CMS preview, backend writes, and public rendering.
- Do not crop or re-encode video to a mobile aspect ratio. Keep existing aspect-preserving 1080p/720p renditions.
- No database migration is needed; normalize at the CMS, write, and render boundaries.

## Approaches

- **Mobile cover plus position and zoom (chosen by the user):** set a 100% floor and preserve drag positioning; optional zoom remains available from 100–300%. It fills the frame and lets the editor select the crop.
- **Keep 25–300% and only change the default:** old or future sub-100% settings can still shrink the tire and expose the preview background.
- **Pre-crop mobile renditions:** would create separate media files and discard original frame content; it is unnecessary because CSS `object-fit: cover` and `object-position` already provide the desired crop.

## Implementation boundary

Update the video placement editor, backend video placement write normalization, and public video scale normalization. Keep focal coordinates and source rendition generation unchanged. Desktop and tablet contracts stay unchanged.

## Acceptance

A portrait source in a wider mobile frame fills the frame at the 100% default; the editor can drag the visible area and zoom up to 300%; a legacy mobile scale such as 0.42 renders and saves as 1; desktop/tablet behavior remains unchanged.
