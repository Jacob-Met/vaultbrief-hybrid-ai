import type { User } from 'firebase/auth';
import type { GenerateContentRequest, OnDeviceParams } from 'firebase/ai';
import type { AuditOptions, FirebaseStatus, WireEvent } from '../core/types';
import type { VerifiedEnvelope } from '../privacy';
import { readVerifiedEnvelope } from '../privacy';
import { instruction, parseModelReview } from '../ai/model';

const config = typeof __VAULTBRIEF_CONFIG__ === 'undefined' ? {} : __VAULTBRIEF_CONFIG__;
// Keep one anonymous owner in tab memory while disposing network-enabled apps after each request.
let anonymousIdentity: Promise<User> | undefined;
const modelName = config.FIREBASE_MODEL || 'gemini-3.5-flash-lite';
function deviceParams(signal: AbortSignal): OnDeviceParams {
  // Chrome accepts AbortSignal in prompt options; the SDK forwards it as-is.
  const promptOptions: NonNullable<OnDeviceParams['promptOptions']> & {signal: AbortSignal} = {signal};
  return {createOptions: {signal, initialPrompts: [{role: 'system', content: [{type: 'text', value: instruction}]}]}, promptOptions};
}
const flag = (key: string) => config[key] === 'true';
const debugToken = config.FIREBASE_APPCHECK_DEBUG_TOKEN?.trim();
const explicitDebug = !!debugToken && !['true', 'false', '1', '0'].includes(debugToken.toLowerCase());

export function getFirebaseStatus(): FirebaseStatus {
  const configured = !!(config.FIREBASE_API_KEY && config.FIREBASE_PROJECT_ID && config.FIREBASE_APP_ID &&
    config.FIREBASE_AUTH_DOMAIN && (config.FIREBASE_APPCHECK_SITE_KEY || explicitDebug));
  const cloudAllowed = configured && flag('FIREBASE_ALLOW_CLOUD');
  return { configured, cloudAllowed, metadataAllowed: cloudAllowed && flag('FIREBASE_ALLOW_METADATA_SYNC'),
    reason: !configured ? 'Firebase and App Check are not configured.' : !cloudAllowed ? 'Cloud audit is disabled in this build.' : 'Cloud audit is available on request.' };
}

export function modelRequest(envelope: VerifiedEnvelope): GenerateContentRequest {
  return {generationConfig: {temperature: 0.2, maxOutputTokens: 4096, responseMimeType: 'application/json'},
    safetySettings: [], systemInstruction: {role: 'system', parts: [{text: instruction}]},
    contents: [{role: 'user', parts: [{text: readVerifiedEnvelope(envelope)}]}]};
}
export function wireEvent(status: WireEvent['status'], payload: string, detail: string): WireEvent {
  return {id: crypto.randomUUID(), at: new Date().toISOString(), destination: 'Firebase AI Logic · generateContent',
    status, payload, bytes: new TextEncoder().encode(payload).length, piiMatches: 0, detail};
}
function requireCloud(options: AuditOptions): void {
  options.signal?.throwIfAborted();
  if (options.offline || !options.allowCloud || options.mode === 'only_on_device' || !getFirebaseStatus().cloudAllowed ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)) throw new Error('Cloud route unavailable.');
}

