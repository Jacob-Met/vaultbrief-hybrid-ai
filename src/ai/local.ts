import { assertAnchoredEdit } from './anchors';
import type { AuditResult, DocumentKind, RiskClause, Severity } from '../core/types';

interface ReviewRule {
  match: RegExp;
  billingOnly?: boolean;
  title: string;
  category: string;
  severity: Severity;
  score: number;
  rationale: string;
  replacement: string;
}
const rules: ReviewRule[] = [
  {match: /(?:does|shall|will) not (?:automatically renew|renew automatically)|renewal requires (?:the )?(?:mutual written (?:consent|agreement)|written agreement (?:by|of) both parties)/i,
    title: 'Affirmative renewal required', category: 'Term & notice', severity: 'clean', score: 8,
    rationale: 'The quoted language expressly prevents renewal by default. Confirm there is no conflicting automatic-renewal clause elsewhere.', replacement: ''},
  {match: /unaided memory|residual (?:information|knowledge).*(?:may|can|use)/i, title: 'Residual knowledge rights', category: 'Confidentiality', severity: 'critical', score: 89,
    rationale: 'The memory exception permits unrestricted reuse of information learned during the evaluation. Check whether it would defeat the permitted-purpose restriction.',
    replacement: 'The recipient may use confidential information only for the stated evaluation. Retention in memory does not create a license or an exception to the restrictions on use.'},
  {match: /(?:confidentiality|obligations?).{0,85}expir.{0,65}trade secrets?/i, title: 'Trade-secret protection expires', category: 'Confidentiality', severity: 'caution', score: 77,
    rationale: 'A single expiry date can end contractual protection for information that still qualifies as a trade secret.',
    replacement: 'Ordinary confidential information remains protected for the agreed term. Qualifying trade secrets remain protected for as long as they retain that status under applicable law.'},
  {match: /liquidated damages/i, title: 'Fixed damages for breach', category: 'Remedies', severity: 'caution', score: 65,
    rationale: 'Review how the fixed amount was calculated and which breaches trigger it.',
    replacement: 'The parties will agree on a documented, proportionate measure of anticipated loss for each specified breach.'},
  {billingOnly: true, match: /(?:appeal|reconsideration).{0,80}within/i, title: 'Appeal deadline', category: 'Appeal rights', severity: 'caution', score: 62,
    rationale: 'Record the stated response window and confirm when it starts, which documents are required, and where the plan accepts appeals.',
    replacement: 'Review requested: please confirm the applicable filing deadline, the date it begins, and the channel for submitting an appeal and supporting documents.'},
  {billingOnly: true, match: /(?:does not|fails to) (?:identify|explain|itemize).{0,75}(?:billing code|fee|charge)/i, title: 'Missing billing detail', category: 'Claim documentation', severity: 'caution', score: 67,
    rationale: 'A missing billing code or calculation makes it difficult to reconcile the additional charge with the plan determination.',
    replacement: 'Review requested: please provide the procedure or billing code, contracted allowance, plan adjustment, and basis for the additional member charge.'},
  {match: /holdover.{0,65}(?:twice|double|increase)/i, title: 'Holdover rent increase', category: 'Holdover', severity: 'caution', score: 66,
    rationale: 'Check the rent multiplier and how it interacts with renewal or transition delays.',
    replacement: 'A holdover requires written consent and an agreed short-term rent schedule, with the applicable rate stated before the original term expires.'},
  {match: /indemnif|hold harmless/i, title: 'Indemnity exposure', category: 'Liability', severity: 'critical', score: 88,
    rationale: 'Check who bears defense costs and whether the obligation extends beyond claims caused by the responsible party.',
    replacement: 'Each party will indemnify the other against third-party claims to the extent caused by its own material breach, negligence, or willful misconduct, with prompt notice and a reasonable opportunity to defend.'},
  {match: /(?:assign|transfer|own|vest).{0,100}(?:intellectual property|inventions?|work product|all rights)|(?:intellectual property|inventions?|work product).{0,100}(?:assign|transfer|own|vest)|works? (?:made )?for hire/i, title: 'Ownership of existing work', category: 'Intellectual property', severity: 'critical', score: 92,
    rationale: 'Broad assignment language can capture tools and inventions created independently of this engagement.',
    replacement: 'Each party retains its pre-existing and independently developed intellectual property. Ownership of specifically commissioned deliverables transfers only as expressly identified in a signed statement of work.'},
  {match: /(?:automatic(?:ally)?|successive|evergreen).{0,65}(?:renew|extend|term)|(?:renew|extend).{0,50}(?:automatic|successive)/i, title: 'Automatic renewal', category: 'Term & notice', severity: 'caution', score: 72,
    rationale: 'A missed notice window can commit the parties to another term. Confirm when notice is due and how it must be delivered.',
    replacement: 'The term expires on its stated end date. Renewal requires written agreement by both parties after they review the proposed term, pricing, and notice requirements.'},
  {match: /unlimited liability|liabilit.{0,60}(?:without (?:any )?(?:limit|cap)|uncapped)|uncapped (?:liability|damages)|no (?:limit|cap) on.{0,40}liabilit/i, title: 'Uncapped exposure', category: 'Liability', severity: 'critical', score: 86,
    rationale: 'The potential obligation may exceed the value of the transaction. Review the cap and any negotiated exceptions.',
    replacement: 'The parties will specify a mutual aggregate liability cap and expressly list any narrowly defined exceptions in a signed schedule.'},
  {match: /perpetu(?:al|ity)|(?:confidentiality|obligations?).{0,80}(?:indefinitely|without expiration)|in perpetuum/i, title: 'Open-ended obligations', category: 'Confidentiality', severity: 'caution', score: 68,
    rationale: 'Review whether ordinary confidential material needs the same protection period as a qualifying trade secret.',
    replacement: 'The parties will agree a defined protection period for ordinary confidential information. Trade secrets remain protected for as long as they qualify under applicable law.'},
  {match: /(?:operating (?:expenses|costs)|common.area maintenance|capital (?:costs|improvements|expenditures)|pass.through|all repairs|structural repairs)/i, title: 'Unbounded property charges', category: 'Lease costs', severity: 'caution', score: 75,
    rationale: 'Check which costs the tenant bears, what records support them, and whether exceptional building work is excluded.',
    replacement: 'The tenant will pay only its documented share of agreed operating expenses. Capital improvements and structural repairs require a separate written agreement; the tenant may inspect supporting records.'},
  {match: /(?:personally guarantees?|personal guarant(?:ee|y)|jointly and severally liable)/i, title: 'Personal guarantee', category: 'Lease security', severity: 'critical', score: 90,
    rationale: 'A personal guarantee can extend the obligation beyond the named tenant. Review its scope, cap, and release conditions.',
    replacement: 'Any guarantee must be documented separately and identify the guarantor, maximum exposure, end date, and conditions for release.'},
  {billingOnly: true, match: /(?:out.of.network|balance bill|not covered|non.covered|deni(?:ed|al)|duplicate (?:charge|bill)|administrative fee|processing fee|facility fee)/i, title: 'Charge requires reconciliation', category: 'Billing review', severity: 'caution', score: 73,
    rationale: 'Compare the item with the provider bill, plan explanation, and any supporting claim records before treating it as payable.',
    replacement: 'Review requested: please itemize this charge, identify the coverage or adjustment applied, and explain how to request reconsideration.'},
  {match: /(?:late (?:fee|charge)|non.refundable|unilateral(?:ly)?|sole discretion|without (?:(?:prior|advance) )?notice|without (?:the )?(?:other party.s )?consent)/i, title: 'One-sided discretion or fee', category: 'Commercial terms', severity: 'caution', score: 70,
    rationale: 'Check whether changes or charges can apply without advance notice, an agreed limit, or an opportunity to object.',
    replacement: 'Material changes and non-standard charges require advance written notice and mutual agreement before they take effect.'},
  {billingOnly: true, match: /(?:patient responsibility|amount (?:owed|due)|you (?:may )?owe|member responsibility)/i, title: 'Verify member responsibility', category: 'Billing review', severity: 'caution', score: 55,
    rationale: 'An explanation of benefits records a claim decision. Reconcile the listed amount with the provider’s itemized statement and prior payments.',
    replacement: 'Review requested: please reconcile the stated member responsibility with the allowed amount, insurer payment, adjustments, and payments already received.'},
];

