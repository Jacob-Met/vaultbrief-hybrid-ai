// Production smoke test using only a built-in synthetic document.
// TMPDIR=/tmp xvfb-run -a bun tests/verify-hosted.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { unzipSync } from 'fflate';
import { SAMPLE_DOCUMENTS } from '../src/privacy/samples.ts';

const url = 'https://hamon-vaultbrief.web.app';
const sample = SAMPLE_DOCUMENTS.find(s => s.id === 'eob');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const report = {checkedAt:new Date().toISOString(), endpoints:[], consoleErrors:[], pageErrors:[]};
const browser = await chromium.launch({headless:process.env.HEADLESS === '1',executablePath:process.env.CHROMIUM_PATH});
try {
  report.browser = browser.version();
  const context = await browser.newContext({viewport:{width:1440,height:960},acceptDownloads:true});
  const page = await context.newPage();
  let modelBody, appCheckFailure;
  page.on('console',message => {if (message.type() === 'error') report.consoleErrors.push(message.text().replace(/AIza[\w-]+/g,'[api-key]'));});
  page.on('pageerror',error => report.pageErrors.push(error.message));
  page.on('response',response => {
    const endpoint = new URL(response.url());
    if (!endpoint.hostname.endsWith('.googleapis.com')) return;
    report.endpoints.push({host:endpoint.hostname,path:endpoint.pathname,status:response.status(),method:response.request().method()});
    if (endpoint.pathname.endsWith(':generateContent') && response.request().method() === 'POST') {
      modelBody = response.request().postData();
      report.sdkHybridHeader = (response.request().headers()['x-goog-api-client'] || '').split(' ').includes('hybrid');
    }
    if (endpoint.pathname.endsWith(':exchangeRecaptchaEnterpriseToken') && !response.ok()) {
      appCheckFailure = response.json().then(body => body.error?.message).catch(() => undefined);
    }
  });
  await page.goto(url);
  const downloadLink = page.getByRole('link',{name:'SidePanel .zip'});
  const archiveURL = new URL(await downloadLink.getAttribute('href'),url).href;
  const zipResponse = await context.request.get(archiveURL);
  assert.equal(zipResponse.status(),200);
  report.zipStatus = zipResponse.status();
  const zipDownload = page.waitForEvent('download');
  await downloadLink.click();
  const zip = await zipDownload;
  assert.equal(zip.suggestedFilename(),'VaultBrief-SidePanel.zip');
  const zipBytes = new Uint8Array(await Bun.file(await zip.path()).arrayBuffer());
  assert.equal(hash(zipBytes),hash(await zipResponse.body()));
  const entries = unzipSync(zipBytes);
  const manifest = JSON.parse(new TextDecoder().decode(entries['manifest.json']));
  assert.equal(manifest.manifest_version,3);
  assert.deepEqual(manifest.permissions,['sidePanel','contextMenus']);
  assert.deepEqual(manifest.host_permissions || [],[]);
  for (const file of [manifest.side_panel.default_path,manifest.background.service_worker,'main.js','pdf.worker.min.mjs']) assert.ok(entries[file],file);
  report.zip = {bytes:zipBytes.length,sha256:hash(zipBytes),manifestVersion:manifest.manifest_version};

  await page.getByLabel('Choose document').selectOption(sample.id);
  const airplane = page.getByRole('switch',{name:'Airplane Mode'});
  const consent = page.getByRole('checkbox',{name:'I reviewed the masked text'});
  report.mode = await page.getByLabel('Inference mode').inputValue();
  assert.equal(report.mode,'prefer_on_device');
  const masked = await page.locator('.prose').textContent();
  await page.getByTestId('hybrid-inspect').click();
  await page.getByTestId('hybrid-confirm').waitFor();
  assert.equal(await airplane.getAttribute('aria-checked'),'true');
  assert.equal(await consent.isChecked(),false);
  assert.equal(report.endpoints.length,0,'Opening the inspector must not contact Firebase');
  const preview = await page.locator('.hybrid-payload').textContent();
  assert.equal(JSON.parse(JSON.parse(preview).contents[0].parts[0].text).document,masked);
  report.sampleIdentifiers = sample.sensitiveValues.length;
  report.rawMatches = sample.sensitiveValues.filter(raw => (preview + masked).toLowerCase().includes(raw.toLowerCase())).length;
  assert.equal(report.rawMatches,0);
  report.previewBytes = Buffer.byteLength(preview);
  if (process.env.PROOF_DIR) await page.screenshot({path:process.env.PROOF_DIR + '/vaultbrief-live-inspector.png'});
  await page.getByTestId('hybrid-confirm').click();
  await page.waitForFunction(() => document.querySelector('.panes')?.getAttribute('aria-busy') === 'false',undefined,{timeout:50000});
  assert.equal(await airplane.getAttribute('aria-checked'),'false');
  assert.equal(await consent.isChecked(),true);
  report.status = (await page.getByRole('status').innerText()).trim();
  report.auditEngine = await page.locator('.telemetry .metric').last().locator('strong').innerText();
  report.confirmedSent = await page.locator('.wire-total').innerText();
  report.appCheckError = await appCheckFailure;
  report.exactCloudRequest = modelBody ? modelBody === preview : null;
  if (modelBody) assert.equal(report.exactCloudRequest,true);
  await page.getByTestId('accept').click();
  assert.equal(await page.getByRole('button',{name:'Undo accepted redline'}).isVisible(),true);
  await page.getByRole('button',{name:'Export memo'}).click();
  await page.getByRole('checkbox',{name:/Keep identifiers masked/}).uncheck();
  const memoDownload = page.waitForEvent('download');
  await page.getByRole('button',{name:'HTML memo'}).click();
  const memo = await memoDownload;
  const memoHtml = await Bun.file(await memo.path()).text();
  assert.ok(memoHtml.includes(sample.sensitiveValues[0]));
  assert.ok(memoHtml.includes('Accepted replacement'));
  report.restoredMemo = true;
  report.liveCloudVerified = report.auditEngine === 'Cloud model' && report.sdkHybridHeader && report.exactCloudRequest &&
    [':exchangeRecaptchaEnterpriseToken','accounts:signUp',':fetch',':generateContent',':commit'].every(path =>
      report.endpoints.some(endpoint => endpoint.path.endsWith(path) && endpoint.method === 'POST' && endpoint.status === 200)) &&
    report.consoleErrors.length === 0 && report.pageErrors.length === 0;
} finally {
  console.log(JSON.stringify(report,null,2));
  await browser.close();
}
if (!report.liveCloudVerified) process.exitCode = 1;
