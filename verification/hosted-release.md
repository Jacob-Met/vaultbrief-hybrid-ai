# Hosted verification / 2026-11-29 UTC

VaultBrief was released to `hamon-vaultbrief` using the Hosting-only deploy. [Live Chromium observation](hosted-hybrid-20261129.json) confirms the header download is an HTTP 200 Manifest V3 ZIP, the Wire Inspector shows the exact 2,197-byte prepared request, all 12 known synthetic EOB identifiers are absent from the masked source and request, and a local redline can be accepted and exported to restored HTML. Inspecting alone makes no Firebase requests.

[Live Chrome in a standard Mac browser](hosted-hybrid-mac-20261129.json) completed `PREFER_ON_DEVICE` → `IN_CLOUD`: App Check Enterprise, anonymous Auth, Firebase Installations, Remote Config, Gemini, and Firestore commit returned HTTP 200. The SDK hybrid header was present; the 2,197-byte Gemini request exactly matched the inspector, and two cloud findings were returned. A cloud redline was accepted, and the exported HTML blob contained the restored synthetic patient name and accepted replacement. The Mac DevTools console was not captured.

Fresh headed Linux Chromium could not obtain a production reCAPTCHA Enterprise App Check token (`403 PERMISSION_DENIED`, `App attestation failed`) before Auth or inference. It fell back to local rules and confirmed zero document bytes sent, with one failed-resource console error and no page errors. App Check was not bypassed or changed. The 200s are verified on Mac Chrome, not a promise of attestation in automation.

Separately, [Chromium fixture verification](browser-hybrid-20261129.json) exercised all four samples, offline TXT/PDF imports, stale-consent invalidation, exact Firebase SDK body comparison, and the unpacked MV3 extension with zero console errors. Isolated SDK tests also exercised `PREFER_ON_DEVICE` selecting both sources, `ONLY_ON_DEVICE`, native fallback, and a missing-adapter failure that could not send a cloud request. These are fixtures, not a claim that Nano was used live.

Rerun the live gate with `TMPDIR=/tmp xvfb-run -a bun tests/verify-hosted.mjs` on a Linux host with Playwright Chromium installed.

---

# Hosted release / 2026-11-26 UTC

Linux headed Playwright Chromium, fresh context, production origin. [Sanitized browser observation](hosted-release.json) contains endpoint paths, status codes and counts only. A synthetic EOB was selected, consent checked, and a cloud-only audit performed. The exact displayed request matched the 2,197-byte SDK request; 12 tested raw sample values had zero matches. App Check Enterprise exchange, anonymous sign-in, Gemini and Firestore commit all returned HTTP 200. Metadata `createdAt` is a Firestore server-time transform, not a document field in the outgoing `update.fields` map. The browser reported no console errors. The model produced two findings and the locally restored HTML contained the synthetic patient name.

Separately imported a synthetic EOB PDF, checked its masked view for patient name, SSN, address fragment and fee, ran a local review with the browser offline, accepted a live redline and exported a restored HTML memo. Loaded the MV3 bundle into Chromium and inspected its own side-panel page at side-panel width. Only the named Hosting site was deployed; no shared rules deployment.

These are bounded observations, not a guarantee of anonymity, perfect model output or future service availability. Optional on-device Gemini inference was not required or claimed for the offline demonstration.
