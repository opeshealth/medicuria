// Emergency department board on the triage home: read-only, built only from the facility-queue read (apps/web/lib/dashboards/triage.mjs).
// Priority names come from the hospital's own acuity policy; nothing here invents a colour, target time or clinical category.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as triage from "../apps/web/lib/dashboards/triage.mjs";

const C=n=>{const h=n.toString(16);return `${h.repeat(8)}-${h.repeat(4)}-4${h.repeat(3)}-8${h.repeat(3)}-${h.repeat(12)}`;};
const P="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const now=new Date("2026-12-06T10:00:00Z");
const item=(n,stage,extra={})=>({caseId:C(n),patientId:P,stage,revision:1,station:null,assignee:null,arrivedAt:"2026-12-06T09:00:00Z",paused:false,safetyHold:false,manualEscalation:false,emergency:false,firstLook:null,paymentState:null,paymentCheckedAt:null,...extra});
const read=items=>triage.readPhase(200,{items,truncated:false});
const policy={active:{policyId:C(9),version:1,labels:[
 {code:"P2",rank:2,labelEn:"Very urgent",labelFr:"Très urgent",reassessAfterSeconds:900},
 {code:"P1",rank:1,labelEn:"Immediate",labelFr:"Immédiat"},
]}};

test("queue rows carry the priority code and consultation point the service sent, or null",()=>{
 const rows=triage.parseQueue({items:[item(1,"WAITING",{priorityCode:"P1",consultationPoint:"Room 3"}),item(2,"ARRIVED",{priorityCode:"  ",consultationPoint:42})],truncated:false});
 assert.deepEqual(rows.map(r=>[r.priorityCode,r.consultationPoint]),[["P1","Room 3"],[null,null]]);
});

test("acuity labels are parsed in the policy's rank order; no policy is an empty list; a bad body is null",()=>{
 const l=triage.parseAcuityLabels(policy);
 assert.deepEqual(l.map(x=>[x.code,x.en,x.fr]),[["P1","Immediate","Immédiat"],["P2","Very urgent","Très urgent"]]);
 assert.deepEqual(l.map(x=>x.reassessMinutes),[null,15],"the policy's reassessment time, or none");
 assert.deepEqual(triage.parseAcuityLabels({active:null}),[]);
 for(const bad of [null,"x",{},{active:{labels:"x"}},{active:{labels:[{code:"P1",rank:"1"}]}},{active:{labels:[null]}}])assert.equal(triage.parseAcuityLabels(bad),null,JSON.stringify(bad));
});

test("a read that did not succeed is never drawn as an empty board",()=>{
 for(const r of [undefined,{phase:"loading"},{phase:"unavailable"},{phase:"login"},{phase:"denied"},{phase:"off"}])assert.equal(triage.edBoard(r,{now}),null,String(r?.phase));
 const empty=triage.edBoard(read([]),{now});
 assert.equal(empty.total,0);assert.deepEqual(empty.next,[]);assert.equal(empty.longestWaitMinutes,null);
});

test("counts per priority follow the hospital's policy, include zeros, and keep unranked patients visible",()=>{
 const b=triage.edBoard(read([
  item(1,"WAITING",{priorityCode:"P2"}),item(2,"ASSIGNED",{priorityCode:"P2",consultationPoint:"Room 3"}),
  item(3,"ARRIVED"),item(4,"PRIORITIZED",{priorityCode:"X9"}),
  item(5,"CLOSED",{priorityCode:"P1"}),item(6,"HANDED_OVER",{priorityCode:"P1"}),
 ]),{labels:triage.parseAcuityLabels(policy),lang:"fr",now,unrankedLabel:"Pas encore de priorité"});
 assert.equal(b.total,4,"patients who left triage are not on the board");
 assert.deepEqual(b.segments.map(s=>[s.key,s.label,s.value,s.tone]),[
  ["p:P1","Immédiat",0,"info"],["p:P2","Très urgent",2,"info"],["p:X9","X9",1,"info"],["none","Pas encore de priorité",1,"warning"],
 ]);
 assert.equal(b.unnamed,true,"a code the policy does not list is shown as sent and flagged");
 assert.equal(b.segments.reduce((s,g)=>s+g.value,0),b.total);
 assert.equal(triage.edBoard(read([item(1,"WAITING",{priorityCode:"P1"})]),{labels:null,now}).unnamed,true,"no labels read: codes shown");
 assert.equal(triage.edBoard(read([item(1,"WAITING",{priorityCode:"P1"})]),{labels:triage.parseAcuityLabels(policy),now}).unnamed,false);
});

