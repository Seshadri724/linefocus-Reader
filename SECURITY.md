# Security Policy

## Threat Model

LineFocus treats **every opened PDF as untrusted input**.

- **Zero server / zero upload**: PDFs are parsed exclusively inside the user's browser.
- **No `eval` or PDF scripting**: `pdfjs-dist` is pinned to `6.5.438` (fixing `CVE-2026-16633`) and initialized with `enableScripting: false` and `useSystemFonts: false` (PDF.js 6 removed `isEvalSupported`; strict CSP `script-src 'self'` without `'unsafe-eval'` enforces no-eval at the browser level).
- **Strict Content Security Policy**: `default-src 'self'; script-src 'self'; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; form-action 'none'`.
- **Zero third-party requests**: Verified automatically in Playwright E2E tests.

## Supported Versions

| Version | Supported |
| --- | --- |
| `main` / `1.x` | Yes |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities or malicious PDF exploits.

Report privately via GitHub's **Security Advisories** tab ("Report a vulnerability") with:
- A concise description of the issue and impact.
- Minimal reproduction steps (and a redacted/sanitized sample PDF if applicable).
- Browser name and version.

We aim to acknowledge security reports within 72 hours and coordinate a fix before public disclosure.
