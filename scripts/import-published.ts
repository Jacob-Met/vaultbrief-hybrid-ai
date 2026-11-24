import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
const root=join(import.meta.dir,'..');
const input=process.argv[2];
if(!input)throw Error('Supply the verified GitHub commit metadata JSONL file.');
function git(args:string[],stdin?:string){const p=spawnSync('git',args,{cwd:root,input:stdin,encoding:'utf8',maxBuffer:50_000_000});if(p.status)throw Error(p.stderr);return p.stdout.trim();}
if(git(['remote','get-url','origin'])!=='https://github.com/Jacob-Met/vaultbrief-hybrid-ai.git')throw Error('Wrong repository');
interface Person {name:string;email:string;date:string}
interface RemoteCommit {sha:string;tree:{sha:string};author:Person;committer:Person;parents:{sha:string}[];message:string;verification?:{payload:string|null;signature:string|null}}
const map=new Map<string,string>();
for(const line of (await Bun.file(input).text()).split('\n').filter(Boolean)){
 const {localSha,remote}=JSON.parse(line) as {localSha:string;remote:RemoteCommit};
 if(git(['rev-parse',localSha+'^{tree}'])!==remote.tree.sha)throw Error('Source tree mismatch');
 const match=(raw:string)=>createHash('sha1').update(`commit ${Buffer.byteLength(raw)}\0`).update(raw).digest('hex')===remote.sha;
 let raw:string|undefined;
 if(remote.verification?.payload&&remote.verification.signature){
  const payload=remote.verification.payload, cut=payload.indexOf('\n\n');
  const signed=payload.slice(0,cut)+'\ngpgsig '+remote.verification.signature.trimEnd().replaceAll('\n','\n ')+'\n'+payload.slice(cut);
  if(match(signed))raw=signed;
 }
 for(let offset=-720;offset<=840&&!raw;offset+=15){
  const zone=(offset<0?'-':'+')+String(Math.floor(Math.abs(offset)/60)).padStart(2,'0')+String(Math.abs(offset)%60).padStart(2,'0');
  const person=(p:Person)=>`${p.name} <${p.email}> ${Math.floor(Date.parse(p.date)/1000)} ${zone}`;
  for(const ending of ['', '\n']){
   const value=`tree ${remote.tree.sha}\n${remote.parents.map(p=>'parent '+p.sha+'\n').join('')}author ${person(remote.author)}\ncommitter ${person(remote.committer)}\n\n${remote.message}${ending}`;
   if(match(value)){raw=value;break;}
  }
 }
 if(!raw)throw Error('Could not reconstruct GitHub commit '+remote.sha);
 const imported=git(['hash-object','-t','commit','-w','--stdin'],raw);
 if(imported!==remote.sha)throw Error('Imported commit mismatch');
 map.set(localSha,remote.sha);
}
if(process.argv.includes('--align')){
 if(git(['status','--porcelain']))throw Error('Commit the worktree before aligning refs.');
 const head=git(['rev-parse','HEAD']);const mapped=map.get(head);
 if(!mapped)throw Error('Published main head missing');
 git(['update-ref','refs/vaultbrief/local-history',head]);
 for(const branch of ['main','feat/p1-privacy','feat/p2-hybrid-ai','feat/p3-ui-ext']){
  const old=git(['rev-parse','refs/heads/'+branch]);const next=map.get(old);
  if(next)git(['update-ref','-m','Align with verified GitHub publication','refs/heads/'+branch,next,old]);
 }
 git(['update-ref','refs/remotes/origin/main',mapped]);
 console.log(JSON.stringify({alignedMain:mapped,sourceTree:git(['rev-parse','HEAD^{tree}']),imported:map.size}));
}else console.log(JSON.stringify({imported:map.size}));
