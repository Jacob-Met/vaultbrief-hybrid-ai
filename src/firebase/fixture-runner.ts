// Isolated child process for configured-flow.test.ts. Bundle as a browser target
// so the exact production SDK implementations execute with an entirely local fetch.
import { analyzeDocument } from '../ai';
import { shieldDocument } from '../privacy';
import type { WireEvent } from '../core/types';

Object.assign(globalThis, {window:globalThis, self:globalThis, location:new URL('http://localhost/'),
  document:{visibilityState:'visible', addEventListener() {}, removeEventListener() {}}, addEventListener() {}, removeEventListener() {}});
const jwtPart = (data: unknown) => btoa(JSON.stringify(data)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const now = Math.floor(Date.now()/1000);
const token = jwtPart({alg:'RS256',typ:'JWT'}) + '.' + jwtPart({sub:'fixture-user',user_id:'fixture-user',
  aud:'fixture-project',iss:'https://securetoken.google.com/fixture-project',auth_time:now,iat:now,exp:now+3600,
  firebase:{sign_in_provider:'anonymous',identities:{}}}) + '.fixture';
const clause = 'This agreement automatically renews annually.';
const raw = 'mira@example.com';
const shield = shieldDocument('Contact ' + raw + '. ' + clause);
const scenario = process.argv.find(a => ['--hybrid-cloud','--hybrid-device','--device-only','--airplane','--native-fallback','--sdk-adapter-missing'].includes(a));
const review = {summary:'Review the renewal.',clauses:[{title:'Renewal',category:'Term',severity:'caution',score:70,
  original:clause,replacement:'Renew by mutual agreement.',rationale:'Check consent at renewal.'}]};
const prompts: unknown[] = [];
let createCount = 0;
let instructionInSetup = false;
let adapterReads = 0;
if (scenario && scenario !== '--hybrid-cloud') {
  const device = {availability: async () => 'available', create: async (opts: {initialPrompts?: unknown[]}) => {
    createCount++;
    instructionInSetup ||= JSON.stringify(opts.initialPrompts || []).includes('Review the redacted document');
    if (scenario === '--native-fallback' && createCount === 1) throw new Error('SDK prompt failed.');
    return {destroy() {}, prompt: async (prompt: unknown) => { prompts.push(prompt); return JSON.stringify(review); }};
  }};
  // Simulate the SDK losing its adapter after our local availability check.
  Object.defineProperty(window, 'LanguageModel', {get: () => scenario === '--sdk-adapter-missing' && ++adapterReads === 2 ? undefined : device});
}
const calls: {path:string; body:string}[] = [];
const unexpected: string[] = [];
let hybridTag = false;
const controller = new AbortController();
const cancel = process.argv.includes('--cancel');
globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init);
  const path = new URL(req.url).pathname;
  const body = await req.text();
  calls.push({path,body});
  let data: unknown;
  if (path.endsWith(':exchangeDebugToken')) {
    if (cancel) controller.abort();
    data = {token,ttl:'3600s'};
  } else if (path.endsWith('accounts:signUp')) {
    data = {localId:'fixture-user',idToken:token,refreshToken:'fixture-refresh',expiresIn:'3600'};
  } else if (path.endsWith('accounts:lookup')) {
    data = {users:[{localId:'fixture-user',createdAt:String(Date.now()),lastLoginAt:String(Date.now()),providerUserInfo:[]}]};
  } else if (path.endsWith(':generateContent')) {
    hybridTag = /(?:^| )hybrid(?: |$)/.test(req.headers.get('x-goog-api-client') || '');
    data = {candidates:[{index:0,finishReason:'STOP',content:{role:'model',parts:[{text:JSON.stringify(review)}]}}]};
  } else if (path.endsWith(':commit')) {
    data = {writeResults:[{updateTime:new Date().toISOString(),transformResults:[{timestampValue:new Date().toISOString()}]}],commitTime:new Date().toISOString()};
  } else {
    unexpected.push(path);
    throw new Error('Unexpected request in offline fixture.');
  }
  return Response.json(data);
}, globalThis.fetch);

const wire: WireEvent[] = [];
const options = {onWire:(e:WireEvent)=>wire.push(e),kind:'nda' as const,allowCloud:true,mode:scenario === '--hybrid-cloud' || scenario === '--hybrid-device' ? 'prefer_on_device' as const : scenario ? 'only_on_device' as const : 'only_in_cloud' as const,offline:scenario === '--airplane',signal:controller.signal};
let route = 'aborted';
try {
  route = (await analyzeDocument(shield, options)).route;
  if (process.argv.includes('--repeat')) route = (await analyzeDocument(shield, options)).route;
}
catch (err) { if (!controller.signal.aborted) throw err; }
const model = calls.find(r=>r.path.endsWith(':generateContent'));
const db = calls.find(r=>r.path.endsWith(':commit'));
const write = db && JSON.parse(db.body).writes[0];
console.log(JSON.stringify({
  route, hybridTag, wire:wire.map(e=>e.status), promptCount:prompts.length, createCount, instructionInSetup,
  rawPromptMatches: JSON.stringify(prompts).includes(raw), calls:calls.map(r=>r.path), unexpected, rawMatches:calls.filter(r=>r.body.includes(raw)).length,
  exact:!!model && wire.some(e=>e.status==='sent'&&e.payload===model.body),
  fields:write ? Object.keys(write.update.fields).sort():[], scope:write?.update.name.includes('/users/fixture-user/audits/')||false,
  highestRiskScore:write?.update.fields.highestRiskScore?.integerValue,
  serverTime:write?.updateTransforms[0]?.fieldPath, leakedMemo:db?.body.includes(clause)||false
}));
