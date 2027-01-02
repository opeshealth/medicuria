// Launch test of 28 December 2026: a nurse's warning to the doctor said "Sent" and never arrived. "Sent" is now said only once the message is in
// somebody's inbox; until then the nurse is told to call, and whom. Synthetic answers only; never clinical acceptance.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {alertsReached} from "../apps/web/lib/nursing/alert-reached.mjs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const row=(alertId,x={})=>({alertId,escalatedAt:"2026-12-28T08:00:00Z",handoff:"PENDING",resolved:false,...x});
const answers=(...list)=>{let n=0;const f=async()=>list[Math.min(n++,list.length-1)];f.asked=()=>n;return f;};

test("an alert that the notification service only took is never reported as arrived",async()=>{
 const ask=answers([row("a")]);
 assert.equal((await alertsReached(["a"],ask,[0,0,0])).outcome,"kept");assert.equal(ask.asked(),4,"asked at once and after every wait");
});
test("it is reported as arrived as soon as every alert is in an inbox",async()=>{
 const ask=answers([row("a"),row("b",{handoff:"ACCEPTED"})],[row("a",{handoff:"ACCEPTED"}),row("b",{handoff:"ACCEPTED"})]);
 const r=await alertsReached(["a","b"],ask,[0,0,0]);assert.equal(r.outcome,"reached");assert.equal(ask.asked(),2);assert.equal(r.alert.alertId,"a");
});
test("a list that cannot be read, or that does not show the sending, is unsure and never arrived",async()=>{
 assert.equal((await alertsReached(["a"],answers(null),[0])).outcome,"unread");
 assert.equal((await alertsReached(["a"],answers([row("a",{escalatedAt:null})]),[0])).outcome,"unread");
 assert.equal((await alertsReached(["a"],answers([]),[0])).outcome,"unread");
 assert.equal((await alertsReached(["a"],answers(null,[row("a",{handoff:"ACCEPTED"})]),[0,0])).outcome,"reached","one lost read is asked again");
});
test("every nurse screen that calls the doctor asks whether the message arrived, in both languages",()=>{
 const round=read("apps/web/components/nursing/WardRound.tsx"),tell=read("apps/web/components/nursing/NurseTellDoctor.tsx"),stay=read("apps/web/components/wards-maternity/InpatientRecord.tsx");
 for(const s of [round,tell,stay])assert.match(s,/await alertsReached\(/);
 assert.doesNotMatch(round,/critical\.length\)\{setTold\("done"\)/,"an alert escalated earlier is asked about too");
 assert.match(stay,/connectors\/M37\/reached\//);
 const words=read("apps/web/components/nursing/nurse-doctor-report.ts");
 assert.match(words,/has not reached the doctor yet. Call the doctor directly/);assert.match(words,/n’est pas encore parvenu au médecin. Appelez directement le médecin/);
 assert.match(words,/If it is urgent, call the doctor now/);assert.match(words,/En cas d’urgence, appelez le médecin maintenant/);
});
test("the doctor's home shows the urgent messages of the inbox and reads them again by itself",()=>{
 assert.match(read("apps/web/components/dashboards/doctor/DoctorDashboard.tsx"),/<HomeUrgentAlerts /);
 assert.match(read("apps/web/components/notifications/HomeUrgentAlerts.tsx"),/useAutoRefresh\(inbox\.reload,inbox\.phase!=="denied"\)/);
});
test("a nurse's worry about a patient is as urgent as the alerts the home shows",()=>{
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/nursing/NurseDoctorReportRelay.java"),/case "DEATH",[^\n]*"WARD_CONCERN","VITAL_SIGN"->"CRITICAL"/);
});
