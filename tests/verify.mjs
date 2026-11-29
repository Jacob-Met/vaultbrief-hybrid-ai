import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import {fixture,providerReply} from './provider-fixture.mjs';
import { SAMPLE_DOCUMENTS } from '../src/privacy/samples.ts';

const root = resolve(import.meta.dir, '..');
const out = join(root, 'media');
const secretValues = SAMPLE_DOCUMENTS.flatMap(s => s.sensitiveValues);
const flags = ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'];
const launch = { headless:true, executablePath:process.env.CHROMIUM_PATH, args:flags };
const issues = [];
let noConfigSamples = 0;
const calls = [];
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
async function confirmMaskedReview(page) {
  const reviewed = page.getByRole('checkbox',{name:'I reviewed the masked text'});
  assert.equal(await reviewed.isChecked(),false,'Consent carried over from another shielded document');
  assert.equal(await page.getByTestId('cloud-audit').isDisabled(),true,'Unreviewed document can be sent');
  await reviewed.check();
  assert.equal(await page.getByTestId('cloud-audit').isEnabled(),true);
}
async function runLocal(page,sample) {
  await choose(page,sample);
  await page.getByRole('button',{name:'Run local review'}).click();
  await page.waitForFunction(() => document.querySelector('.telemetry .metric:last-child strong')?.textContent === 'Local rules' &&
    Boolean(document.querySelector('.clauses button')) && !document.querySelector('.local-review').disabled);
  const text = await page.locator('.prose').textContent();
  assertPrivate(text,'masked source');
  assert.ok(text.includes('[') && (await page.locator('.review-summary p').innerText()).length > 12);
}
async function verifyFileImports(page) {
  const text = 'Send notices to mira.calder@example.com.';
  const stream = 'BT /F1 12 Tf 10 100 Td ('+text+') Tj ET';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream'];
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  for (const [i,object] of objects.entries()) {
    offsets.push(String(pdf.length).padStart(10,'0')+' 00000 n ');
    pdf += (i+1)+' 0 obj\n'+object+'\nendobj\n';
  }
  const xref = pdf.length;
  pdf += 'xref\n0 6\n'+offsets.join('\n')+'\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  for (const file of [{name:'Offline text.txt',mimeType:'text/plain',buffer:Buffer.from(text)},
      {name:'Offline PDF.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdf)}]) {
    await page.locator('input[type=file]').setInputFiles(file);
    await page.getByRole('heading',{name:file.name.split('.')[0],exact:true}).waitFor();
    const masked = await page.locator('.prose').textContent();
    assert.ok(masked.includes('Send notices') && masked.includes('[EMAIL_'),file.name+' did not preserve and mask the expected text');
    assertPrivate(masked,file.name+' imported source');
  }
}
function readRequest(request) {
  assertPrivate(request.url(),'request URL');
  assertPrivate(request.postData() || '', 'request body');
  assertPrivate(JSON.stringify(request.headers()), 'request headers');
  return {url:request.url(),method:request.method(),body:request.postData() || ''};
}
const report = {status:'running',stage:'package preflight',startedAt:new Date().toISOString(),
  screenshots:[],consoleErrors:null};
