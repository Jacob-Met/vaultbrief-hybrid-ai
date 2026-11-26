# Firebase setup

The default build sends no document to a provider. Complete the local verification first. Configuration enables an optional route; it does not automatically start cloud processing. Do not deploy a debug-token build publicly.

## Project configuration

Use a Firebase project you control. Register a web app and copy its public client configuration into a local `.env` copied from `.env.example`. The Git ignore rules exclude `.env` and other environment overrides. Never put service-account credentials in a client build.

Enable Firebase AI Logic with the Google AI backend and an available Gemini model. Enable Anonymous Authentication. Register App Check for the web app; configure reCAPTCHA Enterprise for the intended origin, and keep debug credentials out of bundled builds. If using Firestore metadata sync, create its database and publish the included `firestore.rules` to your own project. The rules restrict records to their authenticated owner and a fixed field whitelist.

Before enabling requests, check the project's provider access, quotas, billing settings, and App Check enforcement in the Firebase console. This project does not provision services, enable billing, deploy rules, or spend money during its fixture tests.

## Environment keys

| Key | Use |
| --- | --- |
| `FIREBASE_API_KEY` | Public Firebase web-app API key. |
| `FIREBASE_AUTH_DOMAIN` | Registered Firebase Auth domain. |
| `FIREBASE_PROJECT_ID` | Firebase project identifier. |
| `FIREBASE_APP_ID` | Registered Firebase web-app ID. |
| `FIREBASE_MESSAGING_SENDER_ID` | Sender/project number used by Firebase client services. |
| `FIREBASE_APPCHECK_SITE_KEY` | reCAPTCHA Enterprise public site key for hosted web use. |
| `FIREBASE_APPCHECK_DEBUG_TOKEN` | Explicit registered development token; omit from production builds. |
| `FIREBASE_MODEL` | Model supported by the configured Firebase AI backend; sample default is `gemini-3.5-flash-lite`. |
| `FIREBASE_ALLOW_CLOUD` | Must be exactly `true` to permit an explicit cloud audit. Default is disabled. |
| `FIREBASE_ALLOW_METADATA_SYNC` | Must be exactly `true` to permit optional bounded metadata writes. Default is disabled. |

`FIREBASE_STORAGE_BUCKET` is reserved configuration and is not used to upload files. No document upload path exists.

Bun reads `.env` for the build. Only the explicit keys in `scripts/build.ts` are included in browser code. Rebuild after changing them. All client-bundled values can be inspected by a user of that build, so the distributable build rejects debug tokens.

## App Check details

The installed Firebase SDK supports a custom App Check provider. For a registered explicit debug token, this project exchanges it at Firebase's `exchangeDebugToken` endpoint through that provider. It avoids the SDK debug mode that prints a generated token to the console. Tokens are never recorded in the Wire Inspector.

Without a debug token, hosted web builds use the configured reCAPTCHA Enterprise provider. This provider loads Google's attestation resources only during an explicit online cloud audit. A production extension needs an attestation configuration compatible with MV3; its strict script policy does not allow embedding reCAPTCHA scripts as remote executable extension code. A registered development token can be used for private extension testing. Do not describe that as production extension attestation.

## Routing and lifecycle

- `only_on_device`: existing Chrome local model if available, then labeled local rules. No Firebase initialization.
- `prefer_on_device`: try the installed local model; escalate only after an explicit cloud action, masked-text confirmation, online permission, build configuration, and verification.
- `only_in_cloud`: verified masked input through `getAI`, `GoogleAIBackend`, and `getGenerativeModel` using SDK `InferenceMode.ONLY_IN_CLOUD`; failures return a clearly labeled local fallback.

Cloud authentication is anonymous and memory-only. Consecutive audits in one tab reuse the anonymous owner, while individual Firebase app instances are disposed. Reloading loses that owner; metadata history is not a durable account feature. On cancellation, the app is disposed and subsequent request stages are blocked. Requests already dispatched cannot be recalled from a network.

Remote Config may reduce `vaultbrief_max_payload_chars` below the local 100,000-character request ceiling. It cannot enable cloud access or override offline mode. An unsupported or unavailable Remote Config service leaves the stricter local defaults in place.

## Stored metadata

The only fields are schemaVersion, riskCount, criticalCount, cautionCount, tokenCount, highestRiskScore, route, and createdAt. Counts and scores are bounded integers. Records live at users/{uid}/audits/{generatedId}. Record IDs do not derive from source text. Rules require an authenticated owner and reject fields outside this whitelist.

## Verify a configured project

Start with synthetic samples. Rebuild after configuring the environment. In DevTools Network, inspect the actual generateContent request after you turn off Airplane Mode, select Cloud only, review the masks, confirm, and request an audit. Compare the body with the Wire Inspector. Check that a valid response uses the Cloud route and optional Firestore records match the schema.

Missing configuration, unavailable local AI, failed attestation, network errors, malformed model output, and stale passages all retain a labeled local fallback. No production provider, quota, or App Check claim follows from an intercepted fixture test. For the separate live hosted check, see verification/hosted-release.md.
