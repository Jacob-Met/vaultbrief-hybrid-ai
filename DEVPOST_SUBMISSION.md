# VaultBrief

**Tagline:** Ask about the clause, not the person. Review sensitive documents locally, then send Gemini a masked question you can inspect byte for byte.

**Live:** https://hamon-vaultbrief.web.app
**Source:** https://github.com/Jacob-Met/vaultbrief-hybrid-ai
**Built with:** TypeScript, Bun, Firebase Hosting, Firebase AI Logic, Gemini, Firebase App Check (reCAPTCHA Enterprise), Anonymous Authentication, Cloud Firestore, Remote Config, PDF.js, Chrome MV3, Chrome Prompt API (when available).

## Inspiration
An explanation of benefits can hide a practical question behind a page of identifiers. Why is a $165 facility fee my responsibility? A model can help phrase that question without knowing my name, member number or address.

## What it does
Drop in a text-based PDF, paste text, or try a synthetic lease or benefits statement. VaultBrief masks detected identifiers on the device. Open the wire inspector to see the request, its UTF-8 byte count and SHA-256 fingerprint. Airplane mode starts on. Nothing is handed to a cloud model until you allow it and review the masked text. Compare a finding to the quoted passage, accept or undo a redline, and export a masked memo or restore its identifiers locally.

## How we built it
One TypeScript workbench builds to a web app and a local-only Chrome side panel. Local rules require no model download; Chrome's on-device model is used only when available. For the opt-in web route, Enterprise App Check and anonymous authentication precede the Firebase AI Logic request. The SDK receives a verified masked envelope. A strict parser anchors every suggested edit to a unique passage before it can be accepted. Firestore stores bounded audit metadata, not the document or the substitutions.

## Challenges
A preview can look safe and still differ from what an SDK serializes. We compared the live browser POST with the displayed request. Another challenge was stopping a plausible-looking model suggestion from editing the wrong occurrence of a phrase. Ambiguous anchors, overlapping edits and out-of-scope tokens are rejected.

## Accomplishments and learning
In a hosted synthetic EOB review, Enterprise App Check, anonymous sign-in, Gemini generation and the metadata commit each returned HTTP 200. The 2,197-byte request matched its preview exactly; none of the twelve checked raw sample values appeared. A restored HTML export contained the original patient name. The offline browser still produced clearly labeled local findings. A checksum identifies bytes, not anonymity: human review remains essential.

## What's next
Test masking against a wider range of layouts and languages; add reviewable OCR for scanned PDFs. This is a review aid, not medical, legal or coverage advice.

## Judge's path (one minute)
1. Select **Explanation of Benefits**. Compare **Original** with **Masked** and hover over a token.
2. Open **Wire inspector**. Prepared is not sent. Inspect the byte count and JSON.
3. Turn **Airplane mode** off, choose **Cloud only**, check **I reviewed the masked text**, then **Run hybrid audit**. Wait for **Cloud Gemini**.
4. Select a finding, accept an edit and export an HTML memo. Keep identifiers masked for sharing; uncheck that option only to restore them locally.
5. For the companion, unzip `VaultBrief-SidePanel.zip`, enable Developer mode at `chrome://extensions`, and **Load unpacked**. Select text on a page and use **Review selection in VaultBrief**.

## Submission assets
Upload `VaultBrief-Demo-1080p60.mp4` to a Devpost-supported video host and paste its URL. Use `VaultBrief-Thumbnail.png` and the five numbered gallery images. No video URL, team details or contest submission have been fabricated.
