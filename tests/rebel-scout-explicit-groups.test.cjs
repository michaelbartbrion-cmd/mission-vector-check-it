'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../beta/rebel-scout.user.js'),'utf8');
const code=source.slice(source.indexOf('const GROUP_RE='),source.indexOf('function hoursFrom(t)'));
assert.ok(code.includes('function groupFor('));
class MockElement {
 constructor(text='',opts={}){this._text=text;this.heading=!!opts.heading;this.role=opts.role||'';this.label=opts.label||'';this.visible=opts.visible!==false;this.children=[];this.parentElement=null;this.previousElementSibling=null;}
 append(...nodes){for(const n of nodes){n.previousElementSibling=this.children.at(-1)||null;n.parentElement=this;this.children.push(n);}return this;}
 get textContent(){return [this._text,...this.children.map(n=>n.textContent)].filter(Boolean).join(' ');}
 get innerText(){return this.textContent;}
 matches(s){if(s.includes('[role="group"]')&&!s.includes('h1'))return this.role==='group'||this.role==='region';return this.heading;}
 getAttribute(name){return name==='aria-label'?this.label:null;}
 querySelectorAll(){return this.children.flatMap(n=>[...(n.heading?[n]:[]),...n.querySelectorAll()]);}
}
const context={clean:v=>String(v??'').replace(/\s+/g,' ').trim(),ownElement:()=>false,rendered:e=>e.visible,looksLikeScheduleRow:t=>/\b\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\b/.test(t)&&/Salary Step|Additional Time|OT Sign/i.test(t)};
vm.createContext(context);vm.runInContext(code+';this.parse=explicitGroupLabel;this.groupFor=groupFor;',context);
const {parse,groupFor}=context;
const row=()=>new MockElement('Example Person Capt S Salary Step [1010] 07:00 - 07:00 24 hrs');
const head=text=>new MockElement(text,{heading:true});
const div=(...nodes)=>new MockElement().append(...nodes);
test('canonical and compact headings resolve exact explicit labels',()=>{for(const [label,expected] of [['Engine 501','Engine 501'],['Truck504','Truck 504'],['E501','Engine 501'],['T-504','Truck 504'],['M506','Medic 506'],['BC501','Battalion 501'],['SQ501','Squad 501'],['OT Sign-up','Overtime Sign-Up']])assert.equal(parse(label),expected);});
test('a reference inside ordinary text is not a header',()=>{for(const label of ['Moved to Engine 501','Example Captain E501 07:00 - 07:00','B shift','S501','501'])assert.equal(parse(label),'');});
test('flat legacy groups and multiple preceding rows',()=>{const last=row();div(head('Truck 504'),row(),row(),last);assert.equal(groupFor(last),'Truck 504');});
test('nested compact unit header',()=>{const r=row();div(div(head('E501')),div(r));assert.equal(groupFor(r),'Engine 501');});
test('explicitly named visible group',()=>{const r=row();new MockElement('',{role:'group',label:'M504'}).append(r);assert.equal(groupFor(r),'Medic 504');});
test('unknown heading blocks inheritance from the prior apparatus',()=>{const r=row();div(head('Truck 504'),row(),head('Administrative leave'),r);assert.equal(groupFor(r),'');});
test('whole earlier group with rows is a boundary',()=>{const r=row();div(div(head('Truck 504'),row()),div(r));assert.equal(groupFor(r),'');});
test('ambiguous header wrapper remains row-only',()=>{const r=row();div(div(head('Engine 501'),head('Truck 504')),r);assert.equal(groupFor(r),'');});
test('hidden headers are not evidence',()=>{const r=row();div(new MockElement('Truck 504',{heading:true,visible:false}),r);assert.equal(groupFor(r),'');});
test('direct signup collection cannot treat zero group witnesses as complete',()=>{const fn=source.slice(source.indexOf('async function captureSignupNow(options='),source.indexOf('window.MVCI_REBEL_SCOUT_STAFFING',source.indexOf('async function captureSignupNow(options=')));assert.match(fn,/witnessedGroups\.size>=MIN_GROUPS/);assert.match(fn,/emptyStateConfirmed:complete&&signupRows\.length===0/);});