# VaultBrief — submission draft

## One-line description

Private document review: mask identifiers locally, inspect the exact cloud request, and bring useful clause edits back to the original document.

## What it does

VaultBrief turns a contract or explanation of benefits into a reviewable, masked document on your device. Its three-pane workbench combines readable source text, structured findings, and exact replacement language. An in-memory token vault lets you inspect originals locally and export a memo with identities restored or still masked.

The web workbench and Chrome side panel share one core. The extension imports selected page text only when requested. The workbench accepts pasted text, TXT, Markdown, and text-based PDFs. It can work offline after the application files are installed.

## Why hybrid AI helps

The local layer protects known sensitive information and keeps lightweight review usable offline. An installed Chrome language model can add local entity suggestions. More involved analysis can go through Firebase AI Logic after explicit review and permission, using only the scrubbed structure. The cloud has no access to the local token vault.

The inspector shows the exact serialized model request, byte count, routing result, and whether a request was prepared, confirmed, blocked, or failed. Intercepted tests compare the actual Firebase SDK body byte-for-byte against that preview.

## How it is built

Bun, strict TypeScript, native CSS, a local PDF text worker, and Firebase AI Logic. App Check gates configured cloud use; anonymous Auth is memory-only; Remote Config can tighten request limits. Optional Firestore sync stores a bounded metadata whitelist. The extension is Manifest V3 with only sidePanel and contextMenus permissions.

## What was difficult

Privacy failures can hide in mundane formatting. The implementation handles token collisions, repeated names, OCR punctuation, table and footer aliases, encoded values, and identifiers split across PDF lines. Exact edits preserve source offsets across wrapping and ligatures. Model-supplied tokens must belong to the quoted passage, and untrusted markup remains inert.

## Evidence and submission status

This is a draft, not an organizer submission. See VERIFICATION.md for executed tests. Unit, real-PDF parsing, and intercepted SDK evidence are distinct from native Chrome, installed Nano, and real cloud evidence. Browser screenshot QA and live-provider demonstration must pass before recording claims about them. Do not describe pseudonymization as a mathematical zero-knowledge guarantee or claim universal PII detection.

## Two-minute recording plan

**0:00–0:15 — Start with the document.**
“Here is a synthetic enterprise agreement with names, bank details, dates, and money amounts. VaultBrief starts with Airplane Mode on. The source is masked on this device, and I can peek at an original without uploading it.”

**0:15–0:35 — Show useful local work.**
Switch between the NDA and lease. Select a confidentiality or guarantee finding, show the exact clause, explain the proposed language, and accept one edit. Point out the local-rule route and measured shield time.

**0:35–1:05 — Show the privacy boundary.**
Open the Wire Inspector, then DevTools Network. Review the masked document and its identifiers. Demonstrate a known-identifier blocking test separately from normal use. Explain that these are known-value checks, not a claim that every unknown identity can be detected.

**1:05–1:30 — Show configured hybrid processing.**
Only after live project verification: turn off Airplane Mode, select Cloud only, confirm the reviewed masks, and request analysis. Compare the real Network body with the inspector. Show the route and received findings. If credentials or the browser model are unavailable, explicitly identify that state instead of staging a live completion.

**1:30–1:50 — Finish an actual workflow.**
Accept an anchored replacement and export an anonymized memo. Switch to the unpacked extension and review selected text from a synthetic page. Demonstrate that another window does not receive the selected text.

**1:50–2:00 — Close on the artifact.**
“Your source and token vault stay on your device. You can inspect what the model sees, review each proposed edit, and keep working locally when the cloud is unavailable.”

## Assets to attach after validation

A real desktop capture, mobile capture, extension capture, the two-minute recording, and links to the working build and source. No generated UI image should be substituted for a product screenshot. Keep deployment and public submission separate from this private repository checkpoint.
