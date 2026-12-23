# Release checklist

Use a new copy for every revision. Record the version, full SHA, UTC date, reviewer and supporting run links. Keep results from local tests, live verification and physical devices separate.

## Candidate review

- [ ] Confirm repository, HTTPS project address, contributor notice, user-facing privacy and terms, third-party notices and support links. Record the maintainer’s terms-of-use review.
- [ ] Verify a clean locked install, review dependency advisories and warnings, run all checks in [Deployment](DEPLOYMENT.md), and compare both builds. Verify no remote request occurs during local chat processing.
- [ ] Reopen the full source ZIP and the corresponding static deployment ZIP. Confirm the public build contains no source archive. Inspect paths, checksums and contents. Exclude personal data, private fixtures, configuration secrets, dependencies, generated traces and browser profiles.
- [ ] Recheck the [support matrix](COMPATIBILITY.md) against the available evidence. With consent, run the [private comparison](PRIVATE_COMPARISON.md) on a device. Record counts, OS, browser, WhatsApp version, locale and format only. Never commit an export.
- [ ] Review physical Android and iPhone behavior with synthetic data. Record import, navigation, typing, viewport changes, media, export and cleanup. Measure the 1k, 10k, 100k record and 2,000-file cases where supported. Report actual capacity, timings and cancellation behavior.
- [ ] Check keyboard interaction, 200% zoom, 320 px reflow, light and dark contrast, large text, VoiceOver, TalkBack and a desktop screen reader. Keep automated and manual evidence separate.
- [ ] Hold publication for unapproved transmission, data loss, false attribution, redaction leakage, broken core flows or missing required evidence.
- [ ] Obtain the launch decision for the exact revision. Record expected URL, unresolved limitations, first-release shutdown procedure and any prior verified release.

## Public site

- [ ] Confirm the canonical address matches the intended host and the trailer link. Verify a clean visit over HTTPS and recovery from a missing page. Test Privacy, Terms, Permissions and Contact directly and with Back.
- [ ] Scroll to the footer, follow section links and test keyboard navigation in both themes. Check the header stays visible on desktop and mobile. Verify that titles contain a pipe separator and never contain personal data.
- [ ] Verify the support inbox using an approved test. Confirm the empty spam trap and lack of imported content in the outgoing request. Check offline and rate-limit error messages.
- [ ] Test consent, refusal and withdrawal in a clean browser. On a full Netlify deployment, review the UTC total after an opt-in. Check that declining works independently of the function.

## Screenshot release checks

- [ ] Generate a phone PNG, a web PNG, a multi-page SVG and a 4× Image PDF. Confirm logical dimensions, pixel dimensions, page counts and physical size in an independent viewer.
- [ ] Inspect incoming and outgoing messages, tall and wide pictures, a transparent sticker, a mixed-script caption and an unsupported attachment.
- [ ] Opt in to a video frame and waveform, then turn media off. Check that the final file and preview both honor the change.
- [ ] Check the permission notice in the footer and About screen. Check the plain-text attribution file at the configured project path.
- [ ] Confirm all internal Markdown links, diagram syntax and case-sensitive paths. Keep private test outputs and old phase archives out of the release.

## GitHub and live checks

- [ ] Confirm every job in **Validate project** is green on the approved main SHA. Set the Pages source to GitHub Actions. Dispatch the separate approval workflow and record its URL and result.
- [ ] From a desktop and physical phone, verify the HTTPS path, title, icon, social card, canonical URL, sitemap, manifest, support link and license downloads.
- [ ] With artificial content, import ZIP and TXT, inspect ordering, search, jump, view media, download and reopen an export. Check offline operation after the first load. Refresh, explicitly restore a saved test copy, then clear everything and refresh again.
- [ ] Open a missing nested path and use the recovery button. Check the returned address and import controls.
- [ ] If a critical check fails, follow [Recovery](DEPLOYMENT.md#recovery). Otherwise record the actual deployed revision and publish its source, release notes and checksum. Only then mark the site **Live**.
