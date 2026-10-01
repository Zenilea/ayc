# Design tokens

Phase 1 establishes a provisional token set for the web app. The single source of truth is [`apps/web/src/app/globals.css`](../../apps/web/src/app/globals.css), under Tailwind v4 `@theme`; component files should use these tokens rather than literal color values. A later Canva brand pass can replace illustration assets and adjust these values centrally.

| Token | Value / use |
| --- | --- |
| Display font | Nunito, loaded with `next/font/google`, for headings and display labels |
| Body font | Inter, loaded with `next/font/google`, for paragraph and interface text |
| Base background | Cream `#FFFBF5`; paper surfaces are white |
| Ink / muted text | `#1F2933` / `#5B6472` |
| Primary button | Ink `#1F2933` with cream foreground `#FFFBF5` |
| Radii | Control 12 px, panel 16 px, card 24 px |
| Physics 1 | Teal `#0F9D8F`; surface tint `#E7F5F2` |
| Biology | Green `#3E9B4F`; surface tint `#ECF6ED` |
| Calculus BC | Indigo `#4F5BD5`; surface tint `#EDEEFF` |
| Psychology | Coral `#E8705F`; surface tint `#FCEDEA` |
| Learning states | Calm green for success and amber for “not yet”; never use red to describe learning progress |
| Shadows | Soft, low-opacity card and floating-panel shadows |
| Focus | Three-pixel visible outline using the active course accent |

Course accent and tint aliases (`--course-<slug>` and `--course-<slug>-tint`) are declared beside the theme tokens. Apply `.course-<slug>` to a route container to set its accent context. Keep text on accent tints in ink or muted colors to preserve contrast.

Framer Motion is limited to card hover lift and progress-ring fill. Both use the `usePrefersReducedMotion` media-query subscription, and CSS removes transitions and smooth scrolling under `prefers-reduced-motion: reduce`.
