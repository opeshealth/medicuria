// Emergencies reach people, and patients who are gone leave the lists (audit of 26 December 2026, emergency and triage).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {TRIAGE_ACTIONS} from "../apps/web/lib/triage-connected.mjs";
import {nextToAttend,ticketOfEarlierDay} from "../apps/web/lib/dashboards/doctor.mjs";
import {criticalWatch} from "../apps/web/lib/app-shell/new-critical.mjs";
import {speak} from "../apps/web/lib/audit/activity-words.ts";
// A Windows working copy may hold CRLF: the rules below are about the text, not the line endings.
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const T="services/clinical-core/src/main/java/org/medicuria/triage/",O="services/operations-core/src/main/java/org/medicuria/operations/";

test("an emergency saved at reception tells the doctor, once for one coming",()=>{
 const arrivals=read(T+"ConsultationArrivals.java"),intake=read(T+"EmergencyIntakeService.java");
 assert.match(arrivals,/if\("EMERGENCY"\.equals\(visitType\)&&!emergencyDeskHas\(c,patient,now\)\)TriageEscalationRelay\.raiseArrival\(c,a,arrivalId,patient/);
 assert.match(intake,/if\(!ConsultationArrivals\.emergencyAtReception\(c,patientId,now\)\)TriageEscalationRelay\.raiseArrival/);
 // An earlier coming that is over never silences a new one.
 assert.match(arrivals,/emergencyDeskHas[\s\S]{0,700}e\.kind='OUTCOME'/);
 assert.match(arrivals,/emergencyAtReception[\s\S]{0,600}AND NOT \("\+ENDED\+"\)/);
});
test("an emergency ambulance request tells the transport officer and the crew, or management",()=>{
 const register=read(O+"TransportRegisterService.java"),m37=read(O+"NotificationDeliveryService.java");
 assert.match(register,/if\("trequest"\.equals\(sc\)&&!PLANNED\.equals\(f\.get\(EMERGENCY\)\)&&messages!=null\)\s*messages\.alertRole\(a,derived\(r\.commandId\(\),"emergency-alert"\),"TRANSPORT_TEAM"/);
 // A repeated request is answered before the alert is written.
 assert.ok(register.indexOf("if(!prior.isEmpty())return one(")<register.indexOf("messages.alertRole("));
 assert.match(m37,/out\.put\("TRANSPORT_TEAM",List\.of\("JOB_TRANSPORT_OFFICER","JOB_DRIVER"\)\)/);
 assert.match(m37,/void alertRole\([\s\S]{0,900}\.isEmpty\(\)\)\s*message\([^;]*"role:"\+MANAGEMENT/);
 // The page names the team from the one list of role names, in English and French.
 assert.match(read("apps/web/components/notifications/AlertCover.tsx"),/import \{roleName as nameOfRole\} from "\.\.\/\.\.\/lib\/notifications\/role-names"/);
 assert.match(read("apps/web/lib/notifications/role-names.ts"),/TRANSPORT_TEAM:\["[^"]+","[^"]+"\]/);
});
test("the nurse closes a visit with \"Patient left\" and a reason; an emergency needs an outcome",()=>{
 assert.deepEqual(TRIAGE_ACTIONS.PATIENT_LEFT,{cap:"triage:queue",screens:["M03-S01"],shape:"none",rationale:true});
 assert.match(read("contracts/openapi/medicuria-m03-triage-restricted-v1.yaml"),/- PATIENT_LEFT\n/);
 assert.match(read(T+"TriageQueueService.java"),/TriageCaseEnd\.LEFT,d->\{d\.requireOpen\(\);if\(emergency\(c\)\)throw[^}]*requireRationale\(q\);TriageCaseEnd\.close/);
 const end=read(T+"TriageCaseEnd.java"),gateway=read(T+"TriageAuthenticatedCommandGateway.java");
 assert.match(gateway,/"PATIENT_LEFT","PAYMENT_CHECK" -> "triage:queue"/);
 assert.match(end,/if\(withDoctor\(c,after\.patient\(\),after\.id\(\)\)\)throw new TriageCommandConflict\(false\)/);
 const page=read("apps/web/components/nursing/NurseTriage.tsx");
 assert.match(page,/mayLeave=\(r:Row\)=>!r\.arrival&&!showsEmergency\(r\)&&!r\.manualEscalation/);
 assert.match(page,/action:"PATIENT_LEFT",extra:\{rationale:reason\}/);
 for(const words of ["left:\"Patient left\"","left:\"Patient parti\""])assert.ok(page.includes(words),words);
 assert.equal(speak("PATIENT_LEFT","en").text,"Patient: left");
});
test("the case closes with a cancelled arrival and with the finished consultation",()=>{
 const end=read(T+"TriageCaseEnd.java"),queue=read(T+"ConsultationHttpHandler.java"),desk=read(T+"ConsultationArrivalHttpHandler.java");
 assert.match(desk,/TriageCaseEnd\.cancelArrival\(cases,a,arrival,expected,reason,now\)/);
 assert.match(queue,/action\.equals\("COMPLETE"\)&&!done\.replay\(\)&&triage!=null\)TriageCaseEnd\.afterFinish/);
 for(const root of ["production/ProductionCompositionRoot","testdeployment/SyntheticTestCompositionRoot"])
  assert.match(read("services/clinical-core/src/main/java/org/medicuria/"+root+".java"),/\.closingTriage\(triagePort\)/,root);
 // An emergency, and a patient who still waits for another doctor, stay in the list.
 const ended=end.slice(end.indexOf("static boolean consultationEnded"),end.indexOf("static void afterFinish"));
 assert.match(ended,/TriageQueueService\.emergency\(open\)\)return false/);assert.match(ended,/'WAITING','CALLED','IN_CONSULTATION'/);assert.match(ended,/released_at IS NULL/);
 // The case is locked before the tickets, everywhere.
 assert.ok(ended.indexOf("loadLocked")<ended.indexOf("lockPatient"));
});
const at=(day,hour)=>Date.parse(day+"T"+hour+":00Z"),dayOf=v=>new Date(typeof v==="number"?v:Date.parse(v)).toISOString().slice(0,10);
const ticket=(id,queued,more={})=>({entryId:id,state:"WAITING",emergency:false,queuedAt:queued,...more});
test("a ticket of an earlier day is passed over; the evening's patient, the called one and an emergency are not",()=>{
 const now=at("2026-12-26","08:00"),old=r=>ticketOfEarlierDay(r,now,dayOf);
 const yesterday=ticket("a","2026-12-25T10:00:00Z"),today=ticket("b","2026-12-26T07:30:00Z");
 assert.equal(old(yesterday),true);assert.equal(old(today),false);
 assert.equal(nextToAttend([yesterday,today],old).entryId,"b");assert.equal(nextToAttend([yesterday],old),null);
 assert.equal(nextToAttend([{...yesterday,emergency:true},today],old).entryId,"a","an emergency is never passed over");
 assert.equal(ticketOfEarlierDay(ticket("c","2026-12-25T23:50:00Z"),at("2026-12-26","00:10"),dayOf),false,"midnight alone makes nobody old");
 assert.equal(old({...yesterday,state:"CALLED",calledAt:"2026-12-26T07:50:00Z"}),false,"called today: the patient is here");
 assert.equal(ticketOfEarlierDay(yesterday,now,()=>null),false,"no time zone, nothing judged");
 const page=read("apps/web/components/triage/ConsultationQueue.tsx");
 assert.match(page,/data-queue-earlier-day/);assert.match(page,/earlierDay:"From an earlier day"/);assert.match(page,/earlierDay:"D’un jour précédent"/);
});
test("an unanswered critical alert comes back until it is acknowledged",()=>{
 const kept=new Map(),store={getItem:k=>kept.get(k)??null,setItem:(k,v)=>kept.set(k,v)},w=criticalWatch("one",store);
 const row={id:"x",severity:"CRITICAL",acked:false,read:false};
 assert.deepEqual(w.take([]),[]);assert.deepEqual(w.take([row]),["x"]);assert.deepEqual(w.take([row]),[]);
 const again={...row,read:true,calledAt:"2026-12-26T08:10:00Z"};
 assert.deepEqual(w.take([again]),["x"],"called again, also when it was read");assert.deepEqual(w.take([again]),[]);
 assert.deepEqual(w.take([{...again,calledAt:"2026-12-26T08:20:00Z"}]),["x"]);
 assert.deepEqual(w.take([{...again,calledAt:"2026-12-26T08:30:00Z",acked:true}]),[]);
 const m37=read(O+"NotificationDeliveryService.java"),sql=read("services/operations-core/db/migration/V1645__m37_unanswered_critical_alert_is_repeated.sql");
 assert.match(m37,/repeatUnanswered\(a,second,max\);/);assert.match(m37,/"M37_CALLED_AGAIN"/);assert.match(m37,/n\.last_called_at,/);
 assert.match(sql,/critical_repeat_minutes integer NOT NULL DEFAULT 10 CHECK\(critical_repeat_minutes BETWEEN 5 AND 60\)/);
 assert.match(sql,/m37_sweep_scopes/);
 const setting=JSON.parse(read("registers/facility-settings.d/m37-roles.json")).find(s=>s.key==="m37.criticalRepeatMinutes");
 assert.equal(setting.default,10);assert.ok(setting.readApi.endsWith("/settings/critical-repeat"));
 assert.match(read("apps/web/components/app-shell/NotificationBell.tsx"),/!i\.acked && \(!i\.read \|\| !!i\.calledAt\)/);
});
test("the urgent alerts of triage name their case and open it, without the patient",()=>{
 const relay=read(T+"TriageEscalationRelay.java"),rule=read(O+"domain/OperationWorkflow.java").match(/STAFF_PAGE=Pattern\.compile\("((?:[^"\\]|\\.)*)"\)/)[1];
 const accepted=new RegExp("^(?:"+rule.replace(/\\\\/g,"\\")+")$"),id="0a1b2c3d-1111-4222-8333-444455556666";
 for(const page of ["/workforce/triage/triage-queue","/workforce/triage/triage-reassessment"]){assert.ok(relay.includes('"'+page+'"'));assert.match(page+"?case="+id,accepted);}
 const urgent=relay.slice(relay.indexOf("Map<String,Object> urgent("),relay.indexOf("static Map<String,Object> message("));
 assert.match(urgent,/"link",page\+"\?case="\+caseId/);assert.doesNotMatch(urgent,/patient/i);
 assert.match(relay,/message\(e\.eventId\(\),e\.eventType\(\),e\.aggregateId\(\)\)/);
 // The page chooses the named case by itself.
 assert.match(read("apps/web/components/shared-pickers/pickers.tsx"),/searchParams|URLSearchParams\(fullAddress\(\)\.search\)\.get\("case"\)/);
});
