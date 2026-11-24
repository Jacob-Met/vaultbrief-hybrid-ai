import {afterEach, describe, expect, test} from 'bun:test';
import {SAMPLE_DOCUMENTS, enhanceShieldWithNano, getNanoStatus, prepareVerifiedEnvelope, readVerifiedEnvelope, rehydrate, shieldDocument, verifyOutbound} from './index';

describe('local token vault', () => {
  for (const sample of SAMPLE_DOCUMENTS) test(sample.title, () => {
    const shield = shieldDocument(sample.text);
    const payload = readVerifiedEnvelope(prepareVerifiedEnvelope(shield,sample.kind));
    expect(JSON.parse(payload)).toEqual({kind:sample.kind, document:shield.masked});
    expect(rehydrate(shield.masked,shield)).toBe(sample.text);
    for (const secret of sample.sensitiveValues) {
      expect(payload).not.toContain(secret);
      expect(verifyOutbound(JSON.stringify({value:secret}),shield).safe).toBe(false);
    }
    for (const entity of shield.entities) for (const span of entity.spans) {
      expect(shield.original.slice(span.start,span.end)).toBe(entity.value);
    }
  });

  test('duplicates, overlapping manual marks, and literal placeholder collisions', () => {
    const original = '[AMT_01] $100; $100 paid to Mira Calder. Ref abcdefghi.';
    const shield = shieldDocument(original,{extraSensitive:['abcdef','defghi']});
    const amount = shield.entities.find(entity => entity.kind === 'amount')!;
    expect(amount.token).toBe('[AMT_02]');
    expect(amount.spans.length).toBe(2);
    expect(rehydrate(shield.masked,shield)).toBe(original);
    expect(shieldDocument(original,{extraSensitive:['defghi','abcdef']}).masked).toBe(shield.masked);
    for (const value of ['abcdef','defghi','abcdefghi','[AMT_01]']) expect(verifyOutbound(value,shield).safe).toBe(false);
    expect(verifyOutbound(shield.masked,shield).safe).toBe(true);
  });

  test('tampered results and forged envelopes cannot reach transport', () => {
    const shield = shieldDocument('Send to ava@example.org.');
    expect(() => prepareVerifiedEnvelope({...shield, masked:shield.original},'nda')).toThrow();
    expect(() => readVerifiedEnvelope({json:'{}'})).toThrow();
    expect(Object.isFrozen(shield.entities[0])).toBe(true);
    expect(Object.isFrozen(shield.entities[0]!.spans[0])).toBe(true);
    expect(verifyOutbound('clean', {...shield}).safe).toBe(false);
  });

  test('wire verifier normalizes escapes, lettercase and invisible format characters', () => {
    const shield = shieldDocument('Report to Mira Calder.');
    for (const input of ['MIRA   CALDER','Mira%20Calder','\\u004dira Calder','Mi\u200bra Calder','Ｍｉｒａ Calder','%255Cu004dira%2520Calder','unseen@example.org']) {
      expect(verifyOutbound(input,shield).safe).toBe(false);
    }
  });
});

const modelKey = 'LanguageModel';
const prior = Object.getOwnPropertyDescriptor(globalThis,modelKey);
function setModel(value: unknown) { Object.defineProperty(globalThis,modelKey,{configurable:true,value}); }
afterEach(() => {
  if (prior) Object.defineProperty(globalThis,modelKey,prior);
  else Reflect.deleteProperty(globalThis,modelKey);
});

test('local model must be already available, never downloads', async () => {
  let creates = 0;
  setModel({availability:async () => 'downloadable',create:async () => { creates++; throw new Error(); }});
  const result = await enhanceShieldWithNano(shieldDocument('patient file'));
  expect(result.nanoStatus).toBe('downloadable');
  expect(creates).toBe(0);
});

test('model accepts exact local substrings and preserves manual marks', async () => {
  let destroyed = false;
  let seen = '';
  setModel({availability:async () => 'available',create:async () => ({
    prompt:async (input:string) => { seen = input; return JSON.stringify(['rareword','made-up','[PRIVATE_01]']); },
    destroy:() => { destroyed = true; },
  })});
  const base = shieldDocument('Report rareword at catnip@example.org under project bluejay.', {extraSensitive:['bluejay']});
  const result = await enhanceShieldWithNano(base);
  expect(seen).toBe(base.masked);
  expect(seen).not.toContain('catnip@example.org');
  expect(result.nanoStatus).toBe('used');
  expect(result.masked).not.toContain('bluejay');
  expect(result.masked).not.toContain('rareword');
  expect(rehydrate(result.masked,result)).toBe(base.original);
  expect(readVerifiedEnvelope(prepareVerifiedEnvelope(result,'custom'))).toContain(result.masked);
  expect(destroyed).toBe(true);
});

