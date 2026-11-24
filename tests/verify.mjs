import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { SAMPLE_DOCUMENTS } from '../src/privacy/samples.ts';

const root = resolve(import.meta.dir, '..');
const out = join(root, 'media');
const secretValues = SAMPLE_DOCUMENTS.flatMap(s => s.sensitiveValues);
const flags = ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'];
const launch = { headless:true, executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium', args:flags };
const issues = [];
let noConfigSamples = 0;
const calls = [];
const manifest = await Bun.file(join(root,'dist/extension/manifest.json')).json();
assert.equal(manifest.manifest_version,3);
assert.deepEqual([...manifest.permissions].sort(),['contextMenus','sidePanel']);
assert.deepEqual(manifest.host_permissions ?? [],[]);
for (const path of [manifest.side_panel.default_path,manifest.background.service_worker,'main.js','main.css']) {
  await access(join(root,'dist/extension',path));
}
await access(join(root,'dist/web/index.html'));
await mkdir(out,{recursive:true});

function assertPrivate(text, label) {
  let decoded = text;
  try { decoded = decodeURIComponent(text); } catch { /* Some document strings contain literal percent signs. */ }
  for (const raw of secretValues) {
    assert.ok(!text.toLowerCase().includes(raw.toLowerCase()) && !decoded.toLowerCase().includes(raw.toLowerCase()),
      label + ' contains a known unmasked fixture identifier');
  }
}
function watchPage(page) {
  page.on('pageerror',e => issues.push(e.message));
  page.on('console',m => { if (m.type() === 'error') issues.push(m.text()); });
}
async function choose(page,sample) {
  await page.getByLabel('Choose document').selectOption(sample.id);
  await page.waitForFunction(t => document.querySelector('.document-title')?.textContent === t,sample.title);
}
async function runLocal(page,sample) {
  await choose(page,sample);
  await page.getByRole('button',{name:'Run local review'}).click();
  await page.waitForFunction(() => document.querySelector('.metric:last-child strong')?.textContent === 'Local rules' &&
    Boolean(document.querySelector('.clauses button')) && !document.querySelector('.local-review').disabled);
  const text = await page.locator('.prose').textContent();
  assertPrivate(text,'masked source');
  assert.ok(text.includes('[') && (await page.locator('.review-summary p').innerText()).length > 12);
}
function readRequest(request) {
  assertPrivate(request.url(),'request URL');
  assertPrivate(request.postData() || '', 'request body');
  assertPrivate(JSON.stringify(request.headers()), 'request headers');
  return {url:request.url(),method:request.method(),body:request.postData() || ''};
}
const server = Bun.spawn([process.execPath,'scripts/serve.ts'],{cwd:root,
  env:{...process.env,PORT:process.env.PORT || '0'},stdout:'pipe',stderr:'inherit'});
let browser, profile, extension;
try {
  const line = await Promise.race([server.stdout.getReader().read().then(r => new TextDecoder().decode(r.value)),
    Bun.sleep(7000).then(() => {throw Error('Local preview did not start');})]);
  const base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(base,'Preview must bind a local loopback port');
  browser = await chromium.launch(launch);
  const ctx = await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  ctx.on('request',request => calls.push(readRequest(request)));
  const page = await ctx.newPage(); watchPage(page);
  // Refuse any external destination, even if the release build was configured with real credentials.
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => {issues.push('Unexpected network destination in local QA');return route.abort();});
  await page.goto(base); await page.getByRole('heading',{name:'Audit workbench'}).waitFor();
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) throw Error('Offline application shell is unavailable');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
  });
  assert.equal(await page.getByRole('switch',{name:'Airplane Mode'}).getAttribute('aria-checked'),'true');
  assert.equal(await page.getByTestId('cloud-audit').isDisabled(),true);
  await ctx.setOffline(true);
  await page.reload();
  await page.getByRole('heading',{name:'Audit workbench'}).waitFor();
  const start = calls.length;
  for (const sample of SAMPLE_DOCUMENTS) await runLocal(page,sample);
  assert.equal(calls.slice(start).filter(r => !r.url.startsWith(base+'/') || r.method !== 'GET').length,0,'Offline document interactions attempted network egress');
  await runLocal(page,SAMPLE_DOCUMENTS[0]);
  const token = page.locator('.token').first();
  await token.hover();
  assert.ok((await page.getByRole('tooltip').innerText()).trim()); await page.mouse.move(1,1);
  await page.getByRole('button',{name:'Original',exact:true}).click();
  assert.ok((await page.locator('.prose').textContent()).includes(SAMPLE_DOCUMENTS[0].sensitiveValues[0]));
  await page.getByRole('button',{name:'Masked',exact:true}).click();
  await page.getByTestId('accept').click(); await page.getByRole('button',{name:'Undo accepted redline'}).click();
  await page.getByTestId('wire-toggle').click(); await page.getByTestId('wire-log').waitFor(); await page.getByTestId('wire-toggle').click();
  await page.getByRole('button',{name:'Export memo'}).click();
  const d = page.waitForEvent('download'); await page.getByRole('button',{name:'Markdown',exact:true}).click();
  const download = await d; assertPrivate(await Bun.file(await download.path()).text(),'anonymized memo');
  await page.evaluate(() => {document.activeElement?.blur();window.scrollTo(0,0);});
  await page.screenshot({path:join(out,'desktop-1920x1080.png')});
  const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
  const before = await cdp.send('Performance.getMetrics');
  await page.evaluate(() => new Promise(resolve => {let n = 0; const tick = () => ++n === 60 ? resolve() : requestAnimationFrame(tick); requestAnimationFrame(tick);}));
  const after = await cdp.send('Performance.getMetrics');
  const metric = (m,k) => m.metrics.find(x => x.name === k)?.value ?? 0;
  const scriptMsPerIdleFrame = 1000*(metric(after,'ScriptDuration')-metric(before,'ScriptDuration'))/60;
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'Unavailable';
  });
  await page.setViewportSize({width:390,height:844}); await page.evaluate(() => window.scrollTo(0,0));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true,'Mobile horizontal overflow');
  await page.screenshot({path:join(out,'mobile-390x844.png')});
  await page.getByRole('button',{name:'Clauses',exact:true}).click();
  await page.locator('.clause').first().click(); await page.locator('.pane-redline').waitFor({state:'visible'});
  await page.getByRole('button',{name:'Source',exact:true}).click();
  await ctx.setOffline(false);
  await page.getByRole('switch',{name:'Airplane Mode'}).click();
  if ((await page.locator('.runtime').innerText()).includes('cloud unavailable')) {
    await page.getByLabel('Inference mode').selectOption('only_in_cloud');
    const initialCalls = calls.length;
    for (const sample of SAMPLE_DOCUMENTS) {
      await choose(page,sample); await page.getByTestId('cloud-audit').click();
      await page.waitForFunction(() => !document.querySelector('[data-testid=cloud-audit]').disabled &&
        document.querySelector('.metric:last-child strong')?.textContent === 'Local rules');
      assert.match(await page.getByRole('status').innerText(),/not configured|disabled in this build/i);
      noConfigSamples++;
    }
    assert.ok(calls.slice(initialCalls).every(c => c.method === 'GET' && c.url.startsWith(base+'/')));
  }
  await ctx.close();
  const configured = await verifyProviderFixture(browser);
  // Load the actual packaged extension in Chromium and exercise its side panel.
  profile = await mkdtemp(join(tmpdir(),'vaultbrief-chrome-'));
  const unpacked = join(root,'dist/extension');
  extension = await chromium.launchPersistentContext(profile,{...launch,
    ignoreDefaultArgs:['--disable-extensions'],args:[...flags,'--disable-extensions-except='+unpacked,'--load-extension='+unpacked]});
  const worker = extension.serviceWorkers()[0] || await extension.waitForEvent('serviceworker',{timeout:15000});
  const id = new URL(worker.url()).host;
  const side = await extension.newPage(); watchPage(side); await side.goto('chrome-extension://'+id+'/'+manifest.side_panel.default_path);
  await side.getByRole('heading',{name:'Audit workbench'}).waitFor(); await runLocal(side,SAMPLE_DOCUMENTS[0]);
  assert.deepEqual(issues,[]);
  console.log(JSON.stringify({browser:await browser.version(),offlineSamples:SAMPLE_DOCUMENTS.length,noConfigSamples,...configured,
    consoleErrors:issues.length,extensionSidePanel:'loaded',renderer,scriptMsPerIdleFrame,
    desktop:'1920x1080',mobile:'390x844'},null,2));
} finally {
  await extension?.close(); await browser?.close(); server.kill();
  if (profile) await rm(profile,{recursive:true,force:true});
}