// The installed SDK falls through to its cloud client if it cannot create a
// Chrome adapter. Pass an already-aborted *cloud* signal as a second guard;
// on-device creation and prompting receive a separate, live signal.
export async function runDeviceReview(envelope: VerifiedEnvelope, upstream?: AbortSignal) {
  const browser = typeof window !== 'undefined' && (window as Window & {
    LanguageModel?: {availability(): Promise<string>}
  }).LanguageModel;
  if (!browser || await browser.availability() !== 'available') return;
  upstream?.throwIfAborted();
  const started = performance.now();
  const [{initializeApp, deleteApp}, ai] = await Promise.all([import('firebase/app'), import('firebase/ai')]);
  upstream?.throwIfAborted();
  // The SDK requires nonempty app options even for local inference. This app
  // intentionally has no service credentials, App Check, Auth or Remote Config.
  const app = initializeApp({apiKey: 'local-only', projectId: 'vaultbrief-local', appId: 'vaultbrief-local'},
    'vaultbrief-device-' + crypto.randomUUID());
  const finished = new AbortController();
  const signal = AbortSignal.any([finished.signal, AbortSignal.timeout(35_000), ...(upstream ? [upstream] : [])]);
  try {
    const service = ai.getAI(app, {backend: new ai.GoogleAIBackend()});
    const model = ai.getGenerativeModel(service, {mode: ai.InferenceMode.ONLY_ON_DEVICE,
      inCloudParams: {model: modelName}, onDeviceParams: deviceParams(signal)});
    const result = await model.generateContent(modelRequest(envelope), {signal: AbortSignal.abort()});
    signal.throwIfAborted();
    if (result.response.inferenceSource !== ai.InferenceSource.ON_DEVICE) throw new Error('Expected local inference.');
    const masked: string = JSON.parse(readVerifiedEnvelope(envelope)).document;
    return parseModelReview(result.response.text(), masked, 'on-device', 'Firebase AI Logic · on-device', started);
  } finally {
    finished.abort();
    await deleteApp(app);
  }
}

