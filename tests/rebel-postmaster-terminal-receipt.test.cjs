'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../beta/rebel-postmaster.user.js'),'utf8');
function fixture(){
 const saved=[],calls=[];let mode='network',scope=true;
 const s={mailboxId:'a',folderId:'a:k',folderName:'Inbox',folderKey:'k',status:'complete',seen:['one','two'],lastSuccessAt:'2026-11-28T12:00:00Z'};
 const ctx={VERSION:'rebel-postmaster-1.2.39',Date,crawlMatchesPage:()=>scope,saveCrawl:x=>saved.push(JSON.parse(JSON.stringify(x))),request:async p=>{calls.push(JSON.parse(JSON.stringify(p)));if(mode==='network')throw Error('offline');return{workEmailIngestionState:{accepted:true,mailboxId:'a',folderId:mode==='wrong'?'a:other':'a:k',syncStatus:'complete',indexedCount:2,staleIgnored:mode==='stale'}}}};
 vm.createContext(ctx);const start=source.indexOf('function statePayload('),end=source.indexOf('function explicitFolderItemCount(',start);vm.runInContext(source.slice(start,end),ctx);
 return{ctx,s,saved,calls,setMode:x=>mode=x,setScope:x=>scope=x};
}
test('failed completion retains original acknowledged message count and exact receipt, then retries without rescanning',async()=>{
 const h=fixture();await assert.rejects(h.ctx.finishFolderReceipt(h.s),/offline/);
 assert.ok(h.s.pendingCompletionReceipt);assert.equal(h.saved[0].status,'error');assert.equal(h.saved[0].pendingCompletionReceipt.workEmailIngestionState.indexedCount,2);
 h.s.status='error';h.setMode('accepted');await h.ctx.finishFolderReceipt(h.s);
 assert.equal(h.s.status,'complete');assert.equal(h.s.pendingCompletionReceipt,undefined);assert.deepEqual(h.calls[0],h.calls[1]);
 assert.equal(h.s.lastSuccessAt,'2026-11-28T12:00:00Z');
});
test('wrong scope or stale receipt never qualifies as completed',async()=>{
 const h=fixture();h.setMode('wrong');await assert.rejects(h.ctx.finishFolderReceipt(h.s),/not acknowledged/);
 h.setScope(false);await assert.rejects(h.ctx.finishFolderReceipt(h.s),/identity changed/);assert.equal(h.calls.length,1);
 h.setScope(true);h.setMode('stale');await assert.rejects(h.ctx.finishFolderReceipt(h.s),/newer cloud/);assert.equal(h.s.pendingCompletionReceipt,undefined);assert.equal(h.s.completionReceiptSuperseded,true);
});
test('native completion paths use exact receipt and defer error receipt while completion is pending',()=>{
 const body=source.slice(source.indexOf('async function runFolderSync('),source.indexOf('function hiddenNativeSourceError('));
 assert.equal((body.match(/await finishFolderReceipt\(s\)/g)||[]).length,5);
 assert.match(body,/if\(s.pendingCompletionReceipt\)\{await finishFolderReceipt\(s\)/);
 assert.match(body,/if\(!s.pendingCompletionReceipt&&!s.completionReceiptSuperseded\)await reportCrawl\(s\)/);
 assert.match(source,/!target.crawlCheckpoint\?\.pendingCompletionReceipt/);
});

test('actual folder resume retries saved completion receipt without native list reads or resetting checkpoint',async()=>{
 const h=fixture();await assert.rejects(h.ctx.finishFolderReceipt(h.s),/offline/);h.setMode('accepted');
 const ctx=h.ctx;let reset=0,native=0;
 Object.assign(ctx,{paired:()=>true,state:{busy:false},crawlAbort:false,render:()=>{},crawlState:()=>h.s,newCrawl:()=>{reset++;throw Error('must retain checkpoint')},clearCrawl:()=>{reset++},resetFailedCrawlCursor:()=>{reset++},stableSnapshot:async()=>{native++;throw Error('native read not needed')},noteFolderCoverage:()=>{native++},clean:String});
 vm.runInContext(source.slice(source.indexOf('async function runFolderSync('),source.indexOf('function hiddenNativeSourceError(')),ctx);
 await ctx.runFolderSync({fresh:false});
 assert.equal(reset,0);assert.equal(native,0);assert.equal(h.s.status,'complete');assert.equal(ctx.state.kind,'success');assert.equal(ctx.state.busy,false);assert.equal(h.calls.length,2);assert.deepEqual(h.calls[0],h.calls[1]);
});
test('manifest acknowledgement requires exact scope/status and not stale; running server count may legitimately retain old total',async()=>{
 const start=source.indexOf('async function reportMailboxManifest('),end=source.indexOf('// Report current terminal',start);
 let mode='complete',ack={accepted:true,mailboxId:'a',folderId:'a:manifest',syncStatus:'complete',indexedCount:2},calls=0,scope=true;
 const ctx={mailboxMatches:()=>scope,mailboxManifestPayload:()=>({workEmailIngestionState:{mailboxId:'a',folderId:'a:manifest',syncStatus:mode,indexedCount:2}}),request:async()=>{calls++;return{workEmailIngestionState:ack}}};
 vm.createContext(ctx);vm.runInContext(source.slice(start,end),ctx);const ms={mailboxId:'a',folders:[{}]};
 assert.equal(await ctx.reportMailboxManifest(ms),true);
 for(const p of [{staleIgnored:true},{folderId:'a:wrong'},{syncStatus:'running'},{indexedCount:3}]){
   const old=ack;ack={...ack,...p};await assert.rejects(ctx.reportMailboxManifest(ms),/exact mailbox manifest/);ack=old;
 }
 mode='running';ack={...ack,syncStatus:'running',indexedCount:5};assert.equal(await ctx.reportMailboxManifest(ms),true);
 scope=false;const before=calls;assert.equal(await ctx.reportMailboxManifest(ms),false);assert.equal(calls,before);
});