// Exercise the production UI and Firebase SDK with disposable configuration.
// The browser fulfills every provider call locally before any packet can leave.
async function verifyProviderFixture(browser) {
  const fixture = {FIREBASE_API_KEY:'fixture-key',FIREBASE_PROJECT_ID:'vaultbrief-fixture',
    FIREBASE_APP_ID:'1:123456789:web:abcdef1234567890',FIREBASE_AUTH_DOMAIN:'vaultbrief-fixture.firebaseapp.com',
    FIREBASE_MESSAGING_SENDER_ID:'123456789',FIREBASE_APPCHECK_DEBUG_TOKEN:'fixture-debug-token',FIREBASE_ALLOW_CLOUD:'true'};
  const build = await Bun.build({entrypoints:[join(root,'src/main.ts')],target:'browser',format:'esm',minify:true,
    define:{__VAULTBRIEF_CONFIG__:JSON.stringify(fixture),__VAULTBRIEF_VERSION__:'"fixture"'}});
  assert.ok(build.success,build.logs.join('\n'));
  const assets = new Map(await Promise.all(build.outputs.map(async a => ['/'+a.path.split('/').pop(),{body:await a.text(),contentType:a.type}])));
  assets.set('/',{body:await Bun.file(join(root,'dist/web/index.html')).text(),contentType:'text/html'});
  const ctx = await browser.newContext({viewport:{width:1440,height:960},serviceWorkers:'block'});
  const host = 'http://127.0.0.1:48001', bodies = [],unexpected = [];
  const token = Buffer.from(JSON.stringify({alg:'none',typ:'JWT'})).toString('base64url')+'.'+
    Buffer.from(JSON.stringify({sub:'test-user',user_id:'test-user',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.x';
  let offlineProbe = true, externalWhileOffline = 0;
  await ctx.route('**/*',async route => {
    const request = route.request(), u = new URL(request.url()), captured = readRequest(request);
    if (u.origin === host) {
      if (u.pathname === '/favicon.svg') return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg"/>'});
      const asset = assets.get(u.pathname); return asset ? route.fulfill(asset) : route.abort();
    }
    if (offlineProbe) externalWhileOffline++;
    const respond = body => route.fulfill({json:body,headers:{'access-control-allow-origin':'*'}});
    if (u.hostname === 'firebaseappcheck.googleapis.com') return respond({token:'fixture-appcheck-token',ttl:'3600s'});
    if (u.hostname === 'identitytoolkit.googleapis.com') return respond({localId:'test-user',idToken:token,refreshToken:'fixture-refresh',expiresIn:'3600',users:[{localId:'test-user'}]});
    if (u.hostname === 'firebaseinstallations.googleapis.com') return respond({fid:'c123456789123456789123',refreshToken:'fixture-refresh',authToken:{token:'fixture-installation',expiresIn:'604800s'}});
    if (u.hostname === 'firebaseremoteconfig.googleapis.com') return respond({state:'NO_CHANGE',entries:{}});
    if (u.hostname === 'firebasevertexai.googleapis.com' && u.pathname.includes(':generateContent')) {
      const body = JSON.parse(captured.body), envelope = JSON.parse(body.contents[0].parts[0].text);
      assert.ok(envelope.document.includes('['),'Expected a masked SDK input');
      bodies.push({kind:envelope.kind,body:captured.body});
      return respond({candidates:[{index:0,content:{role:'model',parts:[{text:JSON.stringify({summary:'Fixture model reviewed the masked document.',clauses:[]})}]},finishReason:'STOP'}]});
    }
    unexpected.push(u.hostname+u.pathname); return route.abort('blockedbyclient');
  });
  try {
    const page = await ctx.newPage(); watchPage(page); await page.goto(host);
    await runLocal(page,SAMPLE_DOCUMENTS[0]);
    assert.equal(await page.getByTestId('cloud-audit').isDisabled(),true);
    assert.equal(externalWhileOffline,0,'Configured app attempted egress in Airplane Mode');
    offlineProbe = false;
    await page.getByRole('switch',{name:'Airplane Mode'}).click();
    await page.getByLabel('Inference mode').selectOption('only_in_cloud');
    for (const sample of SAMPLE_DOCUMENTS) {
      await choose(page,sample); await page.getByTestId('cloud-audit').click();
      await page.waitForFunction(() => document.querySelector('.metric:last-child strong')?.textContent === 'Cloud model',{},{timeout:18000});
      assert.equal(bodies.at(-1)?.kind,sample.kind);
      await page.getByTestId('wire-toggle').click();
      const event = page.locator('.wire-event').filter({has:page.locator('summary',{hasText:/^SENT/})}).first();
      await event.locator('summary').click();
      assert.equal(await event.locator('pre').textContent(),bodies.at(-1).body,'Wire inspector differs from captured SDK request');
      await page.getByTestId('wire-toggle').click();
    }
    assert.deepEqual(unexpected,[]);
    assert.equal(bodies.length,SAMPLE_DOCUMENTS.length);
    return {mockedSdkRequests:bodies.length,knownFixtureIdentifiers:secretValues.length,externalProviderCalls:0};
  } finally {await ctx.close();}
}
