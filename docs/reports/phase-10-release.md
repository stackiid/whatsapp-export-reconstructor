# WhatsApp Export Reconstructor · Phase 10

**Release candidate 1.0.0-rc.1 · 16 December 2026**

**Ready to publish · Public launch pending.** The release has been rehearsed locally. A GitHub run on the new revision, publication approval, live checks and device evidence are outstanding.

| Release detail | Value |
| --- | --- |
| Repository | [stackiid/whatsapp-export-reconstructor](https://github.com/stackiid/whatsapp-export-reconstructor) |
| Target | [https://stackiid.github.io/whatsapp-export-reconstructor/](https://stackiid.github.io/whatsapp-export-reconstructor/) |
| Credit | Copyright © 2026 WhatsApp Export Reconstructor contributors · MIT |
| Support | [GitHub Issues](https://github.com/stackiid/whatsapp-export-reconstructor/issues) for sanitized reports using invented data |
| Git base | `966a508be391428c4e314b1575276e8ede3c1719`, the Phase 2 main revision |
| Approved starting package | Phase 9, 200 files, SHA-256 `db49404790416b27e990d33df3cba5fe528be2c42f046e8a5ca62b25220fee2e` |

## Why GitHub failed

The [reported job](https://github.com/stackiid/whatsapp-export-reconstructor/actions/runs/49804222954/job/153443952955#step:7:106) was a validation run on the older Phase 2 revision. It stopped in **Test production at root**. The owner-supplied log shows 154 passes and one failure. Desktop WebKit canceled navigation at `page.reload()` in the offline TXT and JPEG persistence test. The Pages-path step never ran.

The original test re-enabled networking, navigated to the app, then immediately triggered another document load. That sequence is consistent with a navigation race. All 155 original cases passed on a local replay, so the exact GitHub timing was intermittent. The corrected test returns to the reader using **Back**, waits for the chat route and record count, and reloads once. It still checks zero offline requests, restoration of the saved transcript, availability of companion selection and absence of the unsaved JPEG. No retry, skip or relaxed assertion was introduced.

The isolated correction passed 10 consecutive desktop WebKit runs and 10 iPhone-profile WebKit runs on the original GitHub revision. The Phase 10 integration includes the same change. The optional small patch applies only to that exact older tree. Applying it separately is unnecessary when taking the complete release.

**Deployment is a separate action.** GitHub reported Pages disabled at inspection and the supplied URL returned HTTP 404. Even successful routine validation does not publish the site. The public repository has not been changed by this handover.

## What changed

- **Browser behavior.** Both video players reject clearly truncated MP4 box lengths before a decoder can hang. The bounded check reads up to 4 KiB on demand and preserves the original download. Other layouts go to the browser decoder. Privacy, terms and About now identify the project, explain storage and hosting, and link to GitHub Issues in the Pages build.
- **Public files.** `release.json` defines the repository and exact HTTPS site. The build writes canonical and social tags before the first script, keeping the export template intact. It produces a one-URL sitemap, local manifest and icon, original 1,200 × 630 share card and working return link from nested 404s. The project’s robots file cannot control the host root.
- **Workflow.** Five browser jobs identify the failing profile. The workflow saves synthetic error context on failure, with seven-day retention. Manual publication requires explicit confirmation, the approved full SHA on main, the expected repository and the correct Pages URL. A second main check catches a moved branch. Only verified `dist/` goes into the Pages artifact.
- **Open source.** Added contribution guidance, a private-reporting guide and issue forms. Updated README, support matrix, changelog, test instructions, deployment procedure and checklist. The fixed source list excludes personal files, traces and generated output. Archive dates use UTC so a local timezone cannot change the result.
- **Dependencies.** Vite 7.3.8 and esbuild 0.28.2 address two development-package audit findings. The updated audit returned zero known findings. No locked npm package carries a deprecation flag. The notice generator verified 29 package entries including the compiled Tailwind CSS license. Newer dependency versions exist and should be reviewed separately.

## Verification

The test host ran Linux x64, Node 22.24.0, npm 10.9.11, Chromium 158.0.8127.0, Firefox 159.0 and WebKit 27.2. All test chats and media were synthetic. No real chat was required.

| Check | Result |
| --- | --- |
| Locked install, type checking and static analysis | Passed. Oxlint reported 179 non-blocking warnings, chiefly sequential awaits, array sorting and event handlers. |
| Unit and integration suite | 401 passed. The four opt-in performance cases ran separately and all four passed. |
| Root production app | 325/325 tests passed. Each of the five browser profiles passed 65 tests, with retries disabled. |
| Exact project path | 65/65 Chromium tests passed. The build, metadata, storage, offline processing, imports, exports, media, deep links and recovery were exercised locally. |
| Release inspection | Ten public files, 1,849,316 bytes. Zero errors or warnings. All 148 in-app source entries matched the project, including CRC and file contents. |
| Repeatability | The Pages-path build in UTC, the release build in Karachi time and a clean rebuild of the source downloaded from the app were byte-identical. |
| Rejection checks | All 13 deliberately changed artifacts were rejected, including an extra ZIP entry, altered source bytes, wrong metadata placement, bad scope and an external image. |
| Workflow | Both YAML workflows passed actionlint 1.7.12. Shell checks exercised correct and incorrect revisions, approval, branch, repository and Pages URL. They did not execute a GitHub deployment. |
| Accessibility and layout | 16 light-theme axe-core scans at 320, 390, 1,024 and 1,366 px. Zero reported violations or horizontal overflow. The four privacy policy scans left color contrast for manual review. |
| Visual review | 30 embedded screenshots across five views and three sizes. The offline comparison passed 30 layout checks and 60 zoom and close interactions. |

The root suite exercised the same root application bytes as the final build. Release metadata and packaging checks were then strengthened. All affected browser cases were rerun across five profiles, including the final source ZIP and the offline reload. The GitHub workflow repeats validation on the exact selected commit.

The Node benchmark imported a 250,000-record synthetic archive and checked the result count. It also inspected a 2,000-media archive, a nested archive and a 64 MiB checksum case. These measurements ran alongside browser tests on a shared host. They establish functional coverage only. The earlier performance measurements and support limits remain the reference for comparison.

| Verified item | SHA-256 |
| --- | --- |
| Pages distribution, sorted path and content digest | `a80015d1ddfd2c7d5f64fe2d4868baa3b9d5b3d25112196421f668b8b49bb247` |
| Public index.html | `16b4cfe57cbae29b8d35e195209f0558dc7fc414e0183d994aab4650e037249f` |
| In-app app-source.zip | `f501468d0be5ce68cac9dccc8c6c4e6fc9473f883fb28ffed35ddff30d9de58a` |

## Launch decision and rollback

The full source ZIP includes the build inputs, lockfile, tests, workflows, documentation, previous approved reports, comparison, accessibility results and Node measurements. Its Git archive comment records the candidate SHA. The accompanying handover report gives that same SHA and the full ZIP checksum.

1. Review the exact revision and outstanding evidence. Confirm the terms-of-use review. Compare a permission-cleared export privately. Check physical Android and iPhone capacity, actual browser zoom, keyboard navigation, VoiceOver, TalkBack and a desktop screen reader. Emulation and fixture tests cannot certify every export, device, codec or accessibility outcome.
2. After the release decision, update the public repository and require a green validation run on the approved SHA. In [Pages settings](https://github.com/stackiid/whatsapp-export-reconstructor/settings/pages), select **GitHub Actions**. Run **Publish approved revision to GitHub Pages** on main with the exact SHA and publish selected.
3. Verify the public site from a desktop and phone with invented files. Test import, search, media, export and reopening, refresh, optional restore, clearing and a missing nested path. Record the successful run, checks and URL before marking the site live and publishing the matching source, checksums and release notes.
4. If the first public release fails a critical check, unpublish it from Pages settings and verify it is offline. For a later release, revert to the last verified tree on main, retest the new SHA and publish it through the same approval workflow. No previously verified live deployment was identified here.
