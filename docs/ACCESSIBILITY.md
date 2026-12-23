# Accessibility and interaction guide

The reader must remain usable when someone cannot rely on a pointer, a particular color, sound or animation. This guide describes checks to repeat with each release. It is not a conformance certificate.

## Keyboard walkthrough

| Location | Action | Expected result |
| --- | --- | --- |
| Home | Tab from a fresh load | A visible focus indicator moves between meaningful controls |
| Import | Activate the file chooser with Enter | The browser opens one chooser and cancellation leaves the page usable |
| Review | Focus the partial-history checkbox and press Space | The checked state, check mark and row highlight change together |
| Origin or date order | From an active option use arrow keys, Home and End | Focus and selection move together. Tab leaves the group |
| Participant picker | Search using a name or digits, choose an identity and dismiss the panel | The chosen sender is identifiable in the conversation |
| Dialog or sheet | Press Escape | Focus returns to the invoking control where it is still available |
| Export | Try keyboard changes to scale, theme, page size and included files | A stale preview is cleared. The new dimensions and exclusions can be inspected |
| Preview | Move between pages, inspect a long caption and cancel a render | The selected records remain available and controls recover |

For a switch, verify the accessible name and state as well as the moving knob. For a checkbox, verify that clicking its label also toggles it. Segmented groups expose a single tab stop for the active option. The range exposes the selected number and describes its effect in pixels.

## Visual checks

1. Test narrow layouts at 320, 360 and 390 CSS pixels, then desktop widths. Look for clipped labels, inaccessible actions and unintended horizontal scrolling.
2. At 200% zoom, use a long conversation title, an unbroken URL and a mixed-direction sender name. Short display labels must not remove access to the full source.
3. Compare checked, unchecked, active, disabled, focused and hovered controls in both themes. A selected radio should have a visible outline. Status text should complement color.
4. Enable reduced motion at the operating-system level. Reopen the location, switch theme and open a panel. Check the effect of the setting on scrolling, focus and transitions.
5. Try a forced-colors mode. Checkbox and range styling allows native rendering in this mode. Inspect focus rings and the text of selected radio choices.

## Reading and media

Read a small synthetic transcript using a screen reader. Verify the conversation title, sender, body and time in order. Search and move to a result. Avoid interpreting a virtualized list as the complete transcript. Inspect **Original text** for exact lines.

A visual still or waveform is not a caption or transcript. Voice playback requires a supported decoder. A PNG or image PDF cannot provide selectable text. Supply a reviewed text alternative such as TXT or HTML when sharing a visual export. Print-to-PDF text extraction varies with browser, fonts and script.

## Automated coverage and evidence

Run `npm test -- tests/unit/accessibility.test.tsx tests/unit/design-consistency.test.ts` for structural checks and `npm run test:e2e:subpath -- chat-screenshot.spec.ts` for the keyboard and export paths. Compare the reader and export screens manually as described above. Report the browser, assistive technology, input method and smallest synthetic case. Physical-device, screen-reader and zoom checks require separate human verification.
