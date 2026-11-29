import { mkdir, rm, copyFile, cp } from 'node:fs/promises';
import { join } from 'node:path';
import { zipDirectory } from './zip';
const root = import.meta.dir + '/..';
const pkg = await Bun.file(join(root, 'package.json')).json();
const allowed = ['FIREBASE_API_KEY','FIREBASE_AUTH_DOMAIN','FIREBASE_PROJECT_ID','FIREBASE_APP_ID','FIREBASE_STORAGE_BUCKET','FIREBASE_MESSAGING_SENDER_ID','FIREBASE_APPCHECK_SITE_KEY','FIREBASE_APPCHECK_DEBUG_TOKEN','FIREBASE_MODEL','FIREBASE_ALLOW_CLOUD','FIREBASE_ALLOW_METADATA_SYNC'];
const config = Object.fromEntries(allowed.map(k => [k, process.env[k] || '']));
if (config.FIREBASE_APPCHECK_DEBUG_TOKEN) throw new Error('Refusing to bundle a debug credential.');
const csp = "default-src 'self'; script-src 'self' https://www.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://www.google.com https://www.gstatic.com https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com; frame-src blob: https://www.google.com https://recaptcha.google.com; object-src 'none'; base-uri 'self'; form-action 'none'";
const html = (extension: boolean) => `<!doctype html>\n<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#f4f3ef">${extension ? '' : `<meta http-equiv="Content-Security-Policy" content="${csp}">`}<title>VaultBrief — Private document review</title><meta name="description" content="A private document workbench. Mask sensitive details locally, inspect outbound text, and review exact clause replacements."><link rel="icon" href="./favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="./main.css"></head><body><div id="app"></div><noscript>VaultBrief requires JavaScript for local document processing. No document has been uploaded.</noscript><script type="module" src="./main.js"></script></body></html>\n`;
await rm(join(root,'dist'), {recursive:true,force:true});
for (const target of ['web','extension'] as const) {
 const outdir=join(root,'dist',target);
 await mkdir(outdir,{recursive:true});
 const result = await Bun.build({entrypoints:[join(root,'src/main.ts')],outdir,target:'browser',format:'esm',splitting:true,minify:true,naming:{entry:'[name].[ext]',chunk:'chunks/[name]-[hash].[ext]',asset:'assets/[name]-[hash].[ext]'},define:{__VAULTBRIEF_CONFIG__:JSON.stringify(target === 'web' ? config : {}),__VAULTBRIEF_VERSION__:JSON.stringify(pkg.version)}});
 if (!result.success) { for (const log of result.logs) console.error(log); process.exit(1); }
 await Bun.write(join(outdir,target==='web'?'index.html':'sidepanel.html'),html(target==='extension'));
 await Bun.write(join(outdir,'favicon.svg'),'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="3" fill="#203c35"/><path d="M8 8l8 17L24 8M12 8l4 9 4-9" fill="none" stroke="#f4f3ef" stroke-width="2"/></svg>');
 await copyFile(join(root,'LICENSE'),join(outdir,'LICENSE'));
 await copyFile(join(root,'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'),join(outdir,'pdf.worker.min.mjs'));
 await cp(join(root,'node_modules/pdfjs-dist/standard_fonts'),join(outdir,'standard_fonts'),{recursive:true});
 await cp(join(root,'node_modules/pdfjs-dist/cmaps'),join(outdir,'cmaps'),{recursive:true});
 if(target==='extension') {
  const manifest=await Bun.file(join(root,'src/extension/manifest.json')).json();
  manifest.version=pkg.version;
  await Bun.write(join(outdir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  const worker=await Bun.build({entrypoints:[join(root,'src/extension/background.ts')],outdir,target:'browser',format:'esm',minify:true,naming:'[name].[ext]'});
  if(!worker.success)throw new Error(worker.logs.join('\n'));
 } else {
  const assets=[...new Bun.Glob('**/*').scanSync({cwd:outdir,onlyFiles:true})].map(p=>'./'+p);
  const hash=new Bun.CryptoHasher('sha256').update('offline-shell-v2');
  for(const path of assets)hash.update(await Bun.file(join(outdir,path)).arrayBuffer());
  const cache='vaultbrief-'+hash.digest('hex').slice(0,16);
  await Bun.write(join(outdir,'sw.js'),`const CACHE=${JSON.stringify(cache)};const ASSETS=${JSON.stringify(assets)};self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(path=>new Request(path,{cache:'reload'})))).then(()=>self.skipWaiting()));});self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('vaultbrief-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;const path=new URL(e.request.url).pathname;if(!ASSETS.some(a=>new URL(a,self.location).pathname===path)&&e.request.mode!=='navigate')return;e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request).catch(()=>e.request.mode==='navigate'?caches.match('./index.html'):Response.error())));});`);
 }
 console.log(`${target}: ${result.outputs.length} bundled assets → dist/${target}`);
}

// Keep the download out of the offline-shell precache. The ZIP unpacks directly
// to a directory Chrome accepts via Load unpacked (manifest at the root).
const archive = join(root, 'dist/VaultBrief-SidePanel.zip');
await zipDirectory(join(root, 'dist/extension'), archive);
await copyFile(archive, join(root, 'dist/web/VaultBrief-SidePanel.zip'));
