import { expect, test } from 'bun:test';
import { prepareVerifiedEnvelope, SAMPLE_DOCUMENTS, shieldDocument } from '../privacy';
import { modelRequest } from '../firebase';
import { analyzeDocument, exportMemo } from './index';
import { parseModelReview } from './model';
import type { WireEvent } from '../core/types';

for (const sample of SAMPLE_DOCUMENTS) {
  test(sample.id + ' offline review, wire proof and memo', async () => {
    const shield = shieldDocument(sample.text);
    const events: WireEvent[] = [];
    const audit = await analyzeDocument(shield, {mode: 'only_on_device', offline: true, allowCloud: false,
      kind: sample.kind, onWire: e => events.push(e)});
    expect(audit.route).toBe('local-rules');
    expect(audit.clauses.length).toBeGreaterThan(0);
    expect(events.map(e => e.status)).toEqual(['prepared']);
    const payload = events[0]!.payload;
    expect(JSON.parse(JSON.parse(payload).contents[0].parts[0].text).document).toBe(shield.masked);
    for (const raw of sample.sensitiveValues) expect(payload.toLowerCase()).not.toContain(raw.toLowerCase());
    for (const format of ['html', 'md'] as const) {
      const memo = exportMemo({title: 'Private patient title', original: sample.text, shield, audit,
        acceptedIds: [audit.clauses[0]!.id], anonymized: true, format});
      expect(memo.content).not.toContain('Private patient title');
      expect(memo.content).toContain('Accepted replacement');
      for (const raw of sample.sensitiveValues) expect(memo.content.toLowerCase()).not.toContain(raw.toLowerCase());
    }
  });
}
test('transport requires an issued envelope and all three routes honor consent and configuration', async () => {
  expect(() => modelRequest({json: '{"document":"private material"}'})).toThrow();
  const shield = shieldDocument('A contract automatically renews annually.');
  expect(modelRequest(prepareVerifiedEnvelope(shield, 'custom')).contents).toHaveLength(1);
  for (const mode of ['only_on_device','only_in_cloud','prefer_on_device'] as const) {
    const events: WireEvent[] = [];
    const audit = await analyzeDocument(shield, {mode, offline: false, allowCloud: true, kind: 'custom', onWire: e => events.push(e)});
    expect(audit.route).toBe('local-rules');
    expect(events.map(e => e.status)).not.toContain('sent');
  }
});
test('output is source-anchored, validated and inert in export', () => {
  const shield = shieldDocument('A contract automatically renews annually.');
  const item = {original: shield.masked, replacement: '<img src=x onerror=alert(1)>', rationale: '<svg/onload=alert(2)>', category: 'Term', title: 'Finding', score: 75, severity: 'caution'};
  const packet = (clauses: unknown[]) => JSON.stringify({summary:'<script>alert(3)</script>', clauses});
  const decode = (clauses: unknown[]) => parseModelReview(packet(clauses), shield.masked, 'on-device', 'Fixture', performance.now());
  expect(() => decode([item, item])).toThrow();
  expect(() => decode([{...item, original: 'invented'}])).toThrow();
  expect(() => decode([{...item, replacement: '[UNKNOWN_02]'}])).toThrow();
  const audit = decode([item]);
  const options = {shield, original:shield.original, audit, acceptedIds:[audit.clauses[0]!.id], anonymized:false, title:'<script>title</script>'};
  const html = exportMemo({...options, format:'html'}).content;
  expect(html).not.toMatch(/<img|<svg|<script/i);
  expect(html).toContain('&lt;img ');
  expect(exportMemo({...options, format:'md'}).content).not.toMatch(/<img|<svg|<script/i);
});
test('anonymized export rejects identifiers introduced by model output', () => {
  const shield = shieldDocument('Send notices to mira@example.com. The agreement automatically renews.');
  const audit = {clauses:[], model:'Mock', route:'cloud' as const, elapsedMs:1, summary:'Please ask mira@example.com about this.'};
  expect(() => exportMemo({shield, original:shield.original, audit, acceptedIds:[], anonymized:true, title:'Review', format:'html'})).toThrow();
});
test('model redlines can only retain tokens from the exact quote in order', () => {
  const masked = '[PARTY_A] pays [AMT_01]. [PARTY_B] may request changes.';
  const original = '[PARTY_A] pays [AMT_01].';
  const valid = {title:'Payment', category:'Terms', rationale:'Check this obligation.', severity:'caution', score:51, original, replacement:'[PARTY_A] may dispute [AMT_01].'};
  const decode = (change:Record<string,unknown>, summary='A payment merits review.') => parseModelReview(JSON.stringify({summary, clauses:[{...valid,...change}]}), masked,'cloud','fixture',performance.now());
  expect(decode({}).clauses).toHaveLength(1);
  for (const replacement of ['[PARTY_B] pays.', '[AMT_01] is owed by [PARTY_A].','[PARTY_A] also pays [PARTY_A].']) expect(()=>decode({replacement})).toThrow();
  for (const field of ['title','rationale','category']) expect(()=>decode({[field]:'Ask [PARTY_B].'})).toThrow();
  expect(()=>decode({},'Ask [UNKNOWN_01].')).toThrow();
  expect(()=>decode({original:'PARTY_A',replacement:'PARTY_B'})).toThrow();
  expect(()=>decode({severity:['critical']})).toThrow();
  expect(()=>decode({original:'[PARTY_A]  pays [AMT_01].'})).toThrow();
});
test('restored memo preserves pseudonyms in model commentary and restores only anchored passages', () => {
  const shield=shieldDocument('Payer: mira@example.com. The payment is $100.');
  const quote=shield.masked.match(/The payment is .+?\./)![0];
  const token=shield.entities.find(c=>c.kind==='amount')!.token;
  const audit=parseModelReview(JSON.stringify({summary:'Review '+token+'.',clauses:[{title:'Amount',category:'Fee',rationale:'Verify '+token+'.',severity:'caution',score:50,original:quote,replacement:'Review '+token+' before paying.'}]}),shield.masked,'cloud','Fixture',performance.now());
  const html=exportMemo({title:'Memo',original:shield.original,shield,audit,acceptedIds:[audit.clauses[0]!.id],anonymized:false,format:'html'}).content;
  expect(html).toContain('Review '+token+'.');
  expect(html).toContain('Verify '+token+'.');
  expect(html).toContain('Review $100 before paying.');
  expect(html).toContain('heuristic');
  expect(html).toContain('Content-Security-Policy');
});
test('ambiguous PDF quotes, hidden controls and inconsistent scores cannot become redlines', () => {
  const original = 'This agreement automatically renews.';
  const masked = original+'\f'+original;
  const finding = {title:'Renewal',category:'Term',severity:'caution',score:51,original,replacement:'Review renewal.',rationale:'Check notice.'};
  const decode = (s:string, patch:Record<string,unknown>={}) => parseModelReview(JSON.stringify({summary:'Review.',clauses:[{...finding,...patch}]}),s,'cloud','fixture',0);
  expect(()=>decode(masked)).toThrow();
  expect(()=>decode(masked,{original:masked})).toThrow();
  expect(()=>decode(original,{title:'Renewal\u202etrap'})).toThrow();
  expect(()=>decode(original,{severity:'critical',score:15})).toThrow();
});
test('piecewise restoration cannot combine adjacent edits into a vault disclosure', () => {
  const shield=shieldDocument('Contact mira@example.com. AlphaBeta');
  const token=shield.entities.find(c=>c.kind==='email')!.token;
  const start=shield.masked.indexOf('AlphaBeta');
  const first={id:'a',title:'First',category:'Term',severity:'caution' as const,score:55,rationale:'Check.',reference:'Line 1',start,end:start+5,original:'Alpha',replacement:token.slice(0,3)};
  const second={...first,id:'b',start:start+5,end:start+9,original:'Beta',replacement:token.slice(3)};
  const audit={clauses:[first,second],summary:'Review.',route:'cloud' as const,model:'Fixture',elapsedMs:1};
  const html=exportMemo({shield,original:shield.original,audit,acceptedIds:['a','b'],title:'Memo',anonymized:false,format:'html'}).content;
  expect(html).toContain('Contact mira@example.com. '+token);
  expect(html).not.toContain('Contact mira@example.com. mira@example.com');
});
