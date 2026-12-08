# Release checklist

Nothing here has been signed off. Each line is an open item until a person checks it.

## Must pass before any public release

- [ ] `npm ci && npm run typecheck && npm run lint && npm test` pass on a normal install
- [ ] `npm run build` succeeds (`npx vite build --base=/<repository>/` for a project page)
- [ ] `npm run verify:dist -- dist --base=/<repository>/` reports 0 errors; every warning read
- [ ] `npx playwright install --with-deps`, then `npm run test:e2e` and `npm run test:e2e:subpath` pass
- [ ] The network-contract spec passes: no request leaves the page while importing, searching,
      analysing and exporting
- [ ] The built site was opened from the real Pages URL and refreshed on a deep link
- [ ] Maintainer confirmed the WhatsApp terms-of-use review (`reviewedOn` set, `pending` removed)
- [ ] Maintainer identity and contact placeholders in the Privacy and Terms pages replaced
- [ ] `robots.txt` and `sitemap.xml` placeholders replaced with the real origin
- [ ] An actual export from a real device, supplied by its owner, was imported and compared by eye
- [ ] Keyboard-only and screen-reader pass over import, read, search, analytics, export, redaction
- [ ] The compatibility matrix in `docs/compatibility.md` reflects what was actually tested

## Review at each release

- [ ] Dependency audit: `npm audit` reviewed; no new runtime dependency added without a reason
- [ ] No new network API, `innerHTML`, `eval`, storage or navigation use (`tests/unit/security.test.ts`)
- [ ] Performance figures in `docs/reports/performance.md` re-measured if parsing or export changed
- [ ] `CHANGELOG.md` and the capability statements in `README.md` still describe what the code does