const saveReport = () => Bun.write(join(out,'browser-verification.json'),JSON.stringify(report,null,2)+'\n');
await saveReport();
let browser, profile, extension, server;
try {
  const manifest = await Bun.file(join(root,'dist/extension/manifest.json')).json();
  assert.equal(manifest.manifest_version,3);
  assert.deepEqual([...manifest.permissions].sort(),['contextMenus','sidePanel']);
  assert.deepEqual(manifest.host_permissions ?? [],[]);
  for (const path of [manifest.side_panel.default_path,manifest.background.service_worker,'main.js','main.css','pdf.worker.min.mjs']) {
    await access(join(root,'dist/extension',path));
  }
  await access(join(root,'dist/web/index.html'));
  await access(join(root,'dist/web/pdf.worker.min.mjs'));
  report.stage = 'preview startup';
  server = Bun.spawn([process.execPath,'scripts/serve.ts'],{cwd:root,
  env:{...process.env,PORT:process.env.PORT || '0'},stdout:'pipe',stderr:'inherit'});
  const line = await Promise.race([server.stdout.getReader().read().then(r => new TextDecoder().decode(r.value)),
    Bun.sleep(7000).then(() => {throw Error('Local preview did not start');})]);
  const base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(base,'Preview must bind a local loopback port');
  report.stage = 'Chromium startup';
  browser = await chromium.launch(launch);
  report.stage = 'offline web workbench';
  const ctx = await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  ctx.on('request',request => {
    try {calls.push(readRequest(request));} catch (error) {issues.push(error.message);}
  });
  await ctx.addInitScript(() => {
    globalThis.__vaultbriefDrawCount = 0;
    for (const type of [globalThis.WebGLRenderingContext,globalThis.WebGL2RenderingContext]) {
      if (!type) continue;
      for (const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced','drawRangeElements']) {
        const descriptor = Object.getOwnPropertyDescriptor(type.prototype,method);
        if (typeof descriptor?.value !== 'function') continue;
        Object.defineProperty(type.prototype,method,{...descriptor,value:function (...args) {
          globalThis.__vaultbriefDrawCount++;
          return descriptor.value.apply(this,args);
        }});
      }
    }
  });
  const page = await ctx.newPage(); watchPage(page);
  // Refuse any external destination, even if the release build was configured with real credentials.
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => {issues.push('Unexpected network destination in local QA');return route.abort();});
  await page.goto(base); await page.getByRole('heading',{name:'Private review room'}).waitFor();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller),undefined,{timeout:30000});
  assert.equal(await page.getByRole('switch',{name:'Airplane Mode'}).getAttribute('aria-checked'),'true');
  assert.equal(await page.getByTestId('cloud-audit').isDisabled(),true);
  await ctx.setOffline(true);
  await page.reload();
  await page.getByRole('heading',{name:'Private review room'}).waitFor();
  const start = calls.length;
  for (const sample of SAMPLE_DOCUMENTS) await runLocal(page,sample);
  await verifyFileImports(page);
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
  report.screenshots.push('desktop-1920x1080.png');
  const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
  const before = await cdp.send('Performance.getMetrics');
  await page.evaluate(() => new Promise(resolve => {let n = 0; const tick = () => ++n === 60 ? resolve() : requestAnimationFrame(tick); requestAnimationFrame(tick);}));
  const after = await cdp.send('Performance.getMetrics');
  const metric = (m,k) => m.metrics.find(x => x.name === k)?.value ?? 0;
  const scriptMsPerIdleFrame = 1000*(metric(after,'ScriptDuration')-metric(before,'ScriptDuration'))/60;
  const appDrawCalls = await page.evaluate(() => globalThis.__vaultbriefDrawCount);
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'Unavailable';
  });
  await page.setViewportSize({width:390,height:844}); await page.evaluate(() => window.scrollTo(0,0));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true,'Mobile horizontal overflow');
  await page.screenshot({path:join(out,'mobile-390x844.png')});
  report.screenshots.push('mobile-390x844.png');
  await page.getByRole('button',{name:'Clauses',exact:true}).click();
  await page.locator('.clause').first().click(); await page.locator('.pane-redline').waitFor({state:'visible'});
  await page.getByRole('button',{name:'Source',exact:true}).click();
  await ctx.setOffline(false);
  await page.getByRole('switch',{name:'Airplane Mode'}).click();
  if ((await page.locator('.runtime').innerText()).includes('cloud unavailable')) {
    await page.getByLabel('Inference mode').selectOption('only_in_cloud');
    const initialCalls = calls.length;
    for (const sample of SAMPLE_DOCUMENTS) {
      await choose(page,sample);
      await page.getByRole('checkbox',{name:'I reviewed the masked text'}).check();
      assert.equal(await page.getByTestId('cloud-audit').isDisabled(),true);
      assert.equal(await page.getByTestId('hybrid-inspect').count(),0);
      await runLocal(page,sample);
      noConfigSamples++;
    }
    assert.ok(calls.slice(initialCalls).every(c => c.method === 'GET' && c.url.startsWith(base+'/')));
  }
  await ctx.close();
  report.stage = 'mocked SDK audit';
  const configured = await verifyProviderFixture(browser);
  // Load the actual packaged extension in Chromium and exercise its side panel.
  report.stage = 'extension side panel';
  profile = await mkdtemp(join(tmpdir(),'vaultbrief-chrome-'));
  const unpacked = join(root,'dist/extension');
  extension = await chromium.launchPersistentContext(profile,{...launch, channel:launch.executablePath ? undefined : 'chromium',
    ignoreDefaultArgs:['--disable-extensions'],args:[...flags,'--disable-extensions-except='+unpacked,'--load-extension='+unpacked]});
  const worker = extension.serviceWorkers()[0] || await extension.waitForEvent('serviceworker',{timeout:15000});
  const id = new URL(worker.url()).host;
  const side = await extension.newPage(); watchPage(side); await side.goto('chrome-extension://'+id+'/'+manifest.side_panel.default_path);
  await side.getByRole('heading',{name:'Private review room'}).waitFor(); await runLocal(side,SAMPLE_DOCUMENTS[0]);
  assert.deepEqual(issues,[]);
  Object.assign(report,{status:'passed',stage:'complete',browser:await browser.version(),offlineSamples:SAMPLE_DOCUMENTS.length,noConfigSamples,...configured,
    consoleErrors:issues.length,extensionSidePanel:'loaded',renderer,appDrawCalls,scriptMsPerIdleFrame,
    offlineImports:['txt','pdf'],desktop:'1920x1080',mobile:'390x844'});
  console.log(JSON.stringify(report,null,2));
} catch (error) {
  report.status = 'failed';
  const lines = String(error.message || error).split('\n').filter(Boolean);
  report.reason = (lines.find(line => line.includes('FATAL:')) || lines[0] || 'Verification failed').slice(0,700);
  throw error;
} finally {
  report.finishedAt = new Date().toISOString();
  await saveReport();
  await extension?.close(); await browser?.close(); server?.kill();
  if (profile) await rm(profile,{recursive:true,force:true});
}

