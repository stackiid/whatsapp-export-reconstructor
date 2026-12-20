# Contributing

This free, independent reader focuses on WhatsApp TXT and ZIP exports. Start with a small, reproducible change and keep import, search and file generation local. Never add analytics, remote fonts, a chat upload, or automatic fetching of links in a conversation.

## Report a problem

Use [GitHub Issues](https://github.com/stackiid/whatsapp-export-reconstructor/issues) for ordinary support and feature requests. Include the release version from About, browser and OS versions, approximate record count, format, and the failed step. Recreate the problem using invented names and text. A structural example might be two lines such as the following.

```text
[17/05/2026, 09:01:00] Person A: First example
[17/05/2026, 09:02:00] Person B: Second example
```

Never upload chat archives, screenshots of real chats, participant details, filenames, media, chat hashes, raw logs, browser storage, or traces. Inspect even counts-only diagnostics before sharing. For a sensitive problem, follow [SECURITY.md](SECURITY.md).

## Develop and submit

1. Use Node 22.24.0 with npm 10.9.11. Install with `npm ci`, then use `npm run dev`.
2. Add a synthetic failing case and a regression test for the change. Keep source order and ambiguous fields visible. Avoid inferring facts the export cannot establish.
3. When adding build inputs, public assets, or tests, review and update `scripts/source-files.json`. This list controls the public source download. Never include local settings or private data. For a new dependency, check its license, run `npm run notices`, and review the generated changes.
4. Run `npm run check`, install browsers with `npx playwright install --with-deps chromium firefox webkit`, and follow the browser commands in [Testing](docs/testing.md). Use synthetic data only.
5. Explain what changed, any limits, and the checks you ran. Include before and after screenshots for visual changes using invented content. Submit a pull request to main. Publishing is a separate manual operation.

Code contributions use the project [MIT license](LICENSE). Preserve third-party notices and attribution.