export async function runOnlineReview(envelope: VerifiedEnvelope, options: AuditOptions, tokenCount: number) {
  const started = performance.now();
  const deadline = AbortSignal.timeout(45_000);
  options = {...options, signal: options.signal ? AbortSignal.any([options.signal, deadline]) : deadline};
  const body = modelRequest(envelope);
  const payload = JSON.stringify(body);
  requireCloud(options);
  const [{initializeApp, deleteApp}, check, authSdk, ai] = await Promise.all([
    import('firebase/app'), import('firebase/app-check'), import('firebase/auth'), import('firebase/ai')]);
  requireCloud(options);
  const app = initializeApp({apiKey: config.FIREBASE_API_KEY, projectId: config.FIREBASE_PROJECT_ID,
    appId: config.FIREBASE_APP_ID, authDomain: config.FIREBASE_AUTH_DOMAIN, messagingSenderId: config.FIREBASE_MESSAGING_SENDER_ID},
    'vaultbrief-' + crypto.randomUUID());
  // App Check, Auth and Remote Config have setup methods without an AbortSignal
  // parameter. Tear down the scoped app on cancellation and check before each
  // subsequent operation. generateContent itself receives the same signal.
  let closing: Promise<void> | undefined;
  const close = () => closing ??= deleteApp(app).catch(() => undefined);
  const finished = new AbortController();
  const deviceSignal = AbortSignal.any([options.signal!, finished.signal]);
  const onAbort = () => { void close(); };
  options.signal!.addEventListener('abort', onAbort, {once:true});
  let attempted = false;
  let confirmed = false;
  try {
    // The SDK's built-in debug mode prints its secret to the console. A custom
    // provider exchanges the explicit token through the same official endpoint.
    if ((globalThis as {FIREBASE_APPCHECK_DEBUG_TOKEN?: unknown}).FIREBASE_APPCHECK_DEBUG_TOKEN) {
      throw new Error('Use the explicit build-time App Check configuration.');
    }
    requireCloud(options);
    const provider = explicitDebug ? new check.CustomProvider({getToken: async () => {
      requireCloud(options);
      const esc = encodeURIComponent;
      const url = 'https://firebaseappcheck.googleapis.com/v1/projects/' + esc(config.FIREBASE_PROJECT_ID!) +
        '/apps/' + esc(config.FIREBASE_APP_ID!) + ':exchangeDebugToken?key=' + esc(config.FIREBASE_API_KEY!);
      const response = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({debug_token: debugToken}), signal: options.signal});
      if (!response.ok) throw new Error('App Check rejected the configured debug token.');
      const data = await response.json() as {token?: unknown; ttl?: unknown};
      const ttl = typeof data.ttl === 'string' && /^(?:\d+)(?:\.\d+)?s$/.test(data.ttl) ? Number.parseFloat(data.ttl) * 1000 : 0;
      if (typeof data.token !== 'string' || !data.token || !Number.isFinite(ttl) || ttl <= 0) throw new Error('Invalid App Check response.');
      return {token: data.token, expireTimeMillis: Date.now() + ttl};
    }}) : new check.ReCaptchaEnterpriseProvider(config.FIREBASE_APPCHECK_SITE_KEY!);
    const appCheck = check.initializeAppCheck(app, {provider, isTokenAutoRefreshEnabled: false});
    await check.getToken(appCheck);
    requireCloud(options);
    const auth = authSdk.initializeAuth(app, {persistence: authSdk.inMemoryPersistence});
    if (!anonymousIdentity) {
      anonymousIdentity = authSdk.signInAnonymously(auth).then(result => result.user).catch(error => {
        anonymousIdentity = undefined;
        throw error;
      });
    }
    const identity = await anonymousIdentity;
    requireCloud(options);
    if (auth.currentUser !== identity) await authSdk.updateCurrentUser(auth, identity);
    const user = auth.currentUser;
    if (!user) throw new Error('Anonymous authentication did not establish an audit owner.');
    anonymousIdentity = Promise.resolve(user);
    requireCloud(options);
    let limit = 100_000;
    try {
      const rc = await import('firebase/remote-config');
      if (await rc.isSupported()) {
        requireCloud(options);
        const remote = rc.getRemoteConfig(app);
        remote.defaultConfig = {vaultbrief_max_payload_chars: limit};
        remote.settings.fetchTimeoutMillis = 4500;
        await rc.fetchAndActivate(remote);
        const value = rc.getNumber(remote, 'vaultbrief_max_payload_chars');
        if (Number.isSafeInteger(value) && value > 0) limit = Math.min(limit, value);
      }
    } catch { /* Local limits apply if Remote Config is unavailable. */ }
    requireCloud(options);
    if (payload.length > limit) throw new Error('The masked review exceeds the configured request limit.');
    const service = ai.getAI(app, {backend: new ai.GoogleAIBackend()});
    const mode = options.mode === 'prefer_on_device' ? ai.InferenceMode.PREFER_ON_DEVICE : ai.InferenceMode.ONLY_IN_CLOUD;
    const model = ai.getGenerativeModel(service, {mode, inCloudParams: {model: modelName}, onDeviceParams: deviceParams(deviceSignal)},
      {timeout: 35_000});
    attempted = true;
    const result = await model.generateContent(body, {signal: options.signal});
    const source = result.response.inferenceSource;
    if (source !== ai.InferenceSource.ON_DEVICE && source !== ai.InferenceSource.IN_CLOUD) throw new Error('Unrecognized Firebase inference source.');
    confirmed = true;
    const onDevice = source === ai.InferenceSource.ON_DEVICE;
    options.onWire(onDevice ? wireEvent('on-device', '', 'Firebase AI Logic returned ON_DEVICE. No document request was sent to Gemini.') :
      wireEvent('sent', payload, 'Firebase AI Logic returned IN_CLOUD for this masked request.'));
    requireCloud(options);
    const masked: string = JSON.parse(readVerifiedEnvelope(envelope)).document;
    const audit = parseModelReview(result.response.text(), masked, onDevice ? 'on-device' : 'cloud',
      onDevice ? 'Firebase AI Logic · on-device' : modelName, started);
    if (onDevice) return audit;
    if (getFirebaseStatus().metadataAllowed) {
      try {
        const db = await import('firebase/firestore/lite');
        requireCloud(options);
        await db.addDoc(db.collection(db.getFirestore(app), 'users', user.uid, 'audits'), {
          schemaVersion: 1, riskCount: audit.clauses.length, highestRiskScore: Math.max(0, ...audit.clauses.map(c => c.score)),
          criticalCount: audit.clauses.filter(c => c.severity === 'critical').length,
          cautionCount: audit.clauses.filter(c => c.severity === 'caution').length,
          tokenCount: Math.max(0, Math.min(100_000, Math.trunc(tokenCount))), route: 'cloud', createdAt: db.serverTimestamp()
        });
      } catch { /* Optional metadata storage cannot invalidate a completed audit. */ }
    }
    return audit;
  } catch (error) {
    if (!confirmed) options.onWire(wireEvent(attempted ? 'failed' : 'blocked', attempted ? payload : '',
      attempted ? 'The SDK request failed. Network delivery is unconfirmed.' : 'Cloud setup did not complete. No audit payload was handed to the SDK.'));
    throw error;
  } finally {
    finished.abort();
    options.signal!.removeEventListener('abort', onAbort);
    await close();
  }
}
