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
