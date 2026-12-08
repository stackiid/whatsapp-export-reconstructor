# Deployment

The application is a static site. No server routes, no server functions, no
database, no build-time secrets.

```bash
npm install
npm run build      # -> dist/
```

The build uses `vite-plugin-singlefile`, so `dist/index.html` contains the
application JavaScript, the CSS and all three self-hosted font files inlined as
base64. `public/` assets (`robots.txt`, `sitemap.xml`, `manifest.webmanifest`,
`404.html`, `icon.svg`, `social-preview.png`) are copied next to it.

## GitHub Pages (first priority)

Project pages are served from a subpath, so the base path must be set. `vite.config.ts`
is not editable in this environment; set the base from the command line or add
it when the config can be changed:

```bash
npx vite build --base=/your-repository-name/
```

Then deploy `dist/`:

```yaml
# .github/workflows/deploy.yml
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run typecheck
      - run: npm run lint
      - run: npm test
      - run: npx vite build --base=/${{ github.event.repository.name }}/
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

Least privilege only: `contents: read`, `pages: write`, `id-token: write`. No
secrets are required and none should be added — anything shipped to a browser is
public.

Routing: the app uses **hash routes** (`#/chat`, `#/search`, …), so deep links
and the back button work on Pages without any rewrite rule, and `404.html` only
has to exist for genuinely wrong paths.

## Vercel

```
Framework preset: Vite
Build command:    npm run build
Output directory: dist
Install command:  npm install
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
their default domains and for custom domains. The page contains no external
asset references at all (fonts are inlined), so mixed content cannot arise from
the app itself.

## Release checklist

- [ ] Page title and meta description present and accurate (`index.html`)
- [ ] `og:*` and `twitter:*` tags present; `social-preview.png` reachable
- [ ] Canonical URL uncommented and set to the real origin
- [ ] `robots.txt` `Sitemap:` line points at the real HTTPS origin
- [ ] `sitemap.xml` `<loc>` values match the real deployment URL (subpath included)
- [ ] Favicon renders; `manifest.webmanifest` installs
- [ ] Custom `404.html` reachable at `/404.html`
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
      shows only the document itself
- [ ] Privacy policy and terms reviewed by the maintainer; LICENSE placeholder replaced

## Placeholders to replace before release

| File | Placeholder |
| --- | --- |
| `public/robots.txt` | `REPLACE-WITH-PRODUCTION-DOMAIN` |
| `public/sitemap.xml` | `REPLACE-WITH-PRODUCTION-DOMAIN` (4 occurrences) |
| `index.html` | commented `rel="canonical"` |
| `LICENSE` | copyright holder |
| In-app privacy policy / terms / about | maintainer identity and contact route |

No domain, organisation, address or contact e-mail has been invented anywhere in
this project.


## Verifying a build

```
npx vite build --base=/<repository>/
npm run verify:dist -- dist --base=/<repository>/
```

`scripts/verify-dist.mjs` reads `dist/`. It fails on: a source map, a remote URL that is not
on the inert allow-list, a secret-looking string, another-origin load in `index.html`, a
root-absolute reference that cannot work under the stated base, a root-absolute manifest
`start_url`, `scope` or icon, and a missing `lang` or viewport. It warns about unreplaced
placeholders, a missing `404.html`, build-machine paths and network-capable globals in bundled
code. It cannot prove that no request happens at runtime; the Playwright network-contract spec
does that (`npm run test:e2e`, and `npm run test:e2e:subpath` for a base path).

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
