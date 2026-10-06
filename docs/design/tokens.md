# Design tokens

Phase 1 establishes a provisional token set for the web app. The single source of truth is [`apps/web/src/app/globals.css`](../../apps/web/src/app/globals.css), under Tailwind v4 `@theme`; component files should use these tokens rather than literal color values. A later Canva brand pass can replace illustration assets and adjust these values centrally.

| Token            | Value / use                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------------- |
| Display font     | Nunito, loaded with `next/font/google`, for headings and display labels                     |
| Body font        | Inter, loaded with `next/font/google`, for paragraph and interface text                     |
| Base background  | Cream `#FFFBF5`; paper surfaces are white                                                   |
| Ink / muted text | `#1F2933` / `#5B6472`                                                                       |
| Primary button   | Ink `#1F2933` with cream foreground `#FFFBF5`                                               |
| Radii            | Control 12 px, panel 16 px, card 24 px                                                      |
| Physics 1        | Teal `#0F9D8F`; surface tint `#E7F5F2`                                                      |
| Biology          | Green `#3E9B4F`; surface tint `#ECF6ED`                                                     |
| Calculus BC      | Indigo `#4F5BD5`; surface tint `#EDEEFF`                                                    |
| Psychology       | Coral `#E8705F`; surface tint `#FCEDEA`                                                     |
| Learning states  | Calm green for success and amber for “not yet”; never use red to describe learning progress |
| Shadows          | Soft, low-opacity card and floating-panel shadows                                           |
| Focus            | Three-pixel visible outline using the active course accent                                  |
| Buttons          | `primary`, `secondary`, `quiet`, and `danger` variants from `components/ui/button.tsx`      |

Course accent and tint aliases (`--course-<slug>` and `--course-<slug>-tint`) are declared beside the theme tokens. Apply `.course-<slug>` to a route container to set its accent context. Keep text on accent tints in ink or muted colors to preserve contrast.

Framer Motion is limited to card hover lift and progress-ring fill. Both use the `usePrefersReducedMotion` media-query subscription, and CSS removes transitions and smooth scrolling under `prefers-reduced-motion: reduce`.

## Banned visual patterns

Owner instruction, 2026-10-02 (decision #13). These are not house style to apply
with judgement; they are not to appear at all. Each is something the codebase
already avoids, so this section exists to keep it that way and to stop a later
pass from reintroducing it.

**Colour and surface**

- Purple-to-blue gradients, and gradient-filled hero text. Course accents are
  flat tokens: teal, green, indigo, coral.
- Glass-morphism cards: no `backdrop-blur` over translucent fills. Use the paper
  surface with a border and a soft shadow. (The sticky app header is the one
  existing `backdrop-blur`; it is a fixed nav bar, not a card.)
- Low-contrast dark mode. AYC ships light-only. If dark mode is ever added it
  must meet contrast on its own terms, not by dimming the light palette.
- Grain or noise texture overlays.

**Type**

- One display font sprayed everywhere. Nunito is for headings and display labels
  only; Inter is the body and interface font. Do not set headings in Inter.
- Serifed headlines, serifed accent words, or any unintentional serif slipping
  in through a fallback stack. Both font stacks end in `sans-serif`.
- Letter-spaced body text. `tracking-tight` on large headings is fine; wide
  tracking on running text is not.
- Emojis in headings.

**Layout and components**

- Decorative badges or eyebrows above headlines. Factual locators such as
  `Topic 3.4` may appear in sentence case without uppercase or wide tracking.
- Three icon boxes in a row.
- Lucide icons everywhere. `lucide-react` is not currently a dependency and
  should not become one for decoration.
- Untouchable "snake" components, i.e. wrapping a block in a decorative element
  whose only purpose is the shape.
- Inconsistent spacing. Use the scale below; do not invent values per component.

**Motion and copy**

- Sections fading in as the user scrolls, and any cursor-following line or effect.
- Buttons that fade on hover. Hover changes colour or elevation, never opacity
  toward invisible.
- En dashes as a stylistic tic in prose. Use a plain hyphen or rewrite.
- Generic buzzwords. Say the specific thing: "No video picked yet", not
  "Content coming soon".

## Spacing scale

Use Tailwind's built-in spacing steps (including `1`, `2`, `3`, `4`, `5`, `6`,
`8`, `10`, and `12`); do not use arbitrary spacing values. Common layout rhythm
uses `gap-2`, `gap-3`, `gap-4`, `gap-6`, and `gap-8`, with `mb-6` between a
heading and its content and `mb-8` between page sections. Use `min-h-11` for
interactive rows and `min-h-12` for primary actions. `min-h-[70vh]` is reserved
for the app's main content area. Radii come from the tokens above.
