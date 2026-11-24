import type { PiiKind } from '../core/types';
import { detectionView } from './fold';
import { addAliases } from './aliases';
import { wrappedView } from './wraps';
export interface Candidate { start: number; end: number; kind: PiiKind; priority: number }
const legalHeadings = new Set([
  'tax id', 'member id', 'account number', 'governing law', 'exclusive jurisdiction', 'material adverse change', 'force majeure', 'non-disclosure agreement',
  'intellectual property', 'intellectual property rights', 'contracting parties', 'commercially reasonable efforts',
  'any commercially reasonable efforts', 'limitation of liability', 'confidential information', 'disclosing party',
  'receiving party', 'entire agreement', 'third party', 'third parties', 'data protection', 'mutual indemnification',
  'payment terms', 'dispute resolution', 'service levels', 'automatic renewal', 'personal guarantee', 'operating expenses',
  'claims processing', 'notice period', 'term and termination', 'insurance requirements', 'authorized representative',
]);
const patterns: [PiiKind, RegExp][] = [
  ['custom', /\[[A-Z][A-Z0-9_]{1,63}\]/g],
  ['email', /[\p{L}\d.!#$%&'*+/=?^_\x60{|}~-]{1,64}@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu],
  ['email', /[\p{L}\d._%+-]{1,64}[ \t]*(?:\[at\]|\(at\)|@)[ \t]*[\p{L}\d-]+(?:(?:[ \t]*(?:\[dot\]|\(dot\))[ \t]*|[ \t]+\.[ \t]+|\.)[\p{L}\d-]+)+/giu],
  ['address', /\b\d{1,6}\s+(?:[A-Za-z0-9.'-]+[ \t]+){1,6}(?:Avenue|Ave|Street|St|Road|Rd|Lane|Ln|Court|Ct|Drive|Dr|Boulevard|Blvd|Way|Place|Pl)\b\.?(?:[,\s]+(?:Suite|Apt|Unit|#)\s*[\w-]+)?(?:,[ \t]+[A-Za-z .'-]+,[ \t]+[A-Z]{2}[ \t]+\d{5}(?:-\d{4})?)?/gi],
  ['iban', /\b[A-Z]{2}\d{2}(?:[ \t]?[A-Z0-9]{4}){2,7}(?:[ \t]?[A-Z0-9]{1,3})?\b/g],
  ['ssn', /\b\d{3}[- ]\d{2}[- ]\d{4}\b/g],
  ['ein', /\b\d{2}-\d{7}\b/g],
  ['date', /\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})\b/g],
  ['date', /\b(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?[ \t]+\d{1,2}(?:st|nd|rd|th)?(?:,[ \t]*|[ \t]+)\d{4}|\d{1,2}[ \t]+(?:Jan\w*|Feb\w*|Mar\w*|Apr\w*|May|Jun\w*|Jul\w*|Aug\w*|Sep\w*|Oct\w*|Nov\w*|Dec\w*)[ \t]+\d{4})\b/gi],
  ['amount', /(?:(?:[$€£¥]|(?:USD|EUR|GBP|CAD|AUD|JPY)\b)[ \t]*\d[\d,]*(?:\.\d+)?(?:[ \t]+(?:thousand|million|billion))?|\b\d[\d,]*(?:\.\d+)?[ \t]+(?:dollars|euros|pounds|USD|EUR|GBP)\b)/gi],
  ['phone', /(?<!\w)(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\)|\d{3})[ .-]?\d{3}[ .-]?\d{4}\b/g],
  ['account', /(?:\b(?:account|acct|routing|bank)(?:[ \t]+(?:number|no\.?|ID))?[ \t]*[:#]?[ \t]*)([A-Z0-9][A-Z0-9-]*\d[A-Z0-9-]*)\b/gi],
  ['identifier', /(?:\b(?:member|claim|patient|invoice|policy|reference|subscriber|tax|employee|passport|licen[cs]e|SSN)(?:[ \t]+(?:number|no\.?|ID))?[ \t]*[:#]?[ \t]*)([A-Z0-9][A-Z0-9-]*\d[A-Z0-9-]*)\b/gi],
  ['company', /(?:\b[\p{Lu}][\p{L}\d'’&.-]*[ \t]+(?:&[ \t]+)?){1,7}(?:LLC|L\.L\.C\.|Inc\.?|Corp\.?|Corporation|Ltd\.?|Limited|LLP|PLC|GmbH)\b\.?/gu],
  ['person', /(?:\b(?:patient|guarantor|signatory|contact|employee|borrower|physician|signed by)[ \t]*:[ \t]*)([\p{L}][\p{L}'’-]*(?:[ \t]+[\p{L}][\p{L}'’-]*){0,3})/giu],
  ['person', /(?<![\p{L}\p{M}])(?:\p{Lu}[\p{Ll}\p{M}]+(?:[’'-]\p{L}[\p{L}\p{M}]*)?[ \t]+){1,3}\p{Lu}[\p{L}\p{M}’'-]+(?![\p{L}\p{M}])/gu],
  ['identifier', /\b(?:\d[ -]?){8,18}\d\b/g],
];

export function candidates(text: string, extra: readonly string[], aliases = false): Candidate[] {
  const spans: Candidate[] = [];
  for (const value of extra) {
    if (!value) continue;
    let start = text.indexOf(value);
    while (start >= 0) {
      spans.push({ start, end:start + value.length, kind:'custom', priority:0 });
      start = text.indexOf(value, start + value.length);
    }
  }
  const view = detectionView(text);
  const possibleEmail = /@|\[at\]|\(at\)/i.test(view.text);
  for (const [index, [kind, pattern]] of patterns.entries()) {
    if (kind === 'email' && !possibleEmail) continue;
    for (const match of view.text.matchAll(pattern)) {
      const capture = match[1] ?? match[0];
      const value = kind === 'person' && match[1] ? capture.split(/[ \t]+(?:shall|will|must|may|agrees?|signs?|certifies|has|is|at|for|of|and)\b/i)[0]! : capture;
      if (kind === 'person' && !match[1] && legalHeadings.has(value.toLowerCase())) continue;
      if (kind === 'person' && /^(?:Effective|Dated|Signed|From|To|Attn|Dear|Witness|By) (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*$/i.test(value)) continue;
      const start = match.index! + match[0].length - capture.length;
      const from = view.starts?.[start] ?? start;
      const end = view.ends?.[start + value.length - 1] ?? start + value.length;
      spans.push({start:from, end, kind, priority:index + 1});
    }
  }
  const wrapped = wrappedView(view.text);
  if (wrapped) {
    for (const [index,[kind,pattern]] of patterns.entries()) {
      if (!['email','ssn','ein','iban','account','identifier','phone'].includes(kind)) continue;
      if (kind === 'email' && !possibleEmail) continue;
      for (const match of wrapped.text.matchAll(pattern)) {
        const value = match[1] ?? match[0];
        const end = match.index! + match[0].length;
        const range = wrapped.crossing(end-value.length,end);
        if (range) spans.push({kind,priority:index+1,start:view.starts?.[range.start] ?? range.start,end:view.ends?.[range.end-1] ?? range.end});
      }
    }
  }
  if (aliases) addAliases(text,spans);
  return spans.sort((a,b) => a.start - b.start || b.end - a.end || a.priority - b.priority);
}
