'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../beta/rebel-scout.user.js'),'utf8');
const begin=source.indexOf('async function captureRanking('),end=source.indexOf('const prior = loadJSON',begin);
const code=source.slice(begin,end);
function harness({expected='2026-12-27',before='2026-12-27',after=before,stable=true,paired=true,result='good'}={}){
 let dateReads=0;const posts=[],state={};
 const rows=Array.from({length:130},(_,i)=>({rank:i+1,personName:i===0?'Michael Brion':'Example '+i,overtimeHours:i,tieBreakText:''}));
 const api=new Function('state','isRankingPage','isPaired','startCaptureObservation','stopCaptureObservation','renderStatus','waitStable','detectForecastDate','sweepRanking','diagnostics','postRanking','saveJSON','STATE_KEY','VERSION','MIN_COMPLETE_ROWS','COOLDOWN_MS','location','console',code+';return captureRanking')(
 state,()=>true,()=>paired,()=>{},()=>{},()=>{},async()=>stable,()=>({date:dateReads++===0?before:after,confidence:'high'}),async()=>({rows,bottom:true}),
 ()=>({pageStable:stable,noLoadingIndicator:true,dateConfidence:'high',sequential:true,uniqueNames:true,michaelFound:true,scrollSweepComplete:true}),
 async p=>{posts.push(p);return{ranking:{quality:result}}},()=>{},'state','1.1.55',80,12000,{href:'https://example.invalid/Ranking'},{warn:()=>{}});
 return{state,posts,run:()=>api({force:true,expectedDate:expected})};
}
test('ranking queue accepts an exact stable forecast, reports installed version and does not block',async()=>{const h=harness();await h.run();assert.equal(h.posts.length,1);assert.equal(h.posts[0].forecastDate,'2026-12-27');assert.equal(h.posts[0].sourceVersion,'1.1.55');assert.equal(h.posts[0].captureComplete,true);assert.equal(h.state.status,'sent-good')});
test('wrong requested forecast date or changed date cannot POST',async()=>{for(const opt of [{expected:'2026-12-28'},{after:'2026-12-28'}]){const h=harness(opt);const r=await h.run();assert.equal(r.ok,false);assert.equal(h.posts.length,0);assert.equal(h.state.status,'error')}});
test('unstable ranking remains partial even if a server reports good',async()=>{const h=harness({stable:false});await h.run();assert.equal(h.posts[0].captureComplete,false);assert.equal(h.state.status,'sent-partial')});
test('not paired returns visible caller error rather than opening a blocking alert',async()=>{const h=harness({paired:false});const r=await h.run();assert.equal(r.reason,'not-paired');assert.match(r.error,/pairing/i);assert.equal(h.posts.length,0)});
test('ranking scrape excludes hidden nodes, and queued ranking captures check local and server success',()=>{assert.match(source,/filter\(el => rendered\(el\) && el\.id !== UI_ID/);assert.match(source,/captureRanking\(\{force:true,expectedDate:date\}\);if\(r\?\.ranking\?\.quality==='good'&&api\.state\?\.status==='sent-good'\)/);assert.doesNotMatch(code,/\balert\(/)});