test('malformed model output and unavailable runtime disclose fallback', async () => {
  setModel(undefined);
  expect(await getNanoStatus()).toBe('unavailable');
  setModel({availability:async () => 'available',create:async () => ({prompt:async ()=>'unsafe suggestion',destroy:()=>{}})});
  const original = shieldDocument('Call Rowan Vale.');
  const result = await enhanceShieldWithNano(original);
  expect(result.nanoStatus).toBe('error');
  expect(result.masked).toBe(original.masked);
});

test('literal encoded values and multiline manual protections are checked at every decoding layer', () => {
  const values = ['alpha%20beta','north\nannex'];
  const shield = shieldDocument(values.join(' and '),{extraSensitive:values});
  for (const value of values) expect(verifyOutbound(JSON.stringify({ nested:JSON.stringify(value) }),shield).safe).toBe(false);
  expect(verifyOutbound('north+annex',shield).safe).toBe(false);
  const deeplyEncoded = '%'+ '25'.repeat(8) + '20';
  expect(verifyOutbound(deeplyEncoded,shield).safe).toBe(false);
});

test('OCR punctuation and obfuscated emails have original offsets and remain reversible', () => {
  const privateValues = ['１２３‐４５‑６７８９','nora [at] example [dot] org','eli＠exa\u200bmple．com'];
  const source = privateValues.join('\n') + '\nThe parties retain the right to appeal.';
  const shield = shieldDocument(source);
  expect(shield.entities.map(x=>x.kind)).toEqual(['ssn','email','email']);
  expect(shield.masked).toEndWith('\nThe parties retain the right to appeal.');
  expect(rehydrate(shield.masked,shield)).toBe(source);
  const body = readVerifiedEnvelope(prepareVerifiedEnvelope(shield,'custom'));
  for (const raw of privateValues) expect(body).not.toContain(raw);
  for (const raw of ['123-45-6789','eli@example.com','nora [at] example [dot] org']) expect(verifyOutbound(raw,shield).safe).toBe(false);
});

test('table and footer references protect bounded names, initials aliases and company shorthand', () => {
  const original = 'Patient: Mira Calder shall receive notice.\nCompany: Rivermark Trading LLC (“RMT”)\n'+
    'MIRA | Calder | RMT | rivermark\nThe parties shall preserve the annual renewal clause.';
  const result = shieldDocument(original);
  expect(result.masked).toContain('shall receive notice.');
  expect(result.masked).toEndWith('The parties shall preserve the annual renewal clause.');
  const wire = readVerifiedEnvelope(prepareVerifiedEnvelope(result,'custom'));
  for (const alias of ['Mira','Calder','RMT','Rivermark']) {
    expect(wire.toLowerCase()).not.toContain(alias.toLowerCase());
    expect(verifyOutbound(alias,result).safe).toBe(false);
  }
  expect(rehydrate(result.masked,result)).toBe(original);
});

test('single-word terms have boundaries and minted placeholders remain safe', () => {
  const original = 'Signed by: Ann Barrett. The annual payment is $40. Protect the word AMT.';
  const result = shieldDocument(original,{extraSensitive:['AMT']});
  expect(result.masked).toContain('annual payment');
  expect(result.masked).toContain('[AMT_01]');
  expect(verifyOutbound(result.masked,result).safe).toBe(true);
  expect(verifyOutbound('Ann',result).safe).toBe(false);
  expect(verifyOutbound('AMT',result).safe).toBe(false);
  expect(rehydrate(result.masked,result)).toBe(original);
});

test('accented names and a matching initial in the footer remain reversible', () => {
  const original = 'Élodie D’Aubigny signed.\nFooter | É. D’Aubigny | D’AUBIGNY\nThe notice period is thirty days.';
  const result = shieldDocument(original);
  expect(result.masked).not.toContain('É.');
  expect(result.masked).not.toContain('Élodie');
  expect(result.masked).not.toContain('AUBIGNY');
  expect(result.masked).toContain('The notice period is thirty days.');
  expect(rehydrate(result.masked,result)).toBe(original);
  expect(verifyOutbound(result.masked,result).safe).toBe(true);
});