test("longest wait counts only patients not yet called, and says nothing when nobody is waiting",()=>{
 const b=triage.edBoard(read([
  item(1,"WAITING",{arrivedAt:"2026-12-06T08:30:00Z"}),item(2,"ARRIVED",{arrivedAt:"2026-12-06T09:45:00Z"}),item(3,"ASSESSING",{arrivedAt:"2026-12-06T06:00:00Z"}),
 ]),{now});
 assert.equal(b.longestWaitMinutes,90);
 assert.equal(triage.edBoard(read([item(3,"ASSESSING")]),{now}).longestWaitMinutes,null);
 assert.equal(triage.durationText(b.longestWaitMinutes,"en"),"1 h 30 min");
});

test("next patients keep the server's order, are capped, and show priority name and consultation point",()=>{
 const items=Array.from({length:12},(_,i)=>item(i+1,"WAITING",i===0?{priorityCode:"P2",consultationPoint:"Room 3"}:{}));
 items.splice(1,0,item(9,"CLOSED"));
 const b=triage.edBoard(read(items),{labels:triage.parseAcuityLabels(policy),lang:"en",now});
 assert.equal(b.next.length,triage.ED_ROWS);
 assert.deepEqual(b.next.map(r=>r.caseId),items.filter(r=>r.stage!=="CLOSED").slice(0,triage.ED_ROWS).map(r=>r.caseId));
 assert.equal(b.next[0].priorityName,"Very urgent");assert.equal(b.next[0].consultationPoint,"Room 3");
 assert.equal(b.next[1].priorityName,null);assert.equal(b.next[1].consultationPoint,null);
});

test("a truncated queue makes the counts lower bounds",()=>{
 const r=triage.readPhase(200,{items:[item(1,"WAITING")],truncated:true});
 assert.equal(triage.edBoard(r,{now}).more,true);
 assert.equal(triage.edBoard(read([item(1,"WAITING")]),{now}).more,false);
});

test("row colour is the queue's existing rule",()=>{
 assert.equal(triage.queueRowTone({emergency:true,stage:"WAITING"}),"urgent");
 assert.equal(triage.queueRowTone({emergency:true,stage:"CALLED"}),undefined);
 assert.equal(triage.queueRowTone({emergency:false,stage:"WAITING",safetyHold:true}),"warning");
});

test("EN and FR text exist for every board key",()=>{
 const keys=Object.keys(triage.TRIAGE_TEXT.en).filter(k=>/^ed[A-Z]?/.test(k)&&(k==="ed"||k.startsWith("ed")));
 assert.ok(keys.length>=10);
 for(const k of keys)assert.ok(triage.TRIAGE_TEXT.fr[k],k);
});

test("the panel is read only, built with the kit, uses no beds read and no colour of its own",()=>{
 const tsx=readFileSync(new URL("../apps/web/components/dashboards/triage/TriageDashboard.tsx",import.meta.url),"utf8");
 assert.match(tsx,/data-triage-edboard/);assert.match(tsx,/<DistributionBar /);assert.doesNotMatch(tsx,/WorklistTable<EdRow>/,"the board summarises; patients are listed once, in the triage queue below (owner, 10 December 2026)");
 assert.match(tsx,/loaded\.queue\?\.phase!=="denied"&&<Panel id="triage-ed-board"/,"hidden for a role that cannot read the queue");
 assert.doesNotMatch(tsx+readFileSync(new URL("../apps/web/lib/dashboards/triage.mjs",import.meta.url),"utf8"),/\/api\/beds|census/,"no bed read: the census does not identify an emergency ward");
 const css=readFileSync(new URL("../apps/web/components/dashboards/triage/triage.module.css",import.meta.url),"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
 const ed=css.split("\n").filter(l=>/\.ed(Summary|Fact|Next)?[\s{>,.]/.test(l)).join("\n");
 assert.ok(ed.length>0);
 for(const bad of ["box-shadow","gradient","animation","transition","backdrop-filter","#","rgb"])assert.ok(!ed.includes(bad),"found "+bad);
});
