**Current hosted release:** [Live browser evidence](verification/hosted-release.md). The development record below predates that release.

# Verification — 24 November 2026

Status: development candidate. The browser release gate is blocked by this runtime, so this checkpoint is not a verified v1.0.0 release.

## Executed checks

| Check | Result | Scope |
| --- | --- | --- |
| `bunx tsc --noEmit` | Passed, zero errors | Strict TypeScript across application, scripts and tests |
| `bun test` | 46 passed, 497 assertions | Privacy, source anchoring, exports, routing, metadata, extension handoff, actual PDF parsing |
| `bun run build` | Passed | `dist/web` and `dist/extension`; shared app, local PDF worker/font assets, MV3 worker |
| `bun tests/verify-provider.mjs` | Passed | Four offline reviews and four SDK generation requests; 34 independent fixture identifiers checked across URLs, headers and bodies |
| Actual SDK preview comparison | Passed | Every captured model body equals the inspector preview; UTF-8 byte counts agree |
| Configured-flow fixture | Passed | App Check, anonymous Auth reuse, generation, metadata whitelist and cancellation; all HTTP responses intercepted locally |
| Real PDF fixture | Passed | Two pages, split font runs, exact email/amount extraction, form-feed boundary, local masking |
| `bun run verify` | Blocked at Chromium startup | No browser page opened; no screenshot or zero-console-error claim |

The isolated four-document provider run captured 10 setup/model requests after anonymous-account reuse was added. External provider calls: zero. These fixtures prove request construction and handling of test inputs; they are not a live Firebase or real Gemini evaluation.

## Privacy controls exercised

Tests cover reversible duplicates and overlaps, literal-token collisions, forged/tampered envelopes, Unicode and JSON/URL escapes, known values inside nested wrappers, exact local model candidates, unavailable-model fallbacks, OCR punctuation, company aliases, footer/initial references, ordinary legal headings, and identifiers spanning physical PDF lines. PDF glyph adjacency preserves identifiers before scanning. Unknown, duplicated, reordered, or unrelated model tokens cannot become accepted replacements.

Cloud confirmation is bound to the current document and masks. Editing, changing samples, adding a mask, and receiving changed Nano masks invalidate it. Turning off confirmation cancels in-flight work. Airplane Mode invalidates active work and prevents subsequent provider stages. A request already dispatched cannot be recalled.

## Performance evidence

Final local Bun run: 10 warmups followed by 50 redaction measurements per synthetic sample.

| Sample | p50 | p95 |
| --- | ---: | ---: |
| Mutual NDA | 0.18 ms | 0.34 ms |
| Enterprise MSA | 0.13 ms | 0.19 ms |
| Commercial lease | 0.12 ms | 0.18 ms |
| Medical EOB | 0.14 ms | 0.20 ms |

These are synchronous detector timings in this Linux/Bun environment, excluding model inference, PDF extraction and rendering. They are not native Chrome or Nano benchmarks. Earlier 1 MB stress tests took 62–518 ms to redact and 77–195 ms to verify, with exact reconstruction. The UI caps review text at 100,000 characters; no universal sub-200 ms claim is made.

## Blocking browser result

System Chromium exits before opening a page because its single-instance local socket fails with `Operation not permitted`. Automatic approval review also rejected a browser-launch escalation because sandbox approvals are disabled. Installing Playwright's normal Chromium and headless-shell runtimes failed at the download endpoint with HTTP 403. No access controls were changed.

The browser runner records this as a failure, with no screenshots and an unknown console-error count. Desktop 1920×1080, mobile 390×844, extension rendering, interactive print and browser PDF loading remain unverified. The repository includes the full executable gate so the same candidate can be checked in a normal authorized Chromium environment.

## Remaining release conditions

Run the complete browser gate and inspect both actual screenshots. Verify installed local inference on a supported Chrome device and real Firebase/App Check behavior against the owner's configured project. Review production extension attestation before public distribution. Only then promote the candidate to v1.0.0 and record a live demo.

The original SPEC.md and Apache-2.0 LICENSE remain byte-identical to the repository seed. No public deployment, contest submission, paid inference, or external outreach was performed.
