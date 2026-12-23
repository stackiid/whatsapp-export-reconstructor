# Security review procedure

The reader accepts untrusted text, archive entries, attachment bytes and links. This guide ties its defenses to checks that a reviewer can repeat. It makes no guarantee about the host, extensions, local account or files already downloaded.

## Boundaries to inspect

| Boundary | Expected behavior | Verification |
| --- | --- | --- |
| Site to browser | Public assets load from the configured build | Review the generated head, manifest, 404 page, network log and distribution allowlist |
| File picker to inventory | Inspect the chosen file and enforce count, path, expansion, nesting and entry limits | Use synthetic oversized and malformed inputs. Read any resulting diagnostics |
| Inventory to chat | Keep source ownership and ambiguity visible | Use matching basenames in two ZIPs and undo a manual link |
| Text to browser | Treat transcript markup, names and custom headings as text | Verify literal angle brackets and quotes in the reader, HTML, SVG and print preview |
| Media to preview | Exclude active content from inline image rendering and respect local decode limits | Check unsupported media and clear the source while a preview is open |
| Link activation | Wait for a deliberate click and avoid sending the opener or referrer to external websites | Run the link and network tests with a fictional destination |
| Session to storage | Saving is optional. Replacing a different source requires confirmation | Save A, open B, cancel replacement and reload. Confirm the expected saved source |
| Selection to export | Prepare the scoped copy before rendering. Honor excluded categories and redaction | Compare the preview, final payload, filenames, manifests and omissions |
| Export to spreadsheet | Neutralize formula-like text and preserve quoting and multiline boundaries | Reopen a synthetic CSV with a proper CSV parser and compare JSON originals |

## Static files and network behavior

Run `npm run check` and `npm run build:pages`. Confirm the public build includes only expected site files. The distribution verifier scans URLs and checks the generated notices against the exact source text. `npm run verify:notices` independently compares that text to installed licenses. Static inspection cannot confirm runtime network behavior.

Run `npm run test:e2e:subpath -- network-contract.spec.ts experience.spec.ts`. Repeat an import, search and export offline after loading. Test external link activation separately. An outbound link chosen by the user has a different privacy effect from a site resource request.

## Reviewing exports

1. Build a fictional transcript containing a unique identifier in a name, body, quoted line, heading and attachment name.
2. Select only part of the conversation. Enable a sharing rule and inspect the proposed changes.
3. Check the generated text and any ZIP member names. Reopen the manifest, serialized markup and metadata. Confirm whether the file report lists original media or only references.
4. For visual output, inspect each rendered image, sticker and optional video still. Disable the preview switch and media, then re-render and check that derived previews disappear.
5. Compare exported page counts and source order. Verify a checksum against the exact file where available. It establishes byte identity only.
6. Clear the session and saved copy, reload and check that the expected empty state appears. Delete test downloads separately.

## Residual risk and response

A modified host can deliver different code. Browser storage is accessible to the local profile. The application cannot revoke a file that has been shared. Original media may contain faces, voices, location data or metadata. Redaction rules can miss identifying details. A forged transcript may parse normally.

For suspected disclosure, stop using real data and follow [private reporting](../SECURITY.md). Preserve the affected revision and a minimal fictional reproduction. Use the [release checklist](RELEASE_CHECKLIST.md) to review any corrected build. Keep sensitive traces out of public issues and release assets.

## Public routes and hosting

Verify the deployed response as well as the built file. The release HTML carries a script policy tied to the bundled script hashes. The host rules in `public/_headers` and `vercel.json` add restrictions on framing, remote connections and browser capabilities. Check both a direct navigation and a reload. Disable injected scripts. Confirm a missing document displays the recovery page without exposing private state.

The contact destination is public. Keep credentials and deployment tokens out of the client. Check the request method and allowed fields with interception. A form field, cooldown or honeypot cannot prevent a direct automated request. Check filtering and rate limits at the receiving account before promoting the site. Do not include any conversation in a support ticket.

The optional counter accepts only a fixed request without query parameters. Its storage contains a scalar per UTC date. Review host access logs and retention separately. The counter is approximate and unsuitable for billing. A blocked or unavailable endpoint must never prevent import or export.