// Exercise the production UI and Firebase SDK with disposable configuration.
// The browser fulfills every provider call locally before any packet can leave.
async function verifyProviderFixture(browser) {
  const build = await Bun.build({entrypoints:[join(root,'src/main.ts')],target:'browser',format:'esm',minify:true,
    define:{__VAULTBRIEF_CONFIG__:JSON.stringify(fixture),__VAULTBRIEF_VERSION__:'"fixture"'}});
  assert.ok(build.success,build.logs.join('\n'));
  const assets = new Map(await Promise.all(build.outputs.map(async a => ['/'+a.path.split('/').pop(),{body:await a.text(),contentType:a.type}])));
  assets.set('/',{body:await Bun.file(join(root,'dist/web/index.html')).text(),contentType:'text/html'});
  const ctx = await browser.newContext({viewport:{width:1440,height:960},serviceWorkers:'block'});
  const host = 'http://127.0.0.1:48001', bodies = [],unexpected = [];
  
  let offlineProbe = true, externalWhileOffline = 0;
  await ctx.route('**/*',async route => {
    const request = route.request(), u = new URL(request.url()), captured = readRequest(request);
    if (u.origin === host) {
      if (u.pathname === '/favicon.svg') return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg"/>'});
      const asset = assets.get(u.pathname); return asset ? route.fulfill(asset) : route.abort();
    }
    if (offlineProbe) externalWhileOffline++;
    const respond = body => route.fulfill({json:body,headers:{'access-control-allow-origin':'*'}});
    try {return respond(providerReply(request.url(),captured.body,bodies));} catch {
          unexpected.push(u.hostname+u.pathname); return route.abort('blockedbyclient');
    }
  });
  try {
    const page = await ctx.newPage(); watchPage(page); await page.goto(host);
    await runLocal(page,SAMPLE_DOCUMENTS[0]);
    assert.equal(await page.getByTestId('cloud-audit').isDisabled(),true);
    assert.equal(externalWhileOffline,0,'Configured app attempted egress in Airplane Mode');
    // Inspecting alone cannot grant consent, turn Airplane Mode off, or send bytes.
    const airplane = page.getByRole('switch',{name:'Airplane Mode'});
    const inspect = page.getByTestId('hybrid-inspect'), confirm = page.getByTestId('hybrid-confirm');
    await inspect.click(); await confirm.waitFor();
    assert.equal(await airplane.getAttribute('aria-checked'),'true');
    assertPrivate(await page.locator('.hybrid-payload').textContent(),'one-click masked preview');
    assert.equal(externalWhileOffline,0);
    await choose(page,SAMPLE_DOCUMENTS[1]);
    assert.equal(await confirm.count(),0,'A pending confirmation survived a document change');
    await inspect.click();
    const preview = await page.locator('.hybrid-payload').textContent();
    offlineProbe = false;
    await confirm.click();
    await page.waitForFunction(() => document.querySelector('.telemetry .metric:last-child strong')?.textContent === 'Cloud model',undefined,{timeout:18000});
    assert.equal(await airplane.getAttribute('aria-checked'),'false');
    assert.equal(await page.getByRole('checkbox',{name:'I reviewed the masked text'}).isChecked(),true);
    assert.equal(bodies.at(-1)?.body,preview);
    await page.getByTestId('wire-toggle').click();
    await choose(page,SAMPLE_DOCUMENTS[0]);
    await page.getByLabel('Inference mode').selectOption('only_in_cloud');
    await confirmMaskedReview(page);
    const term = 'unaided memory';
    await page.locator('.prose').evaluate((prose,term) => {
      const walker = document.createTreeWalker(prose,NodeFilter.SHOW_TEXT);
      let node;
      while ((node=walker.nextNode())) {
        const offset = node.textContent.indexOf(term);
        if (offset < 0) continue;
        const range = document.createRange(); range.setStart(node,offset); range.setEnd(node,offset+term.length);
        const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); return;
      }
      throw Error('Fixture term missing from masked source');
    },term);
    await page.getByRole('button',{name:'Protect selected text'}).click();
    assert.ok(!(await page.locator('.prose').textContent()).includes(term));
    assert.equal(await page.getByRole('checkbox',{name:'I reviewed the masked text'}).isChecked(),false);
    assert.equal(await page.getByTestId('cloud-audit').isDisabled(),true);
    for (const sample of SAMPLE_DOCUMENTS) {
      await choose(page,sample); await confirmMaskedReview(page); await page.getByTestId('cloud-audit').click();
      await page.waitForFunction(() => document.querySelector('.telemetry .metric:last-child strong')?.textContent === 'Cloud model',{},{timeout:18000});
      assert.equal(bodies.at(-1)?.kind,sample.kind);
      await page.getByTestId('wire-toggle').click();
      const event = page.locator('.wire-event').filter({has:page.locator('summary',{hasText:/^SENT/})}).first();
      await event.locator('summary').click();
      assert.equal(await event.locator('pre').textContent(),bodies.at(-1).body,'Wire inspector differs from captured SDK request');
      await page.getByTestId('wire-toggle').click();
    }
    assert.deepEqual(unexpected,[]);
    assert.equal(bodies.length,SAMPLE_DOCUMENTS.length + 1);
    return {mockedSdkRequests:bodies.length,knownFixtureIdentifiers:secretValues.length,externalProviderCalls:0};
  } finally {await ctx.close();}
}
