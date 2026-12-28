// Launch test T2 (28 December 2026): the home chart "By priority" counted a patient as Urgent while the list said "Not triaged".
// Cause: the chart was counted from the raw triage queue, the list from the queue plus the arrivals of reception that have no case yet.
// The chart is now counted from the rows of the lists of the page; the service gives a priority only to a signed triage.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {prioritySegments} from "../apps/web/lib/dashboards/triage.mjs";

const labels=[{code:"EMERGENCY",rank:1,en:"Emergency",fr:"Urgence vitale"},{code:"URGENT",rank:2,en:"Urgent",fr:"Urgent"},{code:"ROUTINE",rank:3,en:"Routine",fr:"Courant"}];
const row=(stage,priorityCode)=>({caseId:stage+priorityCode,patientId:"p",stage,arrivedAt:"2026-12-28T08:00:00Z",priorityCode});
const count=(rows)=>Object.fromEntries(prioritySegments(rows,{labels,unrankedLabel:"Not triaged"}).segments.map(g=>[g.label,g.value]));

test("a patient registered at reception, with no signed triage, is counted as Not triaged",()=>{
 assert.deepEqual(count([row("ARRIVED",null),row("CALLED",null),row("ASSESSING",null)]),{Emergency:0,Urgent:0,Routine:0,"Not triaged":3});
});
test("a signed triage is counted under its priority, also once the doctor has the patient",()=>{
 assert.deepEqual(count([row("PRIORITIZED","URGENT"),row("ASSIGNED","ROUTINE"),row("HANDED_OVER","URGENT"),row("ASSESSED",null)]),{Emergency:0,Urgent:2,Routine:1,"Not triaged":1});
});
test("every row is counted once and a code outside the hospital's list keeps its bar",()=>{
 const g=prioritySegments([row("PRIORITIZED","P9"),row("ARRIVED",null)],{labels,lang:"fr",unrankedLabel:"Non trié"});
 assert.deepEqual(g.extra,["P9"]);
 assert.equal(g.segments.reduce((n,x)=>n+x.value,0),2);
 assert.equal(g.segments.at(-1).label,"Non trié");
});
test("the home chart is counted from the patients of the page's own lists",()=>{
 const home=readFileSync(new URL("../apps/web/components/dashboards/triage/emergency/EdScreens.tsx",import.meta.url),"utf8");
 assert.match(home,/const byPriority=ed2\?prioritySegments\(inDept,/);
 assert.match(home,/const inDept=queue\.filter\(/);
 assert.match(home,/<Card title=\{t\.byPriority\} id="em-prio">\s*\{byPriority\?<Bars items=\{byPriority\.map/);
});
