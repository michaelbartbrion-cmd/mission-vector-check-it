'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'../beta/rebel-postmaster.user.js'),'utf8');
const c={};vm.createContext(c);vm.runInContext(src.slice(src.indexOf('function recordCurrentViewport('),src.indexOf('function newCrawl(')),c);
test('current traversal can reconcile removed or moved messages without retransmitting archived IDs',()=>{
 const s={seen:['old','a','b'],lastKey:'old'},p=new Set();
 c.recordCurrentViewport(p,[{_strongId:true,messageKey:'a'},{_strongId:true,messageKey:'b'}],s);
 c.recordCurrentViewport(p,[{_strongId:true,messageKey:'b'}],s);
 c.reconcileCurrentPass(s,p,2,2);
 assert.deepEqual(Array.from(s.seen),['a','b']);assert.equal(s.lastKey,'b');
});
test('missing, changing, or unknown native totals cannot falsely prune prior membership',()=>{
 for(const [start,end] of [[3,2],[null,null],[null,2],[2,null],[2,3]]){
  const s={seen:['old','a','b']};
  assert.throws(()=>c.reconcileCurrentPass(s,new Set(['a','b']),start,end));
  assert.deepEqual(s.seen,['old','a','b']);
 }
 const s={seen:['a','b']};assert.throws(()=>c.recordCurrentViewport(new Set(),[{_strongId:true,messageKey:'new'}],s),/unacknowledged/);
 c.reconcileCurrentPass(s,new Set(['a','b']),null,null);assert.deepEqual(Array.from(s.seen),['a','b']);
});
test('crawler starts at real top, counts distinct witnessed current rows, and retains prior acknowledgement set until reconciliation',()=>{
 const run=src.slice(src.indexOf('async function runFolderSync('),src.indexOf('function hiddenNativeSourceError('));
 assert.match(run,/const pass=new Set\(\),countAtStart=currentFolderItemCount\(\);scroller.scrollTop=0/);
 assert.match(run,/await uploadNewRows\(strong,s\);recordCurrentViewport\(pass,strong,s\)/);
 assert.match(run,/pass.size<expected&&bottomRetries<3/);
 assert.match(run,/reconcileCurrentPass\(s,pass,countAtStart,currentFolderItemCount\(\)\);assertFolderCoverage\(s\)/);
});

test('actual scrolling folder run reconciles exact top-to-bottom pass and sends no duplicate archive messages',async()=>{
 const s={mailboxId:'a',folderId:'a:k',folderKey:'k',folderName:'Inbox',status:'error',seen:['old','a','b'],steps:12,lastTop:200};
 let top=200,uploaded=0,completed=0;const scroll={isConnected:true,clientHeight:100,scrollHeight:300,get scrollTop(){return top},set scrollTop(v){top=Math.max(0,Math.min(200,v))}};
 const rows=()=>[{_strongId:true,messageKey:top<100?'a':'b'}];
 const ctx={paired:()=>true,state:{busy:false},crawlAbort:false,render:()=>{},crawlState:()=>s,crawlMatchesPage:()=>true,resetFailedCrawlCursor:x=>{x.steps=0;x.lastTop=0},noteFolderCoverage:()=>2,currentFolderItemCount:()=>2,saveCrawl:()=>{},reportCrawl:async()=>{},stableNonMailNotesView:async()=>false,stableSnapshot:async()=>({messages:rows(),settled:true,assessment:{validRows:1}}),credibleMessageRow:()=>true,uploadNewRows:async r=>{uploaded+=r.filter(x=>!s.seen.includes(x.messageKey)).length;return 0},listScroller:()=>scroll,stableCrawlViewport:async()=>rows(),wait:async()=>{},MAX_CRAWL_STEPS:20,assertFolderCoverage:x=>assert.equal(x.seen.length,2),finishFolderReceipt:async()=>{completed++},clean:String,Date};
 vm.createContext(ctx);
 vm.runInContext(src.slice(src.indexOf('function recordCurrentViewport('),src.indexOf('function newCrawl('))+src.slice(src.indexOf('async function runFolderSync('),src.indexOf('function hiddenNativeSourceError(')),ctx);
 await ctx.runFolderSync();
 assert.equal(s.status,'complete');assert.equal(completed,1);assert.equal(uploaded,0);assert.deepEqual(Array.from(s.seen),['a','b']);
});
