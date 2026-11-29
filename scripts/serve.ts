import { resolve, extname, sep } from 'node:path';
const root=resolve(import.meta.dir,'../dist/web');
const mime:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.wasm':'application/wasm','.zip':'application/zip'};
const server=Bun.serve({port:Number(process.env.PORT||4179),hostname:'127.0.0.1',async fetch(request){
 let path:string;
 try { path=decodeURIComponent(new URL(request.url).pathname); } catch {return new Response('Bad path',{status:400});}
 const target=resolve(root,'.'+(path==='/'?'/index.html':path));
 if(!target.startsWith(root+sep))return new Response('Not found',{status:404});
 const file=Bun.file(target); if(!await file.exists())return new Response('Not found',{status:404});
 return new Response(file,{headers:{'Content-Type':mime[extname(target)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
}});
console.log(`VaultBrief listening at ${server.url}`);
