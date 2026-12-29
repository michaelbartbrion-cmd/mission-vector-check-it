'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const s=fs.readFileSync(path.join(__dirname,'../beta/rebel-scout.user.js'),'utf8');
const logic=s.slice(s.indexOf('function regularCensusRows'),s.indexOf('async function reportGroupEvidence'));
const unresolved=new Function('clean','expectedRegularHours','explicitGroupLabel',logic+'\nreturn censusUnresolvedRegularRows;')(v=>String(v||'').trim().replace(/\s+/g,' '),()=>24,v=>v||'');
const salary=(prefix='Alpha One Beta Two',extra={})=>({rawText:prefix+' - S Salary Step [1010] 07:00 - 07:00 24 hrs',scheduleType:'Salary Step [1010]',lengthHours:24,assignmentGroup:'',captureQuality:'row-only',dutyCode:'',...extra});
const sub=(prefix='Beta Two Alpha One',extra={})=>({rawText:prefix+' FFB S Sub [1010] 07:00 - 07:00 24 hrs',scheduleType:'Sub [1010]',lengthHours:24,assignmentGroup:'Truck 504',captureQuality:'row+group',dutyCode:'FFB',...extra});
const day='2027-01-01';
test('exact reciprocal full-tour trade is not an unexplained salary row, and evidence is not mutated',()=>{const r=[salary(),sub()];const before=JSON.stringify(r);assert.equal(unresolved(r,day).length,0);assert.equal(JSON.stringify(r),before)});
test('ordinary salary, wrong name, wrong time, and unassigned sub remain unresolved',()=>{
 for(const r of [[salary('Alpha One'),sub()],[salary(),sub('Other Name Alpha One')],[salary(),sub(undefined,{rawText:'Beta Two Alpha One FFB S Sub [1010] 08:00 - 08:00 24 hrs'})],[salary(),sub(undefined,{assignmentGroup:'',captureQuality:'row-only'})],[salary(),sub(undefined,{assignmentGroup:'Overtime Sign-Up'})]])assert.equal(unresolved(r,day).length,1);
});
test('ambiguous grouped witnesses or duplicate salary counterparts fail closed',()=>{assert.equal(unresolved([salary(),sub(),sub(undefined,{assignmentGroup:'Engine 501'})],day).length,1);assert.equal(unresolved([salary(),salary(),sub()],day).length,2)});
test('actual pending reciprocal pair with dash and no duty is covered',()=>{assert.equal(unresolved([salary('Alpha One Beta Two pending'),sub('Beta Two Alpha One pending',{rawText:'Beta Two Alpha One pending - S Sub [1010] 07:00 - 07:00 24 hrs',dutyCode:''})],day).length,0)});
test('mixed census preserves the unresolved row and recognizes exact non-pending pair',()=>{const r=[salary(),sub(),salary('Gamma Three')];assert.deepEqual(unresolved(r,day),[r[2]])});
test('trade reconciliation does not bypass normal full census verification gates',()=>{const f=s.slice(s.indexOf('async function performScrape'),s.indexOf('function scrapeNow'));assert.match(f,/regularWithoutGroup=censusUnresolvedRegularRows\(rows,before\)\.length/);assert.match(f,/result\.scrollSweepComplete&&rows\.length>=MIN_ROWS&&regular>=MIN_REGULAR&&groups>=MIN_GROUPS,full=stableSweep&&regularWithoutGroup===0/);assert.match(f,/reciprocalTradeRows:rawRegularWithoutGroup-regularWithoutGroup/);});
