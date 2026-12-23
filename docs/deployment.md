# Publish Chat Reconstructor

## Netlify production

The launch address is [warecon.netlify.app](https://warecon.netlify.app/). Deploy to that existing site to preserve the link in the trailer. The full code ZIP and the static ZIP have different layouts.

### Git deployment with the optional daily counter

1. Extract the source archive. Open the folder containing `package.json`, `netlify.toml`, `.nvmrc` and `.github/`. Keep these files at the repository root, or point the host's base directory at that folder.
2. Check `release.json`. The `netlify` address supplies the canonical URL, sitemap, crawler rules and social image URL. If the production origin changes, rebuild with the new HTTPS address, including its final slash.
3. Verify with Node 22.24.0 and npm 10.9.11. Run `npm ci`, `npm run check`, `npm run build:netlify` and `npm run verify:netlify`. Inspect the release summary. Each build replaces the previous contents of `dist/`.
4. Connect the reviewed repository to the intended site, select the production branch and keep the configuration in [netlify.toml](../netlify.toml). The build command is `npm run build:netlify`, the publish directory is `dist` and the functions directory is `netlify/functions`. Install development dependencies during the build. No public token or database credential is required.
5. Check the deploy preview and then the production domain. Confirm HTTPS, a valid certificate and the redirect from HTTP on the host. Keep HTML optimization, injected scripts and third-party trackers disabled. Rewriting the HTML can invalidate the script policy.
6. On a fresh profile, choose **Decline**. Check that no visit request fires. Change the choice to **Allow** under Cookie settings and return home. Where the browser permits counting, the same-origin request should return 204. The function increments a private Netlify Blobs store called `site-opens` with one numeric value per UTC date (`YYYY-MM-DD`). These are approximate opens, not unique users. Count failures do not interrupt reading. No account or chat identifiers are used.

### Static deployment

Unzip the file ending in `-Netlify.zip`. Deploy the folder whose top level contains `index.html`, `404.html`, `_headers` and the other assets to the existing site. Never drop the source ZIP or the repository itself into a static uploader. There is no install step for this artifact. The reader, screenshots and Contact work from these files. A static upload has no daily aggregation function. A permitted request to `visit.txt` is a static hit that may appear in host logs. Use a source deployment for the counter.

## Vercel

Import the source folder containing [vercel.json](../vercel.json) and choose Node 22. The configuration runs `npm run build:vercel` and publishes `dist/`. For a custom canonical address set `SITE_URL` to the HTTPS origin with a trailing slash. The build otherwise uses `VERCEL_PROJECT_PRODUCTION_URL`, then the launch address if no project URL is available. Recheck with `npm run verify:vercel` under the same environment. Vercel and Pages use the static count behavior.

## Optional publishing from GitHub Actions

[Publish to Netlify or Vercel](../.github/workflows/hosting.yml) is a manual alternative to a host's Git integration. Choose one production publishing method to avoid two deploys per change. The workflow checks the repository, main branch and full reviewed commit SHA, runs validation and checks main again before uploading. Configure a protected GitHub environment named after the chosen target and limit deployment to main.

| Target | Environment secrets |
| --- | --- |
| `netlify` | `NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID` |
| `vercel` | `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` |

Never store these values in source, client variables, public artifacts or chat examples. Choose **Run workflow**, select `main`, choose the target and enter the full `approved_sha`. Inspect the built site before announcing the release. Restore the last known-good deployment from the hosting project if a release breaks a critical flow.

## GitHub Pages

## Target and release authority

| Item | Value |
| --- | --- |
| Source | [stackiid/whatsapp-export-reconstructor](https://github.com/stackiid/whatsapp-export-reconstructor) |
| Public target | [https://stackiid.github.io/whatsapp-export-reconstructor/](https://stackiid.github.io/whatsapp-export-reconstructor/) |
| Support | [GitHub Issues](https://github.com/stackiid/whatsapp-export-reconstructor/issues) |
| Release inputs | `release.json`, locked dependencies, Node version in `.nvmrc` |
| Public content | Only the eleven verified public files in `dist/` |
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
- `_headers` configures Netlify response headers. `visit.txt` is the static fallback for an optional, consented visit. The host can log asset requests.
- `THIRD_PARTY_NOTICES.txt` provides attribution. The separate source ZIP includes the tests and documentation.

Other projects hosted on the same HTTPS origin can share access to browser storage. Keep the default memory-only mode for sensitive work and avoid saving private data on a shared browser. Review every download before sharing.

## Launch on Pages after approval

1. Record the approved release version, full SHA, checksums and test evidence. Check that the public remote still has the expected parent. Use a normal fast-forward or reviewed pull request. A merge or squash creates a new SHA that needs review before publication.
2. Wait for **Validate project** to succeed on the exact main revision. Review all five browser jobs and the Pages path check. A failed browser job can publish a short-lived diagnostic containing synthetic test context. Never use personal fixtures.
3. In [Settings → Pages](https://github.com/stackiid/whatsapp-export-reconstructor/settings/pages) set **Build and deployment → Source** to **GitHub Actions**. Confirm the intended URL and turn on **Enforce HTTPS**. Restrict the `github-pages` environment to main and use a reviewer when available.
4. In [Actions](https://github.com/stackiid/whatsapp-export-reconstructor/actions/workflows/deploy.yml) select **Publish approved revision to GitHub Pages**. Run it on **main**, supply the approved 40-character SHA and check **publish**. The workflow checks the SHA, repository, reported Pages URL and current public main. Only the deployment job can publish.
5. Open the target from desktop and a phone. Follow the [release checklist](RELEASE_CHECKLIST.md). Record the successful run link, browser versions, date, target and observed results. Keep the candidate status until the public checks pass.
6. Tag the verified revision and create the matching GitHub prerelease. Attach the complete source ZIP, its SHA-256 checksum and release notes. Do not attach traces, user content or private settings.

## Final smoke check for every host

- Inspect the document title and description on the landing, Privacy, Permissions and Contact pages. Verify the social image, sitemap, robots file, favicon, manifest and the return link on a missing nested URL. Hash routes share the landing page's static search and social metadata.
- Scroll to the footer at mobile and desktop widths. Check the header is visible, links land below it and **About developer** opens [the portfolio](https://stackiid.github.io/portfolio/).
- Use a fictional chat. In **Export**, select each screenshot shortcut, preview the result, generate the PNG and inspect a longer multi-page ZIP. Look for 1170 × 2532 phone pages and 2880 × 2160 web pages at the default 3× scale.
- With permission, send one harmless contact test to the intended inbox and confirm receipt and reply-to. Verify the fallback email address [iubaidahmad303@gmail.com](mailto:iubaidahmad303@gmail.com). Local tests intercept the request and do not verify inbox delivery. Check spam filtering and allowed origins on the receiving account.
- Disable or withdraw the optional site count. Confirm the reader still opens, searches and exports offline once loaded. Keep deployment records free of personal content.

## Recovery

If this first deployment exposes private content, damages a reconstruction or fails a core check, stop further deployment runs and unpublish it in **Settings → Pages**. Verify that it is no longer being served. Removing a site cannot recall copies that were already downloaded. Record the failure using sanitized details.

For a later rollback, restore the previous verified tree through a reviewed revert on main, record the new full SHA, run all checks, approve it and dispatch the same workflow. Confirm the public URL and repeat the smoke checks. Keep a known-good tag and checksum. Do not force-push main or treat an older unverified development revision as a rollback release.

## If validation fails

Check the job and failing assertion before changing the deploy configuration. For an offline WebKit failure, confirm that the context returns online before reloading the reader. To exercise just that regression locally, use the following command.

```sh
npm run test:e2e -- --project=desktop-webkit --project=mobile-safari --workers=2 --repeat-each=10 -g "renamed TXT"
```

A rerun of an old GitHub job uses its original revision. Run validation on the commit containing the fix. If the site remains unavailable after validation, check Pages enablement and the separate publication run.
