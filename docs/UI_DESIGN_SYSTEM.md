# UI design system

A WhatsApp-inspired visual language for this independent tool. No WhatsApp
logo, artwork or font is used, and the interface does not imply endorsement.
Shared tokens and controls live in `src/index.css`, `src/components/ui.tsx` and
`src/components/icons.tsx`. The public website uses `src/home.css`. Its container
queries measure the available space. Only the chat reader shows the session rail. The reader keeps its own theme and type scale.

## Website and first import

The cream background, ink heading, pale green hero and bright primary button introduce the file picker. The title starts near 40 px on phones and reaches 80 px in wide layouts. The dark hover fill has a white label. The local SVG shows a file opening into a conversation without sample message text. The layout contains no sample chats. Reduced motion removes the entrance animation and drag movement.

On phones, the navigation sheet contains the feature tour, export instructions, privacy, storage, FAQ and settings. Escape restores focus. The guide button moves focus to the instructions. The batch list renders no message snippets until requested. Reopening it resets that choice. The Cancel action stays in the import header. The saved file and the origin-wide storage estimate have separate labels.

The header stays pinned at the top of the scrolling home view. It is a sibling of the hero, so the hero's height cannot stop it following the reader to the footer. Reserve the header height when moving focus or scrolling to a section. Check the mobile menu at 320 px and again in a short landscape viewport.

The main action is to import. Use plain navigation links for support and policies. Keep the consent controls equally prominent and allow the reader to continue without making a choice. The footer groups app actions, project contacts and legal information. Get titles and descriptions from the fixed list in `src/components/site.ts` to prevent a private filename or sender from appearing in tab history.

## Motion and reading

The inline loader appears while the app arrives. A progress bar runs through screen changes and clears once the new content can paint. Home fades in over 360 ms. Other views use a 240 ms fade. Centered dialogs zoom and sheets slide from the screen edge. Exit content becomes inert immediately. The FAQ uses a height transition so answers can wrap at any text size.

The floating double chevron measures 34 px with a fine pointer and 36 px on touch screens with a larger hit area. Jumping to the latest record uses the current message window and a bounded slice of the end of the chat. Touch, wheel and keyboard input can stop the scroll. Reduced motion skips animated travel, fades and theme transitions.

## Media in the conversation

A single linked photo or video sizes the bubble, even with a long caption. The default style has a 3 px inset and a 7 px inner radius. The intrinsic width-to-height ratio sets the preview width up to 330 px, with 432 px as the target maximum height. Phones cap portrait frames at 65% of viewport width and other frames at 72%. Extremely narrow or wide previews fill a bounded frame. The viewer retains the complete image. A caption, saved mark or native player moves the time below the frame.

A sticker fits a transparent square measuring 32% of viewport width, bounded to 104–136 px. Preserve alpha and animation. Use the original aspect ratio inside the square. A standalone sticker has a separate time chip and no bubble tail. Ordinary WebP photos stay in photo frames.

The inline voice player mirrors the avatar for outgoing notes and uses a microphone to distinguish voice from music. The avatar opens the larger player. A generic silhouette avoids suggesting that the export included a profile photo. The keyboard and pointer share a native range input. The speed button cycles through three rates. Playback in one bubble pauses any other playing bubble. Scrolling past the preview buffer releases the player and its object URL.

## Palette and roles

| Token | Value | Role |
| --- | --- | --- |
| `--action` | `#25D366` | Primary button fill, progress fill, key indicators. Always paired with `--on-action`. |
| `--on-action` | `#111B21` | Label colour on green fills (about 9:1). |
| `--brand` | `#006951` light / `#25D366` dark | **Text-safe** brand colour: links, active text, focus ring, switch on-state. |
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
All type is served locally. Fetching fonts while reading would break the
Playwright network contract and `verify:dist`.
Latin glyphs come from the bundle; other scripts use the system fallback.

| Step | Size | Use |
| --- | --- | --- |
| `xs` | 12px | meta, captions, tags |
| `sm` | 14px | UI text, buttons, labels |
| `base` | 16px | body, card titles |
| `lg` | 20px | lede, screen titles |
| display / title | `clamp()` via `.display`, `.title` | hero and band headings |

The reader sets `--fs-chat` to 1rem for Android, neutral and Modern, and 1.0625rem for iPhone. It uses system fonts and follows the browser’s root text size. Other chat previews default to 15px. Headings are weight 500 with tight tracking
(like the reference); emphasis is weight 600; nothing heavier is used.
Icon sizes: 12, 16, 20, 24, 32.

## Layout rhythm

