// Run in a fresh Bun process so the mocked configuration and fetch cannot affect other tests.
import assert from 'node:assert/strict';
import {fixture,providerReply} from './provider-fixture.mjs';
import {SAMPLE_DOCUMENTS,shieldDocument} from '../src/privacy/index.ts';

globalThis.__VAULTBRIEF_CONFIG__ = fixture;
globalThis.self = globalThis;
const bodies = [], calls = [], raw = SAMPLE_DOCUMENTS.flatMap(s => s.sensitiveValues);
const inspect = text => {
  const haystack = text.toLowerCase();
  for (const value of raw) assert.ok(!haystack.includes(value.toLowerCase()),'Known sample identifier in captured request');
};
const nativeFetch = globalThis.fetch;
globalThis.fetch = Object.assign(async (input,options) => {
  const request = new Request(input,options), body = await request.text();
  inspect(request.url); inspect(JSON.stringify(Object.fromEntries(request.headers))); inspect(body);
  calls.push(new URL(request.url).hostname);
  return Response.json(providerReply(request.url,body,bodies));
}, nativeFetch);
try {
  const {analyzeDocument} = await import('../src/ai/index.ts');
  for (const sample of SAMPLE_DOCUMENTS) {
    const shield = shieldDocument(sample.text), events = [];
    const options = {mode:'only_in_cloud',allowCloud:true,kind:sample.kind,onWire:e=>events.push(e)};
    const prior = calls.length;
    const offline = await analyzeDocument(shield,{...options,offline:true});
    assert.equal(offline.route,'local-rules'); assert.equal(calls.length,prior);
    const online = await analyzeDocument(shield,{...options,offline:false});
    assert.equal(online.route,'cloud',online.fallbackReason);
    const sent = events.find(e=>e.status==='sent');
    assert.ok(sent); assert.equal(sent.payload,bodies.at(-1).body);
    assert.equal(sent.bytes,new TextEncoder().encode(sent.payload).length);
    assert.equal(bodies.at(-1).kind,sample.kind);
  }
  assert.equal(bodies.length,SAMPLE_DOCUMENTS.length);
  console.log(JSON.stringify({offlineSamples:SAMPLE_DOCUMENTS.length,maskedSdkRequests:bodies.length,
    checkedIdentifiers:raw.length,interceptedSetupAndModelRequests:calls.length,externalProviderCalls:0}));
} finally {globalThis.fetch=nativeFetch;}
