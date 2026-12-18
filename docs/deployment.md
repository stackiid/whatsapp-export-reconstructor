# Deployment

The application is a static site. No server routes, no server functions, no
database, no build-time secrets.

```bash
npm ci
npm run build      # -> dist/
```

The single-file build inlines application JavaScript, CSS, Figtree and SVG icons into `dist/index.html`. Keep the other files in `dist/` alongside the HTML, including the manifest, icon, fallback page, social previews and [third-party notices](../public/THIRD-PARTY-NOTICES.md).

## Source download

Keep `dist/app-source.zip` next to the entry page. The home page offers this relative link without preloading it. `scripts/sourceBundle.ts` builds the ZIP only from the fixed file list in `scripts/source-files.json`. Add new source or test files to that list deliberately. Never include a private fixture, exported chat, environment file, trace, personal media or dependency folder. The development server serves the same archive on demand. A local source download needs a web server or the adjacent file.

Build and serve the complete output, then click **Source code**, extract into a clean directory and run `npm ci` and `npm run check`. This also checks the workflow files included by the test suite. Historical reports and comparisons are supplied separately in the full phase ZIP.

## GitHub Pages (first priority)

Project pages are served from a repository subpath. `vite.config.ts` reads
`VITE_BASE_PATH` first, then derives the project path from
`GITHUB_REPOSITORY` in GitHub Actions. Local development defaults to `/`.

The read-only `.github/workflows/validate.yml` runs on pushes and pull requests. It performs the locked installation, `npm run check`, browser installation and both production browser suites. It cannot deploy the site.

Only a manual run of `.github/workflows/deploy.yml` on `main` with the publish input selected can request deployment. It calls the validation workflow on the chosen revision. The additional `--release` check rejects unresolved deployment placeholders. Only that manual run packages the tested `dist-subpath/` directory. Pages and identity-token write permissions belong to the deploy job alone. Keep public launch pending until the release checklist and live configuration are ready.

Hash routes (`#/chat`, `#/search`, …) work beneath the project subpath without
server-side rewrite rules. Manifest and public asset URLs are relative.

To build locally for a project page:

```bash
VITE_BASE_PATH=/your-repository-name/ npm run build
npm run verify:dist -- dist --base=/your-repository-name/
```

The live deployment is not confirmed until the workflow succeeds and the
resulting Pages URL is opened and checked. Enable GitHub Pages with **GitHub
Actions** as its build and deployment source in repository settings.
## Vercel

```
Framework preset: Vite
Build command:    npm run build
Output directory: dist
Install command:  npm ci
```

Do **not** add `vercel.json` functions or an `api/` directory. Hash routing
means no rewrites are needed. HTTPS is on by default for `*.vercel.app` and for
custom domains with a managed certificate.

## Netlify

```
Build command:    npm run build
Publish directory: dist
Node version:     22 (set NODE_VERSION in the UI or .nvmrc)
```

No `_redirects` entry is required for hash routing. If you ever switch to
history routing, add exactly one line and nothing else:

```
/*  /index.html  200
```

Do not add Netlify functions; a backend contradicts the product contract.

## HTTPS

Production must be served over HTTPS. This is a host setting, not something
client-side JavaScript can enforce. All three hosts above issue certificates for
their default domains and for custom domains. The application does not require
remote runtime assets. Confirm the built output and real-browser request log
before release.

## Release checklist

- [ ] Page title and meta description present and accurate (`index.html`)
- [ ] `og:*` and `twitter:*` tags present; `social-preview.png` reachable
- [ ] Canonical URL added for the confirmed site address and repository path
- [ ] `robots.txt` `Sitemap:` line points at the real HTTPS origin
- [ ] `sitemap.xml` `<loc>` values match the real deployment URL (subpath included)
- [ ] Favicon renders; `manifest.webmanifest` installs
- [ ] Custom `404.html` and its return link checked from the deployed project path and a nested missing URL
- [ ] Broken-link scan over the deployed page
- [ ] Asset paths verified under the GitHub Pages subpath
- [ ] Lighthouse run recorded with real numbers (no estimated scores)
- [ ] Contrast checked for text, chips, focus rings and both themes
- [ ] Mobile pass: no horizontal overflow, tap targets ≥ 44px, safe-area insets
- [ ] Reduced-motion pass: animations collapse, nothing depends on motion
- [ ] Import a real archive end to end on the deployed URL
- [ ] Export each format from the deployed URL
- [ ] Secret scan of the built output:
      `grep -RniE "api[_-]?key|secret|token|password|authorization" dist/ src/ | grep -v "no secrets"` → must return nothing meaningful
- [ ] Confirm no analytics, cookies or third-party requests: DevTools → Network
      shows only the initial document and expected local assets
- [ ] Maintainer reviewed the privacy policy, terms and project copyright line

## Placeholders to replace before release

| File | Placeholder |
| --- | --- |
| `public/robots.txt` | `REPLACE-WITH-PRODUCTION-DOMAIN` |
| `public/sitemap.xml` | `REPLACE-WITH-PRODUCTION-DOMAIN` (4 occurrences) |
| `index.html` | add canonical metadata once the site URL is confirmed |
| `LICENSE` | confirm contributor attribution before release |
| In-app privacy policy / terms / about | maintainer identity and contact route |

No domain, organisation, address or contact e-mail has been invented anywhere in
this project.


## Verifying a build

```
VITE_BASE_PATH=/my-repository/ npm run build
npm run verify:dist -- dist --base=/my-repository/
```

`scripts/verify-dist.mjs` checks static output, including references to local scripts, images, social previews, links and manifest icons. Missing files, invalid paths, unexpected remote references, source maps, credential patterns or missing language and viewport metadata fail the check. Review every warning. Before publishing, confirm the final origin in the static metadata and its verification rules, then add `--release` to the command. Runtime checks are covered by the two Playwright suites.

## Content-Security-Policy (not enabled)

GitHub Pages cannot send headers, so a policy would be a `<meta http-equiv>` tag. A candidate
for this build, which inlines its script and styles:

```
default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:;
connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; manifest-src 'self'
```

It is **not** applied, because it has not been tested against a production build and a wrong
policy would break the app silently. To adopt it: add it to `index.html` for production only
(the dev server needs a WebSocket), run `npm run test:e2e`, and confirm the network-contract
spec reports no console CSP violations (including for PDF and media viewers).