test('company suffixes and address components retain their ordinary meaning elsewhere', () => {
  const original = 'Pinecrest Trading LLC moves to 15 Yellow Lane.\nNo trading is permitted in either lane.';
  const result = shieldDocument(original);
  expect(result.masked).toContain('No trading is permitted in either lane.');
  expect(rehydrate(result.masked,result)).toBe(original);
});

test('explicitly marked substrings remain blocked inside longer words', () => {
  const shield = shieldDocument('Use vendor codename selen.', {extraSensitive:['selen']});
  expect(verifyOutbound('selenium',shield).safe).toBe(false);
});

test('legal headings retain operative meaning while adjacent party names stay masked', () => {
  const headings = ['Governing Law and Exclusive Jurisdiction', 'Material Adverse Change and Force Majeure',
    'Intellectual Property Rights', 'Any Commercially Reasonable Efforts shall suffice.'];
  const source = headings.join('\n') + '\nRaven & Oaks LLP shall give notice.';
  const result = shieldDocument(source);
  expect(result.masked).toStartWith(headings.join('\n'));
  expect(result.masked).toEndWith('[PARTY_A] shall give notice.');
  expect(rehydrate(result.masked,result)).toBe(source);
});

test('unknown output placeholders cannot resolve to unrelated entries or recursively expand original text', () => {
  const source = 'Signer: Zoë Rivière. Keep [PERSON_99].';
  const shield = shieldDocument(source);
  const person = shield.entities.find(entity => entity.kind === 'person')!;
  expect(rehydrate(person.token + ' [PERSON_999]',shield)).toBe(person.value + ' [PERSON_999]');
  expect(rehydrate(shield.masked,shield)).toBe(source);
});

test('decomposed marks, astral symbols and right-to-left manual values round-trip by UTF-16 offsets', () => {
  const source = '📋 Zoe\u0308 Rivie\u0300re 🗂️ / שם בדוי / Fullwidth １２３‐４５‑６７８９';
  const result = shieldDocument(source,{extraSensitive:['שם בדוי']});
  for (const entity of result.entities) for (const span of entity.spans) {
    expect(source.slice(span.start,span.end)).toBe(entity.value);
  }
  expect(result.masked).toContain('📋');
  expect(rehydrate(result.masked,result)).toBe(source);
  expect(verifyOutbound('Zoë Rivière',result).safe).toBe(false);
  expect(verifyOutbound(result.masked,result).safe).toBe(true);
});

test('ledger optimizations still block account numbers inside longer digit runs', () => {
  const source = Array.from({length:400}, (_,i) => 'Account number '+(987654321000+i)).join('\n');
  const shield = shieldDocument(source);
  expect(readVerifiedEnvelope(prepareVerifiedEnvelope(shield,'custom'))).not.toContain('987654321123');
  expect(verifyOutbound('Ref: 0098765432112300',shield).safe).toBe(false);
});

test('PDF line-wrap identifiers include original line separators in each reversible span', () => {
  const fixtures = [
    ['ssn','123-\r\n   45-6789','Tax ID: '],
    ['ssn','12\n3-45-\n6789','Tax ID: '],
    ['email','mira@\nexample.com',''],
    ['email','mira@exa\nmple.com',''],
    ['email','mi\nra@example.com',''],
    ['email','mira\n.calder@example.com',''],
    ['email','mira@example.\ncom',''],
    ['iban','GB82\nWEST\n1234 5698 7654 32','IBAN: '],
    ['iban','GB82 WEST\n1234 5698 7654 32','IBAN: '],
    ['account','983401\n726540','Account number '],
    ['account','AB123-\nCD456','Account number '],
  ] as const;
  for (const [kind, raw, prefix] of fixtures) {
    const original = prefix + raw + '\nThe parties retain the right to appeal.';
    const shield = shieldDocument(original);
    const entry = shield.entities.find(entity => entity.value === raw);
    expect(entry?.kind).toBe(kind);
    expect(entry?.spans).toEqual([{start:prefix.length,end:prefix.length+raw.length}]);
    expect(shield.masked).toBe(prefix + entry!.token + '\nThe parties retain the right to appeal.');
    expect(rehydrate(shield.masked,shield)).toBe(original);
    expect(verifyOutbound(JSON.stringify(raw),shield).safe).toBe(false);
    expect(readVerifiedEnvelope(prepareVerifiedEnvelope(shield,'custom'))).not.toContain(raw.slice(0,3));
  }
});
