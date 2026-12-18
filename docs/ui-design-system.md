# UI design system

A WhatsApp-inspired visual language for this independent tool. No WhatsApp
logo, artwork or font is used, and the interface does not imply endorsement.
Shared tokens and controls live in `src/index.css`, `src/components/ui.tsx` and
`src/components/icons.tsx`. The public website uses `src/home.css`. Its container
queries measure the available pane, so an open session rail can reduce the space
without hiding the menu. The reader keeps its own theme and type scale.

## Website and first import

The cream background, ink heading, pale green hero and bright primary button introduce the file picker. The title starts near 40 px on phones and reaches 80 px in wide layouts. The dark hover fill has a white label. The local SVG shows a file opening into a conversation without sample message text. The layout contains no sample chats. Reduced motion removes the entrance animation and drag movement.

On phones, the navigation sheet contains export instructions, privacy, storage and the local source download. Escape restores focus. The guide button moves focus to the instructions. The batch list renders no message snippets until requested. Reopening it resets that choice. The Cancel action stays in the import header. The saved file and the origin-wide storage estimate have separate labels.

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

## Colour rules (the consistency contract)

1. **Fills are WhatsApp Green.** Primary buttons, switches, progress, active
   markers and badges all use `--action` with `--on-action` labels.
2. **Text, borders and focus use `--brand`** (the text-safe deep green).
3. **Selected/quiet states use `--brand-soft`** with `--brand-ink` text.
4. Status colours (`--ok/--warn/--danger/--info`) appear only for status.
5. Colours come from tokens. The only raw values left are sender-avatar accents
   (so group members stay distinguishable), the white print-preview paper and
   the always-dark media viewer, which uses `--band-ink`/`--band-ink-2`.

## Typography

Figtree (variable, SIL OFL) bundled from `@fontsource-variable/figtree`: the
closest practical open font to the geometric grotesque on the reference site.
Google Fonts' CDN is **not** used; a request to a font service would break the
"no network calls" promise, the Playwright network contract and `verify:dist`.
Latin glyphs come from the bundle; other scripts use the system fallback.

| Step | Size | Use |
| --- | --- | --- |
| `xs` | 12px | meta, captions, tags |
| `sm` | 14px | UI text, buttons, labels |
| `base` | 16px | body, card titles |
| `lg` | 20px | lede, screen titles |
| display / title | `clamp()` via `.display`, `.title` | hero and band headings |

Chat text is 15px (`--fs-chat`). Headings are weight 500 with tight tracking
(like the reference); emphasis is weight 600; nothing heavier is used.
Icon sizes: 12, 16, 20, 24, 32.

## Layout rhythm

Every page section is a `.band` containing a `.wrap` (max 1120px, 20px gutter,
`--band-y` vertical padding). Bands alternate canvas (`--bg`), deep teal
(`.band-dark`) and mint (`.band-mint`, rounded 40px). Cards are
`p-5 sm:p-6` (compact panels `p-4`), radius `--radius-lg`.

## Shape and motion

Radii: `--radius-sm` 10, `--radius` 14, `--radius-lg` 24, `--radius-pill`.
Buttons, chips, nav items and icon buttons are pills.
Motion tokens: `--dur-fast` 120ms, `--dur-base` 200ms, `--dur-slow` 320ms,
`--ease-out`, `--ease-in-out`. Motion is CSS-only (no animation library):
state transitions, dialog/toast entrance, reveal-on-scroll, a hover lift guarded
by `@media (hover: hover)`. The `prefers-reduced-motion` block at the end of
`index.css` collapses animation and transition durations.

## Enforcement

`tests/unit/design-consistency.test.ts` fails when source introduces a font
size outside the scale, an icon size outside the scale, `font-bold`, a hex
colour in a class, a `--brand` fill, or a non-standard container width.
`tests/unit/accessibility.test.tsx` checks contrast for every token pairing.

## Icons

Font Awesome Free, solid family, through `@fortawesome/react-fontawesome`.
`src/components/icons.tsx` keeps the original `IconX` export names, so screens
are unchanged. Icons are decorative (`aria-hidden`); icon-only buttons carry
`aria-label`. FA's stylesheet is imported and runtime injection disabled.

## Components

`.btn` (+ `-primary`, `-dark`, `-outline`, `-ghost`, `-danger`, sizes),
`.icon-btn`, `.chip`, `.tag`, `.input/.select/.textarea` (custom chevron,
hover/focus/disabled/invalid states), `.switch`, `.card`, `.panel`,
`.nav-item`, `.tab-item`, `.toast`, `.dropzone`, `.lift`, `.band*`, `.wrap`,
`.link-more`, bubbles and chips for the reader. Dialogs (`Sheet`) keep `role="dialog"`, `aria-modal`, Escape and
focus handling.

Known limit: the open list of a native `<select>` is drawn by the operating
system; only its closed control is custom-styled. Replacing it with a custom
listbox would change keyboard and test behaviour, so it was not done.
