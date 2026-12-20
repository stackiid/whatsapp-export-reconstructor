# Publish the reader on GitHub Pages

## Target and release authority

| Item | Value |
| --- | --- |
| Source | [stackiid/whatsapp-export-reconstructor](https://github.com/stackiid/whatsapp-export-reconstructor) |
| Public target | [https://stackiid.github.io/whatsapp-export-reconstructor/](https://stackiid.github.io/whatsapp-export-reconstructor/) |
| Support | [GitHub Issues](https://github.com/stackiid/whatsapp-export-reconstructor/issues) |
| Release inputs | `release.json`, locked dependencies, Node version in `.nvmrc` |
| Public content | Only the ten files in verified `dist/`, including a fixed project source download |
| Publication | Manual workflow on main with the full approved commit SHA and explicit publish confirmation |

A successful push or pull request runs **Validate project**. It cannot publish. The separate **Publish approved revision to GitHub Pages** workflow repeats the checks and deploys the tested files only after a release decision. Never publish the repository root as a static site.

## Reproduce the build

From a clean checkout, use Node 22.24.0 and npm 10.9.11.

```sh
npm ci
npm run check
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e -- --workers=2
npm run test:e2e:subpath -- --workers=2
npm run build:pages
npm run verify:pages
diff -qr dist-subpath dist
```

The last command on Linux or macOS should print nothing. On Windows, compare the two distribution SHA-256 values from the verification logs. To preview the final output, run the following command and open [the local project path](http://127.0.0.1:4173/whatsapp-export-reconstructor/).

```sh
npm run preview -- --host 127.0.0.1 --port 4173 --base /whatsapp-export-reconstructor/
```

The default root build discourages indexing and has no canonical URL. A public build uses the repository and URL from `release.json`. Both are public values. No key, token or conversation belongs in configuration. A fork needs its own URL, repository and approval. Use a trailing slash and preserve the exact repository spelling. Update the configured addresses, support links, documentation and tests together.

## What goes online

- `index.html` contains the app, scripts, styles and fonts. Hash routes such as `#/about` stay inside the page. A reload discards the session unless the reader was explicitly asked to save a copy.
- `404.html` sends visitors back to the project import screen, even from a missing nested path.
- `manifest.webmanifest`, `icon.png`, `social-preview.png` and `social-preview.svg` are local assets. The share card can be regenerated with `npm run social` after a build with Chromium installed. Rebuild and recheck afterward.
- `sitemap.xml` lists the single public entry point. Hash routes are excluded. Crawlers look for [the host-level robots file](https://stackiid.github.io/robots.txt). The copy at the project path cannot set rules for that host. Configure the host root separately if you control it. A crawler directive cannot protect private data.
- `THIRD-PARTY-NOTICES.md` and `app-source.zip` provide attribution and a buildable source snapshot. The archive comes from a fixed list and is checked byte by byte. The full repository ZIP also includes reports and comparison pages.

Other projects hosted on the same HTTPS origin can share access to browser storage. Keep the default memory-only mode for sensitive work and avoid saving private data on a shared browser. Review every download before sharing.

## Launch after approval

1. Record the approved release version, full SHA, checksums and test evidence. Check that the public remote still has the expected parent. Use a normal fast-forward or reviewed pull request. A merge or squash creates a new SHA that needs review before publication.
2. Wait for **Validate project** to succeed on the exact main revision. Review all five browser jobs and the Pages path check. A failed browser job can publish a short-lived diagnostic containing synthetic test context. Never use personal fixtures.
3. In [Settings → Pages](https://github.com/stackiid/whatsapp-export-reconstructor/settings/pages) set **Build and deployment → Source** to **GitHub Actions**. Confirm the intended URL and HTTPS. Restrict the `github-pages` environment to main and use a reviewer when available.
4. In [Actions](https://github.com/stackiid/whatsapp-export-reconstructor/actions/workflows/deploy.yml) select **Publish approved revision to GitHub Pages**. Run it on **main**, supply the approved 40-character SHA and check **publish**. The workflow checks the SHA, repository, reported Pages URL and current public main. Only the deployment job can publish.
5. Open the target from desktop and a phone. Follow the [release checklist](release-checklist.md). Record the successful run link, browser versions, date, target and observed results. Keep the candidate status until the public checks pass.
6. Tag the verified revision and create the matching GitHub prerelease. Attach the complete source ZIP, its SHA-256 checksum and release notes. Do not attach traces, user content or private settings.

## Recovery

If this first deployment exposes private content, damages a reconstruction or fails a core check, stop further deployment runs and unpublish it in **Settings → Pages**. Verify that it is no longer being served. Removing a site cannot recall copies that were already downloaded. Record the failure using sanitized details.

For a later rollback, restore the previous verified tree through a reviewed revert on main, record the new full SHA, run all checks, approve it and dispatch the same workflow. Confirm the public URL and repeat the smoke checks. Keep a known-good tag and checksum. Do not force-push main or treat an older unverified development revision as a rollback release.

## If validation fails

Check the job and failing assertion before changing the deploy configuration. For the earlier WebKit cancellation, see the [Phase 10 report](reports/phase-10-release.md). To exercise just that regression locally, use the following command.

```sh
npm run test:e2e -- --project=desktop-webkit --project=mobile-safari --workers=2 --repeat-each=10 -g "renamed TXT"
```

A rerun of an old GitHub job uses its original revision. Run validation on the commit containing the fix. If the site remains unavailable after validation, check Pages enablement and the separate publication run.
