'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../beta/rebel-postmaster.user.js'),'utf8');
function fixture(){
 let current={key:'id:two',name:'Same'},account='mailbox-a',candidates=[{key:'id:one',name:'Same'},current];
 const ctx={selectedFolderCandidate:()=>current,currentFolderKey:()=>current?.key||'',mailboxId:()=>account,mailboxMatches:m=>!!account&&m?.mailboxId===account,folderCandidates:()=>candidates,folderName:()=>current?.name||'Same',folderId:()=>account+':name:same',clean:v=>String(v||'').trim(),location:{href:'https://outlook.cloud.microsoft/mail/same'},URL};
 vm.createContext(ctx);
 vm.runInContext(source.slice(source.indexOf('function targetForCurrentPage('),source.indexOf('function scopedPartialCheckpoint('))+source.slice(source.indexOf('function crawlMatchesPage('),source.indexOf('async function uploadNewRows(')),ctx);
 return{ctx,setCurrent:v=>current=v,setAccount:v=>account=v,setCandidates:v=>candidates=v};
}
test('exact folder identity wins over an earlier same-named folder',()=>{
 const h=fixture(),a={key:'id:one',name:'Same'},b={key:'id:two',name:'Same'},ms={mailboxId:'mailbox-a',folders:[a,b]};
 assert.equal(h.ctx.targetForCurrentPage(ms),b);
 assert.equal(h.ctx.targetForCurrentPage({...ms,mailboxId:'wrong'}),null);
 assert.equal(h.ctx.targetMatchesPage({...a,href:'https://outlook.cloud.microsoft/mail/same'}),false);
});
test('missing selection and ambiguous aliases cannot authorize folder reads or checkpoint reuse',()=>{
 const h=fixture(),alias={key:'name:same',name:'Same'};
 assert.equal(h.ctx.targetMatchesPage(alias),false);
 h.setCandidates([{key:'id:two',name:'Same'}]);assert.equal(h.ctx.targetMatchesPage(alias),true);
 assert.equal(h.ctx.crawlMatchesTarget({mailboxId:'mailbox-a',folderName:'Same'},alias),false);
 const saved={mailboxId:'mailbox-a',folderId:'mailbox-a:name:same',folderKey:'id:two'};
 assert.equal(h.ctx.crawlMatchesPage(saved),true);
 h.setCurrent(null);assert.equal(h.ctx.crawlMatchesPage(saved),false);assert.equal(h.ctx.targetMatchesPage(alias),false);
 h.setAccount('');assert.equal(h.ctx.crawlMatchesTarget(saved,{key:'id:two'}),false);
});
