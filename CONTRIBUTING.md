# Contributing to LineFocus

Thank you for helping make calm, local-first PDF reading better.

## Core Principles

Before opening a PR, please check that your change preserves our v1 invariants:

1. **Zero external network requests**: Never load external fonts, CDNs, analytics, or third-party scripts.
2. **Untrusted PDFs**: Keep `isEvalSupported: false` and `enableScripting: false` in PDF.js and never loosen the Content Security Policy.
3. **No text reflow**: Keep the original PDF page rendering intact.
4. **Tests never get weakened**: If a layout heuristic fails on a real PDF, add a regression fixture and fix the detector—never loosen an assertion.

## Local Development

Requires **Node.js >= 20.19.0**.

```bash
git clone https://github.com/YOUR_ORG/linefocus-reader.git
cd linefocus-reader
npm install
npm run dev
```

### Running Checks Locally

```bash
npm run typecheck      # Strict TypeScript check
npm test               # Vitest unit & property tests
npm run verify:layout  # Zero-dep offline layout verification
npm run build          # Production PWA bundle
npm run test:e2e       # Playwright E2E (Chromium + Firefox)
```

## Reporting a PDF Layout Failure

The highest-leverage contribution you can make is reporting a real-world PDF where line detection fails. Use the **PDF Compatibility Report** issue template and include:
- A public-domain / CC link (or minimal redacted excerpt) we are legally allowed to test.
- The page number and a screenshot with **Debug** mode (`?debug=1`) enabled.
- Whether the page is single-column, two-column, table, rotated, or scanned.

## Pull Requests

1. Keep PRs focused on one issue or phase item.
2. Ensure `typecheck`, `test`, `build`, and `test:e2e` pass in CI.
3. Update `docs/COMPATIBILITY.md` if your PR improves or changes layout support.