export function analyzeLocally(masked: string, kind: DocumentKind): AuditResult {
  const startTime = performance.now();
  const clauses: RiskClause[] = [];
  const billing = kind === 'eob' || (kind === 'custom' && /(?:patient|insurance|coverage|claim number|benefits|facility fee|provider bill)/i.test(masked));
  // Keep offsets in UTF-16, the same indexing scheme as String.slice and the editor.
  // A PDF line wrap has the same UTF-16 width in this search view. Hard page
  // and paragraph breaks remain boundaries; every edit still quotes raw source.
  const searchView = masked.replace(/(?<=[^.!?\r\n\f\u2028\u2029])(?:\r\n|[\n\r\u2028])(?=[ \t]*\p{Ll})/gu, s => ' '.repeat(s.length))
    .replace(/[\r\f\u2028\u2029]/g, '\n');
  const sentences = searchView.matchAll(/[^\n.!?]+(?:[.!?]+(?=\s|$)|(?=[\n]|$))|[^\n]+?(?:[.!?](?=\s|$)|(?=[\n]|$))/gu);
  for (const sentence of sentences) {
    const start = sentence.index + sentence[0].length - sentence[0].trimStart().length;
    const original = masked.slice(start, start + sentence[0].trim().length);
    const folded = original.normalize('NFKC').replace(/\u00ad/g, '').replace(/\s+/g, ' ');
    const joined = original.normalize('NFKC').replace(/[-\u00ad][ \t]*[\r\n\u2028]+[ \t]*(?=\p{Ll})/gu, '').replace(/\s+/g, ' ');
    const rule = rules.find(candidate => (!candidate.billingOnly || billing) && (candidate.match.test(folded) || candidate.match.test(joined)));
    if (!rule || original.length < 8) continue;
    clauses.push({id: 'local-' + start, title: rule.title, category: rule.category, severity: rule.severity,
      score: rule.score, original, replacement: rule.severity === 'clean' ? original : rule.replacement, rationale: rule.rationale,
      reference: 'Line ' + (masked.slice(0, start).split('\n').length), start, end: start + original.length});
    if (clauses.length === 100) break;
  }
  // Only connect two findings when both have exact evidence in this document.
  const links: [string, string, string][] = [
    ['Residual knowledge rights', 'Trade-secret protection expires', 'The memory exception and expiry operate together: review both before relying on the confidentiality term.'],
    ['Automatic renewal', 'One-sided discretion or fee', 'A notice deadline can lock in another term before the customer knows the new fees. Review both clauses together.'],
    ['Ownership of existing work', 'Indemnity exposure', 'Check whether responsibility for claims extends to rights transferred or controlled by the other party.'],
    ['Personal guarantee', 'Unbounded property charges', 'The guarantee may cover variable charges. Review the guarantee cap against the expense definition.'],
    ['Automatic renewal', 'Holdover rent increase', 'Check when a renewal takes effect and when the holdover rate starts, so a missed deadline has a clear consequence.'],
    ['Charge requires reconciliation', 'Missing billing detail', 'Obtain the missing code before reconciling the disputed charge.'],
    ['Charge requires reconciliation', 'Appeal deadline', 'Check the appeal window while requesting an explanation of this charge.']
  ];
  for (const [left, right, note] of links) {
    const first = clauses.find(c => c.title === left);
    const second = clauses.find(c => c.title === right);
    if (first && second) {
      first.rationale += ' ' + note + ' See ' + second.reference.toLowerCase() + '.';
      second.rationale += ' See also ' + first.reference.toLowerCase() + ' (' + first.title.toLowerCase() + ').';
    }
  }
  const count = clauses.filter(c => c.severity !== 'clean').length;
  const topic = kind === 'eob' ? 'billing' : 'document';
  return {clauses, summary: count ? count + ' ' + topic + ' passage' + (count === 1 ? ' merits' : 's merit') + ' closer review.'
    : clauses.length ? 'The matched language contains an explicit safeguard. Review the rest of the document for conflicting terms.'
    : 'No configured review rule matched this document. Other issues may still warrant review.',
    route: 'local-rules', elapsedMs: performance.now() - startTime, model: 'Local Hybrid Demo · clause rules'};
}

export function applyExactReplacements(masked: string, clauses: readonly RiskClause[], acceptedIds: readonly string[], renderText: (text: string) => string = text => text): string {
  const ids = new Set(acceptedIds);
  const selected = clauses.filter(clause => ids.has(clause.id)).sort((a, b) => a.start - b.start);
  if (selected.length !== ids.size) throw new Error('A selected edit does not belong to this audit.');
  let cursor = 0;
  const result: string[] = [];
  for (const clause of selected) {
    if (clause.start < cursor) throw new Error('Two selected edits overlap.');
    assertAnchoredEdit(masked, clause);
    result.push(renderText(masked.slice(cursor, clause.start)), renderText(clause.replacement));
    cursor = clause.end;
  }
  return result.join('') + renderText(masked.slice(cursor));
}
