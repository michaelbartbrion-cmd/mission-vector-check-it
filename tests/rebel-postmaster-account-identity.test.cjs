'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../beta/rebel-postmaster.user.js'),'utf8');
function between(a,b){const start=source.indexOf(a),end=source.indexOf(b,start);assert.ok(start>=0&&end>start,'Missing test source');return source.slice(start,end)}
const hint=between('function mailboxHint(){','function currentFolderKey(){');
const matched=source.match(/function mailboxMatches\(s\)\{[^\r\n]+/);
assert.ok(matched,'Missing scope match function');
function context({title='',label='',visibleLabel=true}={}){
 const element={label,visible:visibleLabel};
 const ctx={
  document:{title,querySelectorAll:()=>label?[element]:[]},
  clean:x=>String(x||'').trim(),
  attr:(el,key)=>key==='aria-label'?el.label:'',
  visible:el=>el.visible,
  hash:s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(36)}
 };
 vm.createContext(ctx);
 vm.runInContext(hint+'\n'+matched[0],ctx);
 return ctx;
}
test('account manager label reproduces the existing mailbox ID',()=>{
 const c=context({title:'Mail - Michael Brion - Outlook',label:'Account manager for Michael Brion'});
 assert.equal(c.mailboxHint(),'Account manager for Michael Brion');
 assert.equal(c.mailboxId(),'outlook:1yhbdbn');
 assert.equal(c.mailboxMatches({mailboxId:'outlook:1yhbdbn'}),true);
});
test('folder titles recover the exact same account identity while account button loads',()=>{
 for(const title of ['Mail - Michael Brion - Outlook','Notes - Michael Brion - Outlook','Vector Check It - Michael Brion - Outlook','Inbox - Michael Brion - Outlook - Other']){
  const c=context({title});
  assert.equal(c.mailboxHint(),'Account manager for Michael Brion');
  assert.equal(c.mailboxId(),'outlook:1yhbdbn');
  assert.equal(c.mailboxMatches({mailboxId:'outlook:1yhbdbn'}),true);
 }
});
test('visible canonical account control always wins over an unrelated page title',()=>{
 const c=context({title:'Mail - Different Person - Outlook',label:'Account manager for Michael Brion'});
 assert.equal(c.mailboxId(),'outlook:1yhbdbn');
});
test('unknown Outlook sign-in/loading page never fabricates a mailbox identity',()=>{
 for(const title of ['Outlook','Sign in - Microsoft','Mail','']){
  const c=context({title});
  assert.equal(c.mailboxId(),'');
  assert.equal(c.mailboxMatches({mailboxId:'outlook:1yhbdbn'}),false);
 }
});
test('complete manifest clears stale last_error after genuine folder verification',()=>{
 const part=between('function mailboxManifestPayload(ms){','async function reportMailboxManifest(');
 const ctx={VERSION:'rebel-postmaster-1.2.36',MANIFEST_PROVIDER:'test',mailboxManifestFingerprint:()=> 'digest',mailboxSummary:ms=>({folders:ms.folders.length,complete:ms.folders.filter(f=>f.status==='complete').length,errors:ms.folders.filter(f=>f.status==='error').length,indexed:3})};
 vm.createContext(ctx);vm.runInContext(part,ctx);
 const ms={mailboxId:'outlook:1yhbdbn',status:'complete',lastError:'Old network timeout',folders:[{status:'complete'}]};
 assert.equal(ctx.mailboxManifestPayload(ms).workEmailIngestionState.lastError,'');
 ms.status='complete_with_errors';ms.folders=[{status:'error'}];
 assert.match(ctx.mailboxManifestPayload(ms).workEmailIngestionState.lastError,/Old network timeout/);
});
test('Postmaster never presents the prior mailbox as complete when identity is unverified',()=>{
 assert.match(source,/SCOPE UNVERIFIED/);
 assert.match(source,/VERIFY REQUIRED/);
 assert.match(source,/if\(!mailboxId\(\)\)throw new Error\('Outlook account identity not confirmed/);
 assert.match(source,/@version\s+1\.2\.39/);
});

test('startup resumes interrupted exact mailbox only after the Outlook identity is ready',async()=>{
 const start=source.indexOf('function bootResumeIntent('),end=source.indexOf('function startUiWatchdog()',start);
 assert.ok(start>=0&&end>start,'Deferred startup recovery is missing');
 function fixture({mailboxStatus='running',folderStatus='running'}={}){
  let account='',folder='',ms={mailboxId:'a',status:mailboxStatus},cs={mailboxId:'a',folderKey:'inbox',status:folderStatus},locked=false;
  const calls=[],traces=[],state={busy:false};
  const ctx={state,document:{visibilityState:'visible'},pendingDeferredTarget:()=>null,sourceAvailability:()=>({nativeRoots:1,credibleRows:0,listBusy:false}),paired:()=>true,mailboxId:()=>account,selectedFolderCandidate:()=>folder?{key:folder}:null,
   mailboxState:()=>ms,crawlState:()=>cs,mailboxMatches:s=>!!s&&s.mailboxId===account,
   crawlMatchesPage:s=>!!s&&s.mailboxId===account&&s.folderKey===folder,
   navigator:{locks:{request:async(name,options,callback)=>{assert.equal(name,'mvci-postmaster-visible-a');assert.equal(options.ifAvailable,true);return callback(locked?null:{name})}}},
   runMailboxSync:async opts=>{calls.push(['mailbox',opts.fresh]);ms.status='complete_with_errors';},
   runFolderSync:async opts=>{calls.push(['folder',opts.fresh]);cs.status='complete';},trace:(...args)=>traces.push(args),clean:String};
  vm.createContext(ctx);vm.runInContext(source.slice(start,end),ctx);
  ctx.armBootResume(ms,cs);
  return {ctx,calls,state,ms,cs,setScope:(a,f)=>{account=a;folder=f},setLocked:v=>{locked=v}};
 }
 const h=fixture();await h.ctx.tryBootResume();assert.equal(h.calls.length,0);
 h.setScope('wrong','inbox');await h.ctx.tryBootResume();assert.equal(h.calls.length,0);
 h.setScope('a','');await h.ctx.tryBootResume();assert.equal(h.calls.length,0);
 h.setScope('a','inbox');h.setLocked(true);await h.ctx.tryBootResume();assert.equal(h.calls.length,0);
 h.setLocked(false);await h.ctx.tryBootResume();await h.ctx.tryBootResume();assert.deepEqual(h.calls,[['mailbox',false]]);
 const paused=fixture();paused.ms.status='paused';paused.setScope('a','inbox');await paused.ctx.tryBootResume();assert.equal(paused.calls.length,0);
 const failed=fixture({mailboxStatus:'complete_with_errors'});failed.setScope('a','inbox');await failed.ctx.tryBootResume();assert.equal(failed.calls.length,0);
 const manual=fixture();manual.setScope('a','inbox');manual.state.busy=true;await manual.ctx.tryBootResume();manual.state.busy=false;await manual.ctx.tryBootResume();assert.equal(manual.calls.length,0);
 const f=fixture({mailboxStatus:'pending'});f.setScope('a','other');await f.ctx.tryBootResume();assert.equal(f.calls.length,0);f.setScope('a','inbox');await f.ctx.tryBootResume();assert.deepEqual(f.calls,[['folder',false]]);
});

test('ordinary startup recovers a previously read terminal receipt once without native readiness, but respects pause and exact scope',async()=>{
 const start=source.indexOf('function bootResumeIntent('),end=source.indexOf('function startUiWatchdog()',start);
 let account='wrong',folder='other',calls=0,locked=false,native=0;const ms={mailboxId:'a',status:'complete_with_errors'},cs={mailboxId:'a',folderKey:'k',status:'error',pendingCompletionReceipt:{workEmailIngestionState:{syncStatus:'complete'}}};
 const ctx={state:{busy:false},document:{visibilityState:'hidden'},paired:()=>true,mailboxId:()=>account,selectedFolderCandidate:()=>({key:folder}),mailboxState:()=>ms,crawlState:()=>cs,crawlMatchesPage:c=>c.mailboxId===account&&c.folderKey===folder,navigator:{locks:{request:async(_n,_o,cb)=>cb(locked?null:{})}},sourceAvailability:()=>{native++;throw Error('native list not needed')},pendingDeferredTarget:()=>null,syncManualFolderWithManifest:async()=>{calls++;delete cs.pendingCompletionReceipt;cs.status='complete'},runFolderSync:async()=>{throw Error('unexpected native scan')},runMailboxSync:async()=>{throw Error('unexpected native scan')},trace:()=>{},clean:String};
 vm.createContext(ctx);vm.runInContext(source.slice(start,end),ctx);
 ctx.armBootResume(ms,cs);await ctx.tryBootResume();assert.equal(calls,0);
 account='a';await ctx.tryBootResume();assert.equal(calls,0);
 folder='k';locked=true;await ctx.tryBootResume();assert.equal(calls,0);
 locked=false;await ctx.tryBootResume();await ctx.tryBootResume();assert.equal(calls,1);assert.equal(native,0);
 cs.status='error';cs.pendingCompletionReceipt={};ms.status='paused';assert.equal(ctx.bootResumeIntent(ms,cs),null);
 ms.status='complete_with_errors';cs.status='paused';assert.equal(ctx.bootResumeIntent(ms,cs),null);
 cs.status='error';delete cs.pendingCompletionReceipt;assert.equal(ctx.bootResumeIntent(ms,cs),null);
});
