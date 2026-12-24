/** The steps of drawing 18 that depend on what the services already hold: a clinic episode, a wristband, a tray and a machine. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {closingStop,episodeLines,plannedVisits,wristbandPatient,offlineFirst} from "./steps.ts";
import {SPEC_18} from "../../components/support-clinics/spec-18.ts";

const P="3f2b8a1c-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const episode={status:"TREATMENT_FOLLOWUP",assessments:[
 {id:"a",kind_code:"ASSESSMENT",content:'{"text":"Pain on the left"}',recorded_by:"u1",recorded_at:"2026-12-01T08:00:00Z"},
 {id:"t",kind_code:"TREATMENT",content:'{"procedure":"FILLING","tooth":"36"}',recorded_by:"u1",recorded_at:"2026-12-03T08:00:00Z"}],
 followups:[{id:"f1",due_on:"2026-12-20",purpose_code:"HEALING_CHECK",status:"SCHEDULED",resolved_at:null},
  {id:"f0",due_on:"2026-12-10",purpose_code:"FOLLOW_UP",status:"MISSED",resolved_at:"2026-12-11T09:00:00Z"}]};

test("the wristband code gives the patient, with or without its label",()=>{
 assert.equal(wristbandPatient("MEDICURIA:PATIENT:"+P.toUpperCase()),P);
 assert.equal(wristbandPatient(" "+P+" "),P);
 assert.equal(wristbandPatient("PP-000954"),null);
 assert.equal(wristbandPatient(P+" "+P.replace("3f","4f")),null,"two patients are never guessed");
});
test("an episode shows what was written, oldest first",()=>{
 const l=episodeLines(episode,()=>"Dr A");
 assert.deepEqual(l.map(x=>x.at),["2026-12-01T08:00:00Z","2026-12-03T08:00:00Z","2026-12-11T09:00:00Z"]);
 assert.equal(l[0].note,"Pain on the left");assert.equal(l[0].by,"Dr A");
 assert.equal(l[1].note,"Procedure: Filling, Tooth: 36");
 assert.match(l[2].what,/Visit missed\u001fVisite manquée/);
});
test("closing says what must be done first",()=>{
 assert.match(closingStop({...episode,status:"ASSESSED"},"en")!,/treatment/);
 assert.match(closingStop(episode,"en")!,/20\/12\/2026/);
 assert.equal(closingStop({...episode,followups:[episode.followups[1]]},"en"),null);
 assert.deepEqual(plannedVisits(episode).map(v=>v.id),["f1"]);
});
test("a machine in use is taken out of service before its repair starts",()=>{
 assert.equal(offlineFirst("ACTIVE"),true);assert.equal(offlineFirst("SERVICEABLE"),true);
 assert.equal(offlineFirst("MAINTENANCE"),false);assert.equal(offlineFirst("OUT_OF_SERVICE_HOLD"),false);
});
test("the drawn pages carry the missing steps",()=>{
 const s=SPEC_18.screens as Record<string,any>,step=(k:string,id:string)=>s[k].acts.find((a:any)=>a.id===id);
 assert.deepEqual([step("production","a1").to,step("production","a2").from,step("production","a2").to],["READY",["READY"],"DONE"]);
 assert.deepEqual(step("production","a3").from,["NEW","PROGRESS"]);
 assert.equal(s.delivery.create.en,"Load a tray");
 for(const c of ["obg","ped","car","den","der","end","onc","reh"])assert.equal(step(c,"a5").en,"Visit done or missed");
});
