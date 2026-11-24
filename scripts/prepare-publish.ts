import {spawnSync} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
const root=join(import.meta.dir,'..');
const base=process.argv[2]||'3453e4ea628249d6264dcd34dc8575dc64373497';
const dir=process.argv[3]||'/workspace/tmp/vaultbrief/git-publish';
function git(args:string[]){const p=spawnSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:50_000_000});if(p.status)throw Error(p.stderr);return p.stdout;}
if(git(['remote','get-url','origin']).trim()!=='https://github.com/Jacob-Met/vaultbrief-hybrid-ai.git')throw Error('Wrong repository');
if(!/^[a-f0-9]{40}$/.test(base))throw Error('Expected a full base commit');
await mkdir(dir,{recursive:true});
const shas=git(['rev-list','--reverse','--topo-order',base+'..main']).trim().split('\n').filter(Boolean);
const index=[];
for(const sha of shas){
 const data=git(['show','-s','--format=%H%n%T%n%P%n%B',sha]).split('\n');
 const tree=data[1]!;const parents=data[2]!.split(' ').filter(Boolean);const message=data.slice(3).join('\n').trimEnd();
 const diff=git(['diff','--no-renames','--name-status','-z',parents[0]!,sha]).split('\0');
 const entries:Record<string,unknown>[]=[];
 for(let i=0;i<diff.length&&diff[i];i+=2){
  const status=diff[i]!,path=diff[i+1]!;
  if(status==='D'){entries.push({path,mode:'100644',type:'blob',sha:null});continue;}
  const line=git(['ls-tree',sha,'--',path]);const mode=line.split(' ')[0]!;
  const content=git(['show',sha+':'+path]);
  if(content.includes('\0'))throw Error('Publish helper accepts UTF-8 source files only: '+path);
  entries.push({path,mode,type:'blob',content});
 }
 const file=join(dir,sha+'.json');
 await Bun.write(file,JSON.stringify({sha,tree,parents,message,entries}));
 index.push({sha,tree,parents,message,file,bytes:(await Bun.file(file).size)});
}
await Bun.write(join(dir,'index.json'),JSON.stringify(index));
console.log(JSON.stringify({commits:index.length,head:git(['rev-parse','HEAD']).trim(),index:join(dir,'index.json')}));
