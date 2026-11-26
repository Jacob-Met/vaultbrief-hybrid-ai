# VaultBrief

A private document review workbench for agreements, leases, and explanations of benefits. Mask identifying details on your device, inspect the exact model request, review source-anchored clause suggestions, and export an annotated memo. The same TypeScript application builds as a web workbench and a Manifest V3 Chrome side panel.

**Live workbench:** https://hamon-vaultbrief.web.app · [Hosted verification](verification/hosted-release.md)

## Run it

Requires Bun. The stack is TypeScript, native CSS, Firebase, and a lazily loaded PDF text parser. There is no application framework or remote font dependency.

```sh
bun install
bun run typecheck
bun test
bun run build
bun run dev
```

Open the loopback URL printed by the server (port 4179 by default). `PORT=4180 bun run dev` selects another port. No Firebase configuration is required for local review. An installed web application shell can reload offline; a first-ever visit still needs the app files. The extension includes its assets.

In the shared development environment, source `/workspace/env.sh` first. This project uses `/workspace/vaultbrief-hybrid-ai` and `/workspace/vaultbrief-wt/`; `/workspace/app` was occupied by another project and was not modified.

### Chrome extension

Build, open Chrome's extensions page, enable Developer mode, choose **Load unpacked**, and select `dist/extension/`. Select text on a page and use the VaultBrief context-menu action, or open its side panel from the extension icon.

Permissions are limited to `sidePanel` and `contextMenus`. The extension has no broad host access and does not watch pages. Selection transfer requires a user action. Text stays in memory and is delivered only to the requesting window; unclaimed selections expire.

## Review workflow

Four built-in documents contain synthetic identifiers and deliberately reviewable provisions: Mutual NDA, Enterprise Services Agreement, Commercial Lease, and Medical EOB. You can also paste text or import TXT, Markdown, and text-based PDF files.

Documents start masked. Hover or select a token to see its original locally, or switch to Original. Select missed sensitive text and choose **Protect selected text**. Token mappings remain in page memory and are lost on reload.

Local review supplies concrete passages, reasons for review, and exact replacement proposals. It considers contextual relationships such as renewals with one-sided pricing, ownership assignments with residual-use rights, and guarantees with property charges. Scores express heuristic review priority, not probabilities or legal conclusions. EOB findings are billing questions; they do not diagnose conditions or determine coverage.

**Accept redline** stages an exact edit for export. Stale and overlapping replacements are rejected. Cloud responses cannot execute code or change unrelated passages.

Airplane Mode starts on. Turning it off does not upload a document or initialize Firebase. Review the masked text, confirm it is ready, select a route, then request a hybrid audit. Changing the document or its masks invalidates consent.

## Privacy design and limits

Raw document text, filenames, entity mappings, and accepted document text do not enter the Firebase request or database interface. Deterministic patterns protect structured identifiers and contextual names. An optional installed Chrome language model can suggest more local masks. No model downloads automatically.

The privacy layer issues immutable results and runtime-checked envelopes. The transport accepts only an envelope issued by that layer. A second scan checks the complete Firebase request for known sensitive values, including escaped forms. Failed scans withhold the body. The Wire Inspector separates prepared, confirmed, blocked, and failed requests; failed delivery is not proof that no bytes left the device.

This is local pseudonymization, **not a cryptographic zero-knowledge proof**. Detectors can miss unfamiliar names, indirect identifiers, and image content. Known-identifier checks do not establish anonymity for arbitrary documents. Cloud use requires reviewing the masked text. Use on-device-only mode for content that must remain on the device.

When enabled, Firebase sees ordinary connection metadata and the approved scrubbed request. Anonymous Auth and App Check are service controls, not anonymous network transport. Optional Firestore sync stores only bounded counters, a route label, a heuristic score, and a server timestamp. No source text, title, redlines, token mapping, or document hash is stored.

### PDF and performance scope

PDF extraction uses a bundled local worker. Scanned PDFs require separate local OCR; locked or unreadable files fail locally. Reading order is best-effort, so check imported columns and tables. A review accepts up to 100,000 extracted characters, 150 PDF pages, and an 8 MB file.

Small samples met the sub-200 ms shield target in Bun measurements. Browser and Nano latency require target-hardware measurement. Some dense 1 MB stress documents exceeded 200 ms; there is no universal latency claim.

## Hybrid configuration

See [FIREBASE_SETUP.md](FIREBASE_SETUP.md). The no-config app remains a usable local workbench. Local rules are labeled explicitly. Nano availability is reported from the browser, without inferring a specific model version.

Routing supports `only_on_device`, `prefer_on_device`, and `only_in_cloud`. Local review uses Chrome's language-model API when available. Cloud review uses the official `firebase/ai` SDK with `InferenceMode.ONLY_IN_CLOUD`. Escalation stays behind explicit consent and the privacy checks.

## Verification

```sh
bun run typecheck
bun test
bun run build
bun run verify
```

Unit tests cover independent known-identifier checks, encoded leaks, token provenance, Unicode round trips, exact edits, negative clause controls, safe exports, extension window isolation, and mocked Firebase SDK flows. Provider fixtures intercept every request locally and compare the SDK body byte-for-byte with the inspector preview. These are not live Gemini calls.

The Playwright runner loads the actual bundles, tests offline reload and all samples, checks consent invalidation, captures desktop/mobile screenshots, checks console errors, and loads the extension. `CHROMIUM_PATH` selects a compatible installed browser. Browser verification is a required release gate; passing unit tests does not replace it.

See [VERIFICATION.md](VERIFICATION.md) for executed evidence and open gates. [DEVPOST_SUBMISSION.md](DEVPOST_SUBMISSION.md) is a draft and recording plan, not a published submission.

## Outputs and license

`dist/web/` contains the static workbench and offline shell. `dist/extension/` contains the unpacked MV3 side panel. Export creates anonymized or locally rehydrated Markdown and HTML memos; the print command prepares a memo for browser Save as PDF.

The root [LICENSE](LICENSE) is Apache-2.0. [SPEC.md](SPEC.md) is unchanged. Its absolute privacy and latency statements are goals; measured claims and limits are documented here.
