# Hosted release / 2026-11-26 UTC

Linux headed Playwright Chromium, fresh context, production origin. [Sanitized browser observation](hosted-release.json) contains endpoint paths, status codes and counts only. A synthetic EOB was selected, consent checked, and a cloud-only audit performed. The exact displayed request matched the 2,197-byte SDK request; 12 tested raw sample values had zero matches. App Check Enterprise exchange, anonymous sign-in, Gemini and Firestore commit all returned HTTP 200. Metadata `createdAt` is a Firestore server-time transform, not a document field in the outgoing `update.fields` map. The browser reported no console errors. The model produced two findings and the locally restored HTML contained the synthetic patient name.

Separately imported a synthetic EOB PDF, checked its masked view for patient name, SSN, address fragment and fee, ran a local review with the browser offline, accepted a live redline and exported a restored HTML memo. Loaded the MV3 bundle into Chromium and inspected its own side-panel page at side-panel width. Only the named Hosting site was deployed; no shared rules deployment.

These are bounded observations, not a guarantee of anonymity, perfect model output or future service availability. Optional on-device Gemini inference was not required or claimed for the offline demonstration.
