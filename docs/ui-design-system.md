# UI design system

A WhatsApp-inspired visual language for this independent tool. No WhatsApp
logo, artwork or font is used, and the interface does not imply endorsement.
All design lives in `src/index.css` (tokens + component classes),
`src/components/ui.tsx`, `src/components/icons.tsx` and the screens. `src/core`
and `src/store.ts` are not touched by the redesign.

## Palette and roles

| Token | Value | Role |
| --- | --- | --- |
| `--action` | `#25D366` | Primary button fill, progress fill, key indicators. Always paired with `--on-action`. |
| `--on-action` | `#111B21` | Label colour on green fills (about 9:1). |
| `--brand` | `#00785F` light / `#25D366` dark | **Text-safe** brand colour: links, active text, focus ring, switch on-state. |
| `--brand-soft` | `#E6FFDA` light | Selected surfaces, chips, outgoing bubble (light). |
| `--bg` | `#FCF5EB` light / `#111B21` dark | Page canvas. |
| `--surface` | `#FFFFFF` / `#182229` | Cards, inputs, dialogs. |
| `--text` | `#1C1E21` / `#E9EDEF` | Primary text. |

Added supporting tokens (not in the brief): `--brand-deep`, `--brand-ink`,
`--action-hover/press`, `--surface-2`, `--bg-tint`, `--line`, `--line-strong`,
`--text-2`, `--text-3`, status pairs `--ok/--warn/--danger/--info` with `-soft`
surfaces, `--scrim`. Reason: `#25D366` is about 1.9:1 on white, so it cannot be
text or sit behind a white label; the extra tokens keep every pairing at WCAG AA.
`tests/unit/accessibility.test.tsx` computes these pairings from the CSS in
light, dark and both "modern" appearance variants.

## Typography

Figtree (variable, SIL OFL) bundled from `@fontsource-variable/figtree`. It is
the closest practical open font to the geometric, friendly grotesque on the
reference site. Google Fonts' CDN is **not** used: a request to a font service
would break the app's "no network calls" promise, the Playwright network
contract and `verify:dist`. Scale tokens: `--fs-2xs` to `--fs-2xl`; weights
400/500/600/700 only. Latin glyphs come from the bundle; other scripts use the
system fallback stack.

## Shape and motion

Radii: `--radius-sm` 10, `--radius` 14, `--radius-lg` 24, `--radius-pill`.
Buttons, chips, nav items and icon buttons are pills.
Motion tokens: `--dur-fast` 120ms, `--dur-base` 200ms, `--dur-slow` 320ms,
`--ease-out`, `--ease-in-out`. Motion is CSS-only (no animation library was
added): state transitions, dialog/toast entrance, reveal-on-scroll, a hover lift
guarded by `@media (hover: hover)`. Progress animates only from real progress
values; the indeterminate bar is shown only when a stage has no measurable
total. The `prefers-reduced-motion` block at the end of `index.css` collapses
all animation and transition durations.

## Icons

Font Awesome Free, solid family, through `@fortawesome/react-fontawesome`.
`src/components/icons.tsx` keeps the original `IconX` export names, so screens
are unchanged. Icons are decorative (`aria-hidden`); icon-only buttons carry
`aria-label`. FA's stylesheet is imported and runtime injection disabled.

## Components

`.btn` (+ `-primary`, `-dark`, `-outline`, `-ghost`, `-danger`, sizes),
`.icon-btn`, `.chip`, `.tag`, `.input/.select/.textarea` (custom chevron,
hover/focus/disabled/invalid states), `.switch`, `.card`, `.panel`,
`.nav-item`, `.tab-item`, `.toast`, `.dropzone`, `.lift`, bubbles and chips for
the reader. Dialogs (`Sheet`) keep `role="dialog"`, `aria-modal`, Escape and
focus handling.

Known limit: the open list of a native `<select>` is drawn by the operating
system; only its closed control is custom-styled. Replacing it with a custom
listbox would change keyboard and test behaviour, so it was not done.
