> Historical audit or measurement record. These observations predate the current remediation and are not proof of current behavior. Re-run the documented checks before using this report for release decisions.

# Accessibility review (improvement Phase 3)

Target: WCAG 2.2 AA. Method here: computed checks and static markup scans
(`tests/unit/accessibility.test.tsx`). **No screen reader, keyboard-only or browser-based
review was performed**, and an automated scan finds only a minority of real problems.

## Measured

- **Contrast**: every text pairing in the design tokens (body, secondary, hint, links, button
  labels, status colours on soft backgrounds, message text, timestamps, date chips) is computed
  for light, dark, modern-light and modern-dark appearances and must reach 4.5:1.
  Failures found and fixed: hint text (4.07:1 on the page colour), success and warning text on
  their tinted backgrounds (3.85:1 and 3.96:1), message timestamps in light-theme outgoing
  bubbles (3.88:1) and dark-theme outgoing bubbles (2.61:1). Tokens were darkened or lightened
  minimally; outgoing-bubble timestamps got their own token.
- **Structure** of every rendered screen with and without data: every button and link has an
  accessible name, every field is labelled, images have alt text, dialogs are named and modal,
  ids are unique, heading levels do not skip, tables have captions. Found and fixed: the
  file input had no name.
- **Stylesheet rules**: visible focus indicator, reduced-motion handling, 44 px primary touch
  targets (icon buttons raised from 40 to 44 px; the new message-actions button is at least 28 px),
  safe-area insets, long-text wrapping, dark scheme, zoom not disabled, document language set.
- **Charts**: every chart is one labelled image plus a data table.

## Not verified

- Screen reader announcements and reading order (VoiceOver, NVDA, TalkBack).
- Keyboard flow and focus order across sheets, including focus return after closing.
- Zoom to 200 to 400 percent and reflow at 320 px width.
- Colour contrast of non-text indicators beyond the brand colour check, and of text over
  embedded media.
- Behavior of the reader's message list for assistive technology with thousands of rows.
