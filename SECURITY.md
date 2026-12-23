# Reporting a privacy or security problem

Keep real conversations, private files, account details and credentials out of public reports. Stop using a build if you suspect unexpected network access, persistence, or incomplete redaction. Review downloads separately. Clearing the reader cannot erase files you already saved elsewhere.

Use the repository’s Security tab to report privately if GitHub offers that option. Otherwise open a minimal [GitHub issue](https://github.com/stackiid/whatsapp-export-reconstructor/issues) requesting a private contact method. Do not include exploit details or sensitive information in a public issue.

For a private report, give the release version, platform, affected feature, impact and a minimal example made entirely from invented data. Maintainers should reproduce the issue with synthetic fixtures, add a regression check, review release artifacts and coordinate disclosure after a corrected build has been verified. Hold publication if a change might disclose a conversation or silently damage its reconstruction.

## Scope

Prioritize unintended network activity, persistence without consent, cross-chat data mix-ups, unsafe interpretation of message text, archive handling that exceeds resource limits and disclosure of redacted content. Include incorrect attribution or silent loss of records when it affects what someone might share.

This is a browser reader. Its safety depends on the deployed code, browser profile and device. IndexedDB holds a local copy if requested. It provides no additional application-level encryption. Downloads can retain private content, including original media bytes. See [privacy and retention](PRIVACY.md).

## Useful information for a private report

| Item | Safe detail |
| --- | --- |
| Version | Package version, commit if known and whether you used Pages or a local build |
| Runtime | Browser family and version, operating system and relevant accessibility settings |
| Source | A newly invented TXT or a programmatically generated ZIP with the same shape |
| Steps | Minimal actions, expected behavior and observed effect |
| Scope | Which screens, export types or storage operations are affected |

A public issue can identify a category and ask for a confidential discussion. Never upload private test data, even under a misleading filename. A browser trace may contain complete document text.

## Maintainer response

Reproduce with artificial data in a clean profile. Determine which files or deployments are affected. If the issue involves disclosure, pause publication, review [recovery](docs/DEPLOYMENT.md#recovery) and verify a corrected distribution before resuming. Preserve only the minimal synthetic regression case. Document affected versions and practical mitigation once a fix is available.

Use the [security review](docs/SECURITY_REVIEW.md) and [release checklist](docs/RELEASE_CHECKLIST.md) for repeatable checks. No response-time guarantee or support schedule is implied.
