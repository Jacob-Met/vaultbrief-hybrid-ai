import { importDocument, DocumentImportError } from './core/import';
import type { AppState, WorkbenchActions, WireEvent } from './core/types';
import { SAMPLE_DOCUMENTS, shieldDocument, verifyOutbound, getNanoStatus, enhanceShieldWithNano, prepareVerifiedEnvelope } from './privacy';
import { analyzeLocally, analyzeDocument, exportMemo } from './ai';
import { getFirebaseStatus, modelRequest } from './firebase';
import { createWorkbench } from './ui';
const root=document.getElementById('app');
if(!root)throw new Error('Missing workbench mount');
const initial=SAMPLE_DOCUMENTS[0];
if(!initial)throw new Error('No sample documents supplied');
let state:AppState={title:initial.title,kind:initial.kind,sampleId:initial.id,source:initial.text,shield:null,audit:null,acceptedIds:[],selectedClause:null,mode:'prefer_on_device',offline:true,cloudReviewed:false,busy:false,status:'Ready for private review',wire:[],masked:true,firebase:getFirebaseStatus(),nanoStatus:'unavailable',error:null};
let epoch=0;
let active:AbortController|null=null;
let extraSensitive:string[]=[];
let editTimer:ReturnType<typeof setTimeout>|undefined;
function cancel(){epoch++;active?.abort();active=null;state.busy=false;}
function render(){view.render(state);}
function addWire(event:WireEvent){state.wire=[...state.wire,event].slice(-30);render();}
function localReview(){
 cancel();state.cloudReviewed=false;state.error=null;
 try{
  if(state.source.length>100_000)throw new DocumentImportError('Use fewer than 100,000 characters for one review.');
  const shield=shieldDocument(state.source,{extraSensitive});state.shield=shield;
  state.audit=analyzeLocally(shield.masked,state.kind);
  state.acceptedIds=[];state.selectedClause=state.audit.clauses[0]?.id??null;
  let payload='';
  try{payload=JSON.stringify(modelRequest(prepareVerifiedEnvelope(shield,state.kind)));}catch{}
  const verifiedPreview=!!payload;
  const check=verifyOutbound(payload,shield);
  state.wire=[{id:crypto.randomUUID(),at:new Date().toISOString(),destination:'Firebase AI Logic · exact local preview',status:check.safe&&verifiedPreview?'prepared':'blocked',payload:check.safe?payload:'',bytes:check.safe?new TextEncoder().encode(payload).length:0,piiMatches:check.leaks,detail:check.safe?'Known-entity scan passed. Review the masked document before allowing cloud access.':'Outbound preview blocked by the privacy verifier.'}];
  state.status=`${shield.entities.length} private details masked · ${state.audit.clauses.length} clauses to review`;
 }catch{state.shield=null;state.audit=null;state.error='This document could not be processed locally. Shorten the text and try again.';state.status='Review paused';}
 render();
}
async function review(cloud:boolean){
 if(!state.shield||state.shield.original!==state.source)localReview();
 if(!state.shield)return;
 if(cloud&&state.mode==='only_on_device'){state.error='On-device-only routing is selected.';render();return;}
 if(cloud&&!state.cloudReviewed){state.error='Review the masked text and confirm it is ready before cloud analysis.';render();return;}
 if(cloud&&state.offline){state.error='Airplane Mode is on. Turn it off to request cloud review.';render();return;}
 cancel();const current=epoch;const controller=new AbortController();active=controller;state.busy=true;state.error=null;state.status=cloud?'Checking the masked payload before cloud review…':'Reviewing locally…';render();
 try{
  let shield=state.shield;
  if(!cloud&&state.nanoStatus==='available')shield=await enhanceShieldWithNano(shield,controller.signal);
  if(current!==epoch)return;
  if(state.shield!==shield){state.cloudReviewed=false;state.shield=shield;state.wire=[];}
  const audit=await analyzeDocument(shield,{mode:cloud?state.mode:'only_on_device',offline:state.offline,allowCloud:cloud,kind:state.kind,signal:controller.signal,onWire:event=>{if(current===epoch)addWire(event);}});
  if(current!==epoch)return;
  state.audit=audit;state.acceptedIds=[];state.selectedClause=audit.clauses[0]?.id??null;
  state.status=audit.fallbackReason||`${audit.clauses.length} review findings · ${audit.route==='cloud'?'Cloud Gemini':audit.route==='on-device'?'On-device model':'Local rules'}`;
 }catch{if(current===epoch){state.error='Review could not complete. Your local review remains available.';state.status='Local review available';}}
 finally{if(current===epoch){state.busy=false;active=null;render();}}
}
function exportFile(format:'md'|'html'|'pdf',anonymized:boolean){
 if(!state.shield||!state.audit)return;
 try{
  const memo=exportMemo({title:state.title,original:state.source,shield:state.shield,audit:state.audit,acceptedIds:state.acceptedIds,anonymized,format:format==='md'?'md':'html'});
  const url=URL.createObjectURL(new Blob([memo.content],{type:memo.mime}));
  if(format==='pdf'){
   const frame=document.createElement('iframe');frame.setAttribute('title','Print review memo');frame.className='print-frame';frame.src=url;
   frame.onload=()=>{frame.contentWindow?.focus();frame.contentWindow?.print();setTimeout(()=>{frame.remove();URL.revokeObjectURL(url);},60000);};document.body.append(frame);
  }else{const a=document.createElement('a');a.href=url;a.download=memo.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}
  state.status=anonymized?'Anonymized memo prepared locally':'Memo prepared locally with restored details';render();
 }catch{state.error='Export stopped because the selected replacements could not be applied safely.';render();}
}
const actions:WorkbenchActions={
 onCloudReviewed(reviewed){if(!reviewed)cancel();state.cloudReviewed=reviewed;render();},
 onSample(id){const sample=SAMPLE_DOCUMENTS.find(d=>d.id===id);if(!sample)return;clearTimeout(editTimer);extraSensitive=[];state={...state,title:sample.title,kind:sample.kind,sampleId:sample.id,source:sample.text};localReview();},
 onSource(text){cancel();state.cloudReviewed=false;state.source=text;state.sampleId='';state.title='Untitled private document';state.kind='custom';state.shield=null;state.audit=null;state.acceptedIds=[];state.selectedClause=null;state.wire=[];state.error=null;state.status='Editing locally…';clearTimeout(editTimer);editTimer=setTimeout(localReview,320);},
 onAnalyze(){clearTimeout(editTimer);void review(false);},onCloudAudit(){clearTimeout(editTimer);void review(true);},
 onConfirmHybrid(){
  if(state.busy||!state.firebase.cloudAllowed||state.mode==='only_on_device'||!state.shield||state.shield.original!==state.source)return;
  if(!state.wire.some(e=>e.status==='prepared'&&e.payload&&!e.piiMatches))return;
  clearTimeout(editTimer);state.offline=false;state.cloudReviewed=true;state.masked=true;void review(true);
 },
 onOffline(offline){cancel();state.offline=offline;state.status=offline?'Airplane Mode · cloud access disabled':'Online permission enabled · cloud review still requires your action';state.error=null;render();},
 onMode(mode){state.mode=mode;if(mode==='only_on_device'){cancel();state.status='On-device routing selected';}render();},
 onMasked(masked){state.masked=masked;render();},onSelectClause(id){state.selectedClause=id;render();},
 onAccept(id){const clause=state.audit?.clauses.find(c=>c.id===id);if(!clause||!state.shield)return;if(state.acceptedIds.includes(id)){state.acceptedIds=state.acceptedIds.filter(v=>v!==id);}else{const others=state.audit?.clauses.filter(c=>state.acceptedIds.includes(c.id))||[];if(others.some(c=>c.start<clause.end&&clause.start<c.end)){state.error='This replacement overlaps another accepted edit. Undo that edit first.';render();return;}if(state.shield.masked.slice(clause.start,clause.end)!==clause.original){state.error='The source changed. Run the review again before accepting this replacement.';render();return;}state.acceptedIds=[...state.acceptedIds,id];}state.error=null;state.status=`${state.acceptedIds.length} replacement${state.acceptedIds.length===1?'':'s'} accepted locally`;render();},
 onExport:exportFile,
 async onImport(file){cancel();const current=epoch;state.busy=true;state.error=null;state.status='Extracting document text on this device…';render();try{const text=await importDocument(file);if(current!==epoch)return;extraSensitive=[];state.source=text;state.title=file.name.replace(/\.[^.]+$/,'');state.kind='custom';state.sampleId='';localReview();}catch(error){if(current!==epoch)return;state.busy=false;state.error=error instanceof DocumentImportError?error.message:'The document could not be read locally.';render();}},
 onProtect(text){const value=text.trim();if(!value)return;extraSensitive.push(value);localReview();}
};
const view=createWorkbench(root,actions,SAMPLE_DOCUMENTS);
localReview();
void getNanoStatus().then(status=>{state.nanoStatus=status;render();}).catch(()=>{});
interface ExtensionAPI { runtime:{onMessage:{addListener:(listener:(message:unknown)=>void)=>void};sendMessage:(message:unknown)=>Promise<unknown>}; windows:{getCurrent:()=>Promise<{id?:number}>} }
const extension=(globalThis as unknown as {chrome?:ExtensionAPI}).chrome;
if(location.protocol==='chrome-extension:'&&extension?.runtime&&extension.windows){
 let windowId:number|undefined;
 const consume=(message:unknown)=>{if(typeof message!=='object'||message===null)return;const m=message as Record<string,unknown>;if(m.type==='VAULTBRIEF_SELECTION_AVAILABLE'&&m.windowId===windowId){void extension.runtime.sendMessage({type:'VAULTBRIEF_PANEL_READY',windowId}).then(consume).catch(()=>{});return;}if(m.type!=='VAULTBRIEF_SELECTION'||typeof m.text!=='string'||m.text.length>2_000_000)return;if(typeof m.windowId==='number'&&m.windowId!==windowId)return;state.source=m.text;state.title='Selected page text';state.kind='custom';state.sampleId='';extraSensitive=[];localReview();};
 extension.runtime.onMessage.addListener(consume);
 void extension.windows.getCurrent().then(async win=>{windowId=win.id;consume(await extension.runtime.sendMessage({type:'VAULTBRIEF_PANEL_READY',windowId}));}).catch(()=>{});
}
if(location.protocol!=='chrome-extension:'&&'serviceWorker' in navigator){void navigator.serviceWorker.register('./sw.js').catch(()=>{});}
