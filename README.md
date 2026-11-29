# VaultBrief

VaultBrief is an Apache-2.0 workbench for private document review. Mask identifiers on your device, inspect the exact model request, and turn flagged clauses into editable redlines and a review memo.

**[Open the workbench](https://hamon-vaultbrief.web.app)** · **[Download the Chrome side panel](https://hamon-vaultbrief.web.app/VaultBrief-SidePanel.zip)**

## Judge quickstart

1. Open the hosted workbench and choose a synthetic sample. Airplane Mode is on and the masked document and local findings are ready without a cloud audit.
2. Click **Inspect & Run Hybrid Audit**. In the **Wire Inspector**, compare the exact masked request with the document. **Confirm Masked Payload & Run Hybrid AI** turns off Airplane Mode and runs the selected route. The default is **Prefer on-device**. The inspector reports the actual route and confirms bytes sent only for a cloud response.
3. Select a finding and click **Accept redline**. Open **Export memo**, turn off **Keep identifiers masked** to restore them locally, and download the **HTML memo**.

To try your own text, paste it with **Edit text** or import TXT, Markdown, or a text-based PDF. Under **Original**, you can select a missed identifier to protect it locally. Document or mask changes invalidate consent.

### Chrome side panel

Unzip the download. In `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`. Open VaultBrief from the extension icon or select page text and open it from the context menu. The packaged extension reviews locally; the hosted workbench includes the consented cloud route. The extension requests only `sidePanel` and `contextMenus` permissions and does not watch pages.

## Architecture

- **Local shield:** TypeScript detectors replace structured identifiers and contextual names with tokens. Original text and mappings stay in tab memory. PDF text extraction runs in a bundled local worker. Verified envelopes and a second scan of the serialized request block known identifiers.
- **Firebase AI Logic:** A confirmed audit uses `InferenceMode.PREFER_ON_DEVICE` by default and labels the result from `response.inferenceSource`. Cloud-only and on-device-only controls remain available. Airplane Mode bypasses cloud setup; Chrome's installed language model or deterministic clause rules keep local review available. No model download is requested by VaultBrief.
- **Cloud boundary:** App Check and anonymous Auth gate the approved masked request. Remote Config can tighten the request limit. Optional Firestore writes store counts, a score, the route, and a timestamp—not texts, filenames, mappings, or redlines.
- **Redlines and export:** Findings must quote a unique source span. Accepted edits apply locally and cannot overlap; the memo can keep pseudonyms or restore identifiers in source text and accepted changes.

Masking is pseudonymization, not a guarantee of anonymity. Review the payload before enabling cloud access; keep especially sensitive material in Airplane Mode. Findings support human review and are not legal or medical advice.

## Build and verify

```sh
bun install --frozen-lockfile
bun run typecheck
bun test
bun run build
bun run dev
```

Open the URL printed by `bun run dev`. The default build works locally without credentials. Outputs: `dist/web/`, `dist/extension/`, and `dist/VaultBrief-SidePanel.zip`. See [Firebase setup](FIREBASE_SETUP.md) for cloud configuration and [verification](verification/hosted-release.md) for production evidence.

Licensed under [Apache License 2.0](LICENSE).