Every page section is a `.band` containing a `.wrap` (max 1120px, 20px gutter,
`--band-y` vertical padding). Bands alternate canvas (`--bg`), deep teal
(`.band-dark`) and mint (`.band-mint`, rounded 40px). Cards are
`p-5 sm:p-6` (compact panels `p-4`), radius `--radius-lg`.

## Shape and motion

Radii: `--radius-sm` 10, `--radius` 14, `--radius-lg` 24, `--radius-pill`.
Desktop actions use 38px controls, 32px compact controls and a 44px primary
import button. Touch layouts reserve 44px for standard actions and 38px for
compact filters. Circular theme switches have a permanent outline. The
double-chevron action floats above the chat toolbar and appears only away
from the newest record. Header and footer links underline on hover or keyboard
focus. The green line expands from the left and honors reduced motion.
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

Font Awesome Free Solid uses an embedded WOFF2 from the pinned npm package.
The decorative icons in src/components/icons.tsx are hidden from assistive technology.
Icon-only controls have an accessible name. The header, footer, favicon and app icon share the original two-bubble project mark. All control glyphs use Font Awesome. The home illustration,
audio waveform, charts and SVG export documents remain scalable graphics.

## Components

`.btn` (+ `-primary`, `-dark`, `-outline`, `-ghost`, `-danger`, sizes),
`.icon-btn`, `.chip`, `.tag`, `.input/.textarea`, `Choice` (custom listbox,
hover/focus/disabled/invalid states), `.switch`, `.card`, `.panel`,
`.nav-item`, `.tab-item`, `.toast`, `.dropzone`, `.lift`, `.band*`, `.wrap`,
`.link-more`, bubbles and chips for the reader. Dialogs (`Sheet`) keep `role="dialog"`, `aria-modal`, Escape and
focus handling.

Choice keeps focus on the trigger while the list is open. Arrow keys, Home, End and
type-ahead move the highlight. Enter or Space confirms, Escape cancels. The open
list follows the theme and flips above the trigger when space is tight.

## Phone conversation

The reader has one scroll area between its header and read-only tools. The safe-area insets protect the outer controls. A shortened visual viewport constrains the app and its sheets while an on-screen keyboard is open. Browser pinch zoom remains available outside the photo surface.

Automatic uses the viewing device and falls back to neutral. Android places tails at the beginning of a run. iPhone places them at the end and uses a chevron and a shorter top bar. Modern keeps its side rule. Runs require the same known sender, the same resolved day and a gap of zero to five minutes. A system event or an uncertain time starts a new run.

Keep the date chip outside the text flow so a message cannot pass behind it. The time and action menu share the final line when they fit and wrap when needed. Sender labels remain available for groups and unaligned direct messages. The empty alignment state has no outgoing bubbles. The archive has no composer, presence indicators, invented delivery ticks or remote link previews.

The waveform uses peak absolute PCM samples in 56 bins across all channels. The optional decode step is limited to tracks up to two minutes and four MiB. It skips unsupported codecs and leaves silent samples flat. Native audio controls are available independently.

## Responsive archive workspace

Only the chat reader shows the navigation rail and chat list, starting at 860 CSS pixels. Search, media and export each have a full page. Returning restores the reading position and keyboard focus. Participant details open in a sheet that stays the same height as results change. The search field remains visible while scrolling. The backdrop, Back and Escape dismiss the sheet.

Use the same chat row model on the import list and in the workspace. The date comes from the last source record when that record has a resolved date. The resume indicator identifies a local record. The counts refer to imported records and linked files. Excerpts require an explicit choice. Keep the actual archive filename available even for a renamed chat.

The active conversation and the applied category have distinct selected states. Visible controls accompany keyboard shortcuts. Gallery grids size only the list of cards. Each image uses the whole width of its own cell. The reader tracks a record and its vertical offset when a pane changes width. Native scroll areas handle the other panes independently.

## Review and export controls

Use `src/controls.css` with the native inputs and the shared UI primitives. A checkbox has a 20 px visual box and a Font Awesome check glyph. The partial-history option has a clickable tinted row. Keep the help text adjacent so an unchecked box is understood as unknown coverage. Native radios use a circular indicator. Segmented groups use a single selected tab stop and arrow-key navigation.

The 42 × 24 switch changes both position and color. Focus uses a separate ring. The export range has four steps, a progress track and a live pixel label. Date inputs keep browser calendar behavior. Retain the native control fallback for forced colors and avoid relying on motion to explain state.

**Phone screenshot** and **Web screenshot** show the resulting 3× pixel dimensions. A preset is active only while format, size, layout and scale match it. The preview and download share the same logical page. The reader's theme seeds the shortcut and may be changed independently before saving.

Test with long translations, large fonts, a 320 px viewport, keyboard-only input and both themes. Keep warning text legible beside controls. Never simulate delivery receipts, unread counts or real profile photos in a reconstruction.
