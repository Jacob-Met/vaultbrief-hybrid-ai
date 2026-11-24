import type { PiiKind, WireVerification } from '../core/types';
import { candidates } from './patterns';
import { foldIdentity } from './fold';

export function canonical(text: string): string {
  return foldIdentity(text)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

const escapedControls: Record<string,string> = { n:'\n',r:'\r',t:'\t',b:'\b',f:'\f' };
const strongKinds = new Set<PiiKind>(['email','phone','ssn','ein','iban','address','amount','date','account']);

function decodeLayer(text: string): string {
  return text.replace(/\\u([a-fA-F0-9]{4})/g, (_,hex:string) => String.fromCharCode(parseInt(hex,16)))
    .replace(/%[a-f0-9]{2}(?:%[a-f0-9]{2})*/gi, sequence => {
      try { return decodeURIComponent(sequence); } catch { return sequence; }
    })
    .replace(/\\(["\\/nrtbf])/g, (_,char:string) => escapedControls[char] ?? char);
}

export function inspectPayload(payload: string, terms: ReadonlyMap<string,string>, manual: ReadonlySet<string>): WireVerification {
  const tokens = new Set(terms.values());
  let decoded = payload;
  const forms = new Set<string>();
  const matches = new Set<string>();
  for (let depth = 0; depth <= 6; depth++) {
    const withoutIssued = decoded.replace(/\[[A-Z][A-Z0-9_]{1,63}\]/g, token => tokens.has(token) ? ' ' : token);
    forms.add(canonical(withoutIssued));
    if (withoutIssued.includes('+')) forms.add(canonical(withoutIssued.replaceAll('+',' ')));
    const next = decodeLayer(decoded);
    if (next === decoded) break;
    if (depth === 6) return {safe:false, leaks:0, findings:['Unsupported nesting of encoded text.']};
    decoded = next;
  }
  for (const form of forms) {
    const words = new Set(form.match(/[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*/gu) ?? []);
    // Compare account numbers only against digit runs. Comparing each one
    // against an entire statement otherwise makes large ledgers quadratic.
    const digits = [...new Set(form.match(/\d+/g) ?? [])];
    for (const [value, token] of terms) {
      if (/^\d+$/.test(value)) {
        if (digits.some(run => run.includes(value))) matches.add(token);
        continue;
      }
      const singleWord = /^[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*$/u.test(value);
      if (singleWord && !manual.has(value) ? words.has(value) : form.includes(value)) matches.add(token);
    }
  }

  // SDK instructions and JSON keys may be capitalized. Only high-confidence
  // typed patterns supplement the vault check over the complete wrapper.
  const withoutTokens = decoded.replace(/\[[A-Z][A-Z0-9_]{1,63}\]/g,' ');
  for (const candidate of candidates(withoutTokens, [])) {
    if (strongKinds.has(candidate.kind)) matches.add('Residual ' + candidate.kind);
  }
  const findings = [...matches];
  return {safe:findings.length === 0, leaks:findings.length, findings};
}
