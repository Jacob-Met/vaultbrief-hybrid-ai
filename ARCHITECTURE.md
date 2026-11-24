# VaultBrief architecture

## Scope and directories

Only Jacob-Met/vaultbrief-hybrid-ai is in scope. `/workspace/app` and `/workspace/wt` are occupied by another active project, so VaultBrief uses `/workspace/vaultbrief-hybrid-ai` (main) and `/workspace/vaultbrief-wt/p1`, `p2`, `p3`. Source `/workspace/env.sh` for every shell command. Preserve original LICENSE and SPEC.md byte for byte. No nested workers.

## Privacy boundary

Native TypeScript and CSS; Bun builds web and MV3 side panel from one application. Raw documents and token mappings stay in memory. No document localStorage, IndexedDB, analytics, remote fonts, or automatic Firebase initialization. Default Airplane Mode is enabled. Firebase starts only for an explicit cloud audit after local masking and a second verifier. The app must not claim heuristics identify every possible identifier. Its measured claim is no known raw entity in a verified outbound payload; arbitrary content requires local review. Tokenization is pseudonymization, not a cryptographic zero-knowledge proof. Optional Nano detection is local and cannot silently download a model.

## Ownership and interfaces (wave 1)

Shared types: `src/core/types.ts`, Lead owns. Use type-only imports. Ask Lead before shared interface changes.

- p1 `src/privacy/index.ts`: `SAMPLE_DOCUMENTS: SampleDocument[]`; `shieldDocument(text: string, options?: {extraSensitive?: string[]}): ShieldResult`; `rehydrate(text: string, shield: ShieldResult): string`; `verifyOutbound(payload: string, shield: ShieldResult): WireVerification`; `getNanoStatus(): Promise<NanoStatus>`; `enhanceShieldWithNano(shield: ShieldResult, signal?: AbortSignal): Promise<ShieldResult>`. Sync deterministic shield always works; model assistance optional. Include realistic synthetic PII in samples with sensitiveValues for independent verification. Spans reference original text. Duplicate, overlapping and user-supplied token-like text must be handled deterministically. May add a WeakSet-based verified envelope API in privacy/ and coordinate directly with p2; avoid runtime type assertion as sole network gate.
- p2 `src/ai/index.ts`: `analyzeDocument(shield: ShieldResult, options: AuditOptions): Promise<AuditResult>`; `analyzeLocally(masked: string, kind: DocumentKind): AuditResult`; `exportMemo(options: MemoOptions): {content: string; mime: string; filename: string}`. Clause offsets reference masked text; apply only exact source matches. Model output is untrusted text. Escape HTML. Meaningful rationale and replacement prose. Label local rules honestly; never fabricate cloud telemetry.
- p2 `src/firebase/index.ts`: `getFirebaseStatus(): FirebaseStatus`. Inspect actual installed firebase/ai types; lazy imports. Cloud needs !offline, explicit allowCloud and FIREBASE_ALLOW_CLOUD. App Check required; debug token explicit, never auto-generate or log. Auth, Firestore and Remote Config initialize only on explicit cloud request. Fixed metadata whitelist, no document title/text/token map/hash. Remote Config cannot relax offline privacy policy.
- p3 `src/ui/index.ts`: `createWorkbench(root: HTMLElement, actions: WorkbenchActions, samples: SampleDocument[]): Workbench`. Swiss editorial three panes, serif document, muted paper/ink, vermilion risks, green privacy. Mobile pane navigation, keyboard focus, touch peek. Actual telemetry only. File input TXT/MD initially; Lead adds PDF parser. Use safe DOM text sinks.
- p3 `src/extension/manifest.json`, `background.ts`: MV3 module worker and sidePanel. Minimum activeTab/scripting/sidePanel/contextMenus permissions. User-invoked selection only, no background monitoring/persistence. Side panel receives `{type:'VAULTBRIEF_SELECTION', text:string}` via runtime messaging. Build outputs background.js and sidepanel.html. No remote code.
- p3 `tests/verify.mjs`: Playwright runs built web, desktop 1920×1080 + mobile 390×844 screenshots in media/, samples + true offline, network body capture, no app errors, validates extension bundle. Do not call unconfigured tests live Gemini proof. Module unit tests may live in module folders (`*.test.ts`); p3 owns tests/.
- Lead: src/main.ts, src/core/, Bun scripts, root documentation/config/rules, integration/publishing.

## State and transport

Shield runs synchronously, then local rule review. Cloud is a separate action. Prepared JSON is not a sent request. Wire events originate at the transport boundary; byte counts use UTF-8. No-config browser remains a complete local workbench. Cloud errors do not blank the app. Airplane toggle invalidates in-flight work. Export can rehydrate only locally or keep tokens for anonymous sharing. Accept toggles one clause; overlapping edits must be rejected.

## Verification and provenance

Each wave: isolated branches, git merge --no-ff on main, strict TypeScript, Bun tests, dual build, browser checks and vision review before tag. Credentials absent by default; executable integration and actual provider execution are distinct evidence. Preserve upstream history when using GitHub MCP instead of unauthenticated CLI. No public deployment, contest submission or spend.
