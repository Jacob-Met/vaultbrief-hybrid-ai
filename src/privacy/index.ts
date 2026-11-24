import type { DocumentKind, PiiKind, PrivacyEntity, ShieldResult, WireVerification } from '../core/types';
import { candidates, type Candidate } from './patterns';
import { findLocalEntities, getNanoStatus } from './nano';
export { getNanoStatus };
export { SAMPLE_DOCUMENTS } from './samples';

const issued = new WeakMap<ShieldResult, ReadonlyMap<string,string>>();
const prefixes: Record<PiiKind, string> = { person:'PERSON', company:'PARTY', ssn:'SSN', ein:'EIN', account:'ACCT', iban:'IBAN', address:'ADDR', email:'EMAIL', phone:'PHONE', amount:'AMT', date:'DATE', identifier:'ID', custom:'PRIVATE' };

function partyCode(index: number): string {
  let suffix = '';
  for (let n = index; n > 0; n = Math.floor((n - 1) / 26)) suffix = String.fromCharCode(65 + (n - 1) % 26) + suffix;
  return suffix;
}

export function shieldDocument(original: string, options: {extraSensitive?: string[]} = {}): ShieldResult {
  const start = performance.now();
  if (original.length > 1_000_000) throw new Error('Document exceeds the local shield limit.');
  const intervals: Candidate[] = [];
  const matches = candidates(original, options.extraSensitive ?? []);
  for (const match of matches) {
    const span = {...match};
    const last = intervals.at(-1);
    if (last && span.start < last.end) {
      if (span.end > last.end) last.end = span.end;
      if (span.priority < last.priority) { last.kind = span.kind; last.priority = span.priority; }
    } else intervals.push(span);
  }
  const counts = new Map<PiiKind,number>();
  const byValue = new Map<string,PrivacyEntity>();
  const reserved = new Set(original.match(/\[[A-Z][A-Z0-9_]{1,63}\]/g) ?? []);
  const fragments: string[] = [];
  let cursor = 0;
  for (const {start: from, end, kind} of intervals) {
    const value = original.slice(from,end);
    let entity = byValue.get(value);
    if (!entity) {
      let number = counts.get(kind) ?? 0;
      let token: string;
      do {
        number++;
        token = '[' + prefixes[kind] + '_' + (kind === 'company' ? partyCode(number) : String(number).padStart(2,'0')) + ']';
      } while (reserved.has(token));
      counts.set(kind, number);
      entity = { kind, value, token, spans: [] };
      byValue.set(value,entity);
    }
    entity.spans.push(Object.freeze({start:from,end}));
    fragments.push(original.slice(cursor,from), entity.token);
    cursor = end;
  }
  fragments.push(original.slice(cursor));
  const entities = [...byValue.values()];
  for (const entry of entities) { Object.freeze(entry.spans); Object.freeze(entry); }
  Object.freeze(entities);
  const warnings = ['Review masked text for identifiers the local detector may miss.'];
  Object.freeze(warnings);
  const result: ShieldResult = Object.freeze({ original, masked:fragments.join(''), entities, warnings, elapsedMs:performance.now()-start, nanoStatus:'unavailable' });
  // Preserve nested candidates as well as the merged vault entries for wire checks.
  const terms = new Map<string,string>();
  let interval = 0;
  for (const match of matches) {
    while (intervals[interval]!.end <= match.start) interval++;
    const merged = intervals[interval]!;
    const entity = byValue.get(original.slice(merged.start,merged.end))!;
    terms.set(canonical(original.slice(match.start,match.end)),entity.token);
    terms.set(canonical(entity.value),entity.token);
  }
  issued.set(result,terms);
  return result;
}

export function rehydrate(text: string, shield: ShieldResult): string {
  const values = new Map(shield.entities.map(entity => [entity.token,entity.value]));
  return text.replace(/\[[A-Z][A-Z0-9_]{1,63}\]/g, token => values.get(token) ?? token);
}

function canonical(text: string): string {
  return text.normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
}

export function verifyOutbound(payload: string, shield: ShieldResult): WireVerification {
  if (!issued.has(shield) || payload.length > 2_000_000) return {safe:false, leaks:0, findings:['Invalid verification input.']};
  let decoded = payload;
  for (let i=0; i<4; i++) {
    const next = decoded.replace(/\\u([a-fA-F0-9]{4})/g, (_,hex:string) => String.fromCharCode(parseInt(hex,16)))
      .replace(/%[a-f0-9]{2}(?:%[a-f0-9]{2})*/gi, sequence => { try { return decodeURIComponent(sequence); } catch { return sequence; } })
      .replace(/\\(["\\/])/g,'$1');
    if (next === decoded) break;
    decoded = next;
  }
  const content = canonical(decoded);
  const matches = new Set<string>();
  for (const [value, token] of issued.get(shield)!) if (content.includes(value)) matches.add(token);
  // Look for high-confidence identifiers introduced after masking, including encoded values.
  const strong = new Set<PiiKind>(['email','phone','ssn','ein','iban','address','amount','date','account']);
  for (const candidate of candidates(decoded.replace(/\[[A-Z][A-Z0-9_]{1,63}\]/g,' '),[])) {
    if (strong.has(candidate.kind)) matches.add('Residual ' + candidate.kind);
  }
  const findings = [...matches];
  return {safe:findings.length === 0, leaks:findings.length, findings};
}

export interface VerifiedEnvelope { readonly json: string }
const envelopes = new WeakSet<VerifiedEnvelope>();
const kinds = new Set<DocumentKind>(['nda','msa','lease','eob','custom']);

export function prepareVerifiedEnvelope(shield: ShieldResult, kind: DocumentKind): VerifiedEnvelope {
  if (!issued.has(shield) || !kinds.has(kind) || !shield.masked.trim()) throw new Error('Local shield verification is required.');
  const json = JSON.stringify({kind, document:shield.masked});
  if (!verifyOutbound(json,shield).safe) throw new Error('Known sensitive content failed outbound verification.');
  const envelope = Object.freeze({json});
  envelopes.add(envelope);
  return envelope;
}

export function readVerifiedEnvelope(envelope: VerifiedEnvelope): string {
  if (!envelopes.has(envelope)) throw new Error('Unverified transport envelope.');
  return envelope.json;
}

export async function enhanceShieldWithNano(shield: ShieldResult, signal?: AbortSignal): Promise<ShieldResult> {
  if (!issued.has(shield)) throw new Error('Local shield verification is required.');
  const start = performance.now();
  const analysis = await findLocalEntities(shield.masked,signal);
  const extra = shield.entities.filter(entity => entity.kind === 'custom').map(entity => entity.value);
  const result = analysis.values.length ? shieldDocument(shield.original, {extraSensitive:[...extra,...analysis.values]}) : shield;
  const enhanced = Object.freeze({...result, elapsedMs:shield.elapsedMs + performance.now()-start, nanoStatus:analysis.status});
  issued.set(enhanced,issued.get(result)!);
  return enhanced;
}
