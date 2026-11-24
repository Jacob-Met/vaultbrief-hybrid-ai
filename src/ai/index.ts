import type { AuditOptions, AuditResult, ShieldResult } from '../core/types';
import { prepareVerifiedEnvelope, readVerifiedEnvelope, verifyOutbound } from '../privacy';
import { getFirebaseStatus, modelRequest, runCloudReview, wireEvent } from '../firebase';
import { analyzeLocally } from './local';
import { onDeviceReview, parseModelReview } from './model';

export { analyzeLocally, applyExactReplacements } from './local';
export { exportMemo } from './memo';

export async function analyzeDocument(shield: ShieldResult, options: AuditOptions): Promise<AuditResult> {
  const started = performance.now();
  options.signal?.throwIfAborted();
  const local = (reason: string): AuditResult => ({...analyzeLocally(shield.masked, options.kind), fallbackReason: reason});
  let envelope: ReturnType<typeof prepareVerifiedEnvelope>;
  try {
    envelope = prepareVerifiedEnvelope(shield, options.kind);
  } catch {
    options.onWire(wireEvent('blocked', '', 'Privacy verification blocked the model payload.'));
    return local('The shield could not verify the model payload. Local review only.');
  }
  const payload = JSON.stringify(modelRequest(envelope));
  const verification = verifyOutbound(payload, shield);
  if (!verification.safe) {
    options.onWire({...wireEvent('blocked', '', 'A known identifier matched the request. Its contents were withheld.'), piiMatches: verification.leaks});
    return local('The outbound verification found a match. Local review only.');
  }
  options.onWire(wireEvent('prepared', payload, 'Verified model request preview. No network transmission recorded.'));
  if (options.mode !== 'only_in_cloud' || options.offline) {
    try {
      const output = await onDeviceReview(readVerifiedEnvelope(envelope), options.signal);
      options.signal?.throwIfAborted();
      if (output) return parseModelReview(output, shield.masked, 'on-device', 'Chrome on-device language model', started);
    } catch { options.signal?.throwIfAborted(); }
  }
  const status = getFirebaseStatus();
  const blocked = options.offline ? 'Airplane Mode is enabled.' : options.mode === 'only_on_device' ? 'On-device mode is selected.' :
    !options.allowCloud ? 'Cloud processing requires an explicit request.' : !status.cloudAllowed ? status.reason :
    (typeof navigator !== 'undefined' && navigator.onLine === false) ? 'The browser is offline.' : '';
  if (blocked) {
    if (options.allowCloud && options.mode !== 'only_on_device') options.onWire(wireEvent('blocked', '', blocked));
    return local(blocked);
  }
  try { return await runCloudReview(envelope, options, shield.entities.length); }
  catch { options.signal?.throwIfAborted(); return local('Cloud review could not complete or validate its findings. Showing local clause rules.'); }
}
