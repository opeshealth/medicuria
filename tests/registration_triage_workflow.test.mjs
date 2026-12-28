/** Repairs of the registration and triage reviews (22 December 2026): ages, NEWS2, critical limits, glucose units, arrivals and settings. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ageInMonths,glucoseToMmol,judgeVitals,usualRange} from "../apps/web/lib/triage/vital-range.mjs";
import {newsApplies,noteWithPregnancy,pregnancyAsked,pregnancyInNote,triageNews} from "../apps/web/lib/triage-news.mjs";
import {limitsForAge,outsideLimits} from "../apps/web/lib/triage/limit-reminder.mjs";
import {sameComing,withoutQueued} from "../apps/web/lib/triage/waiting-arrivals.mjs";
import {parsePolicyProposal} from "../apps/web/lib/observation-governance.mjs";
import {buildObservations,canConfirm,impossible} from "../apps/web/lib/triage-vitals.mjs";
import {allergyNote,saveTriageAllergy,triageAllergyStep} from "../apps/web/lib/triage/allergy-answer.mjs";
import {parseBody} from "../apps/web/lib/allergies/allergy-bff.mjs";
import {ARRIVAL_MODES} from "../apps/web/lib/triage-emergency-intake.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const J="services/clinical-core/src/main/java/org/medicuria/";

test("the age in months comes from the birth date, else from the years",()=>{
 const now=new Date("2026-12-23T10:00:00Z");
 assert.equal(ageInMonths({dob:"2026-12-01"},now),0);assert.equal(ageInMonths({dob:"2026-10-24"},now),1);assert.equal(ageInMonths({dob:"2024-12-23"},now),24);
 assert.equal(ageInMonths({age:3},now),36);assert.equal(ageInMonths({},now),null);assert.equal(ageInMonths({dob:"2027-01-01"},now),null);
});
test("a newborn's pulse and pressure are not judged by a child's range, and fast breathing follows the age",()=>{
 assert.deepEqual(judgeVitals({hr:"140",rr:"45",sys:"70"},0),{outside:[],unset:["sys","hr"]});
 assert.deepEqual(judgeVitals({rr:"60"},1).outside,["rr"]);assert.deepEqual(judgeVitals({rr:"50"},6).outside,["rr"]);assert.deepEqual(judgeVitals({rr:"49"},6).outside,[]);
 assert.deepEqual(judgeVitals({rr:"40"},30).outside,["rr"]);
 assert.deepEqual(usualRange("hr",60),[70,120]);assert.deepEqual(usualRange("hr",null),[60,100],"as drawn when the age is not recorded");
 assert.deepEqual(judgeVitals({hr:"140"},0,["HR:0:3:100:130"]),{outside:["hr"],unset:[]},"the hospital's own range comes first");
});
test("in pregnancy no range is invented: the adult range only warns, and the hospital's own line decides",()=>{
 assert.deepEqual(judgeVitals({hr:"105"},360,[],true),{outside:["hr"],unset:[],notMade:["hr"]});
 assert.deepEqual(judgeVitals({hr:"105"},360,["HR:PREGNANT:60:110"],true),{outside:[],unset:[],notMade:[]});
 assert.deepEqual(judgeVitals({hr:"115"},360,["HR:PREGNANT:60:110"],true),{outside:["hr"],unset:[],notMade:[]});
 assert.deepEqual(judgeVitals({hr:"105"},360,["HR:PREGNANT:60:110"]),{outside:["hr"],unset:[]},"the line is only for pregnancy");
});
test("the pregnancy answer is asked, kept in the triage note, and read back by both nurse screens",()=>{
 assert.equal(pregnancyAsked({sex:"FEMALE",age:30}),true);assert.equal(pregnancyAsked({sex:"MALE",age:30}),false);assert.equal(pregnancyAsked({sex:"FEMALE",age:60}),false);
 assert.equal(pregnancyInNote("Toux\nEnceinte : Oui"),"yes");assert.equal(pregnancyInNote("Pregnant: Not known"),"unknown");assert.equal(pregnancyInNote("Cough"),"");
 assert.equal(noteWithPregnancy("Cough\nPregnant: No\nNotes: x","yes","en"),"Cough\nPregnant: Yes\nNotes: x");assert.equal(noteWithPregnancy("Toux","yes","fr"),"Toux\nEnceinte : Oui");assert.equal(noteWithPregnancy("Cough","","en"),"Cough");
 assert.match(read("apps/web/components/nursing/NurseVitalsRecord.tsx"),/pregnant:asked&&pg==="yes"/);
 assert.match(read("apps/web/components/triage/TriageAssessmentWorkspace.tsx"),/newsApplies\(\{age,pregnant\}\)/);
});
test("the ward screen stores mmol/L from the meter's own unit, and gives no NEWS2 total in pregnancy",()=>{
 const w=read("apps/web/components/observations/ObservationCapture.tsx");
 assert.match(w,/glucoseToMmol\(vitals\.glucose,glucoseUnit\),"BLOOD_GLUCOSE"/);assert.match(w,/unit:typedUnit==="MMOL_L"\?unit\.trim\(\):"mmol\/L"/);
 assert.equal(glucoseToMmol("1.1","G_L"),"6.11");
 assert.match(w,/vitals\.scale==="NEWS2"&&!newsCounts\?"—"/);
});
test("NEWS2 gives no score under 16 or in pregnancy",()=>{
 const rows=[{code:"RESPIRATORY_RATE",value:"30"}];
 assert.equal(triageNews(rows,{age:3}),null);assert.equal(triageNews(rows,{age:30,pregnant:true}),null);assert.equal(newsApplies({age:null}),true);
 assert.equal(triageNews(rows,{age:16}).response,"urgent");
});
test("a critical limit entered for an age counts for that age only",()=>{
 const limits=[{code:"HEART_RATE",unit:"/min",lower:"1",upper:"2"},{code:"HEART_RATE",unit:"/min",lower:"3",upper:"9",ageFromMonths:0,ageToMonths:12}];
 assert.equal(limitsForAge(limits,3)[0].upper,"9");assert.equal(limitsForAge(limits,40)[0].upper,"2");assert.equal(limitsForAge(limits,null)[0].upper,"2");
 assert.equal(limitsForAge([limits[1]],40).length,0);assert.equal(limitsForAge([limits[1]],null).length,1,"unknown age: looked at, not missed");
 assert.equal(outsideLimits([{code:"SPO2",unit:"%",lower:"90",upper:null}],[{code:"SPO2_ON_OXYGEN",unit:"%",value:"80"}]).length,1);
 const p={commandId:"3f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",kind:"CRITICAL",code:"X",unit:"u",sourceRef:"Local guideline",lower:"1"};
 assert.ok(parsePolicyProposal({...p,ageFromMonths:0,ageToMonths:12}));
 for(const bad of [{ageFromMonths:0},{ageFromMonths:12,ageToMonths:12},{kind:"PLAUSIBILITY",ageFromMonths:0,ageToMonths:12}])assert.equal(parsePolicyProposal({...p,...bad}),null);
});
test("glucose is stored in mmol/L whatever the meter shows",()=>{
 assert.equal(glucoseToMmol("1","G_L"),"5.55");assert.equal(glucoseToMmol("100","MG_DL"),"5.55");assert.equal(glucoseToMmol("0,9","G_L"),"5");assert.equal(glucoseToMmol("5.5","MMOL_L"),"5.5");assert.equal(glucoseToMmol("","G_L"),"");
});
test("a case left open from an earlier visit is not taken for today's",()=>{
 const w={caseId:"a",patientId:"p",arrivedAt:"2026-12-23T08:00:00Z"};
 assert.equal(sameComing({caseId:"b",arrivedAt:"2026-12-20T08:00:00Z"},w),false);
 assert.equal(sameComing({caseId:"b",arrivedAt:"2026-12-23T07:50:00Z"},w),true,"an emergency is taken in first and registered after");
 assert.equal(sameComing({caseId:"a",arrivedAt:"2026-12-01T08:00:00Z"},w),true);
 assert.equal(withoutQueued([w],[{patientId:"p",caseId:"b",arrivedAt:"2026-12-20T08:00:00Z"}]).length,1);
});
test("the arrival modes are the same on the screen, in the web service and in the clinical service",()=>{
 const java=read(J+"triage/TriageIntakeService.java").match(/ARRIVAL_CHANNELS=Set\.of\(([^)]*)\)/)[1].match(/[A-Z_]+/g);
 assert.deepEqual([...java].sort(),[...ARRIVAL_MODES].sort());assert.ok(java.includes("POLICE"));
});
test("every added setting is registered with the name and the default of the service",()=>{
 const java=read(J+"triage/ArrivalOption.java"),list=JSON.parse(read("registers/facility-settings.d/registration-triage-workflow.json"));
 assert.equal(list.length,8);
 for(const s of list)assert.ok(java.includes(s.web.write.fixed.setting+'("'+s.web.valuePath+'"'),s.key);
});
test("the relay knows each message it is given, and the database lets the service write them",()=>{
 const relay=read(J+"triage/TriageEscalationRelay.java"),grants=read("services/clinical-core/db/runtime-authority/R1237__m01_m03_registration_and_triage_repairs_runtime_scope.sql");
 for(const type of ["triage.critical.signed","triage.emergency.arrived"]){assert.ok(relay.includes('"'+type+'"'));assert.ok(grants.includes("'"+type+"'"));}
});
test("a value no living person can have is never confirmed; an unusual one still is",()=>{
 for(const [k,v] of [["temperature","55"],["temperature","45,1"],["spo2","150"],["spo2","101"]]){assert.ok(impossible(k,v),k+" "+v);assert.equal(canConfirm(k,v),false,k+" "+v);
  assert.equal(buildObservations({[k]:v,oxygen:"ROOM_AIR"},new Date("2026-12-28T09:00:00Z"),()=>"x",null,{confirmed:[k]}).errors[k],"range",k+" "+v);}
 for(const [k,v] of [["temperature","28"],["spo2","40"],["heartRate","0"]]){assert.equal(impossible(k,v),false);assert.equal(canConfirm(k,v),true,k+" "+v);}
 for(const [k,v] of [["temperature","45"],["spo2","100"],["temperature",""]])assert.equal(impossible(k,v),false,k+" "+v);
 const java=read(J+"observation/api/PossibleValues.java");assert.match(java,/BigDecimal\.valueOf\(45\),WHOLE=BigDecimal\.valueOf\(100\)/,"the service refuses the same values");
 assert.match(read(J+"observation/ObservationAdmissionGuard.java"),/PossibleValues\.impossible\(code,unit,value\)\)return Decision\.reject\("IMPOSSIBLE_VALUE"\)/);
});
test("the allergy note follows the nurse's answer, and an allergy found in the lists goes to the record with its code",()=>{
 const id="11111111-1111-4111-8111-111111111111",never={status:"unknown",why:"not-assessed"},latex={system:"urn:medicuria:allergy-substances",code:"LATEX",display:"Latex",text:""},words={system:"",code:"",display:"",text:"Groundnuts"};
 assert.deepEqual(allergyNote(never,""),{has:"",none:false,gap:true});assert.deepEqual(allergyNote(never,"none"),{has:"",none:true,gap:false});
 assert.deepEqual(allergyNote(never,"penicillin","Penicillin"),{has:"Penicillin",none:false,gap:false});assert.equal(allergyNote(never,"other","").gap,true,"no name yet");
 assert.equal(allergyNote({status:"unknown",why:"unread"},"none").gap,true,"a record that could not be read stays said");
 assert.deepEqual(allergyNote({status:"present",summary:"Latex"},"none"),{has:"Latex",none:false,gap:false},"the record is never hidden by an answer");
 assert.equal(allergyNote({status:"present",summary:"Latex"},"penicillin","Penicillin").has,"Latex, Penicillin");
 for(const [other,substance] of [[latex,{system:latex.system,code:"LATEX",display:"Latex"}],[words,{text:"Groundnuts"}]]){
  const step=triageAllergyStep("other",{status:"unknown"},id,false,other);assert.equal(step.verb,"record");assert.deepEqual(step.body.substance,substance);assert.ok(parseBody(step.verb,step.body),"the web service accepts it");}
 assert.equal(triageAllergyStep("other",{status:"present",summary:"Latex (!)"},id,false,latex),"nothing");
 for(const f of ["NurseTriage","NurseTriageAgain"]){const s=read("apps/web/components/nursing/"+f+".tsx");assert.match(s,/<AllergyNote record=\{allergy\} answer=\{form\.al\}/,f);assert.match(s,/form\.al==="other"\?<OtherAllergy/,f);assert.match(s,/child,other,call:allergyCall/,f);}
});
test("the allergy answer of a triage card reaches the allergy record and never replaces what is there",async()=>{
 const id="11111111-1111-4111-8111-111111111111";
 assert.deepEqual(triageAllergyStep("none",{status:"unknown"},id),{verb:"assess",body:{commandId:id,kind:"NO_KNOWN_ALLERGIES",sourceType:"PATIENT"}});
 assert.equal(triageAllergyStep("none",{status:"present",summary:"Latex"},id),"nothing");
 assert.equal(triageAllergyStep("none",{status:"none"},id),"nothing");
 assert.equal(triageAllergyStep("penicillin",{status:"present",summary:"Pénicilline"},id),"nothing");
 const step=triageAllergyStep("penicillin",{status:"present",summary:"Latex"},id,true);
 assert.equal(step.verb,"record");assert.equal(step.body.sourceType,"CAREGIVER");
 for(const s of [step,triageAllergyStep("none",undefined,id)])assert.ok(parseBody(s.verb,s.body),"the web service accepts it");
 assert.equal(triageAllergyStep("other",{status:"unknown"},id),"todo");
 const save=call=>saveTriageAllergy({patientId:id,answer:"none",known:null,commandId:id,call});
 assert.equal(await save(async()=>({ok:true})),"saved");
 assert.equal(await save(async()=>({ok:false})),"todo");
 assert.equal(await save(async()=>{throw new Error("lost");}),"todo");
});
test("a due reassessment is booked for its time, told to the triage nurses, and never counts as a late hand-off",()=>{
 const relay=read(J+"triage/TriageEscalationRelay.java"),grant=read("services/clinical-core/db/runtime-authority/R1310__m03_reassessment_reminder_runtime_scope.sql"),status=read(J+"events/HandoffStatus.java");
 for(const word of ["triage_reassessment","triage.reassessment.due"]){assert.ok(relay.includes('"'+word+'"'));assert.ok(grant.includes("'"+word+"'"));}
 assert.ok(status.includes('"triage_reassessment"')&&status.includes("'triage_reassessment'"));
 for(const root of ["production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java"])assert.ok(read(J+root).includes(".remindingReassessment("),root);
});
test("brought in dead is the same outcome everywhere",()=>{
 for(const f of [J+"triage/EmergencyCaseEvents.java",J+"triage/TriageOutcomeClosure.java","services/clinical-core/db/migration/V1237__m01_m03_registration_and_triage_repairs.sql","apps/web/components/dashboards/triage/emergency/ed-events.ts","apps/web/components/dashboards/triage/emergency/ed-forms.ts","contracts/openapi/medicuria-m03-emergency-case-events-v1.yaml"])assert.ok(read(f).includes("DEAD_ON_ARRIVAL"),f);
});

test("a triage or note copied from a paper sheet carries the sheet number and the real time",async()=>{
 const {paperLine,paperProblem,withPaperLine}=await import("../apps/web/lib/clinical/paper-sheet.ts");
 assert.equal(paperProblem("","2026-12-23T14:05","2026-12-23T15:00"),"sheet");assert.equal(paperProblem("PAPTRI-1","","2026-12-23T15:00"),"time");
 assert.equal(paperProblem("PAPTRI-1","2026-12-23T16:05","2026-12-23T15:00"),"future");assert.equal(paperProblem("PAPTRI-1","2026-12-23T14:05","2026-12-23T15:00"),null);
 const line=paperLine(" PAPTRI-1 ","2026-12-23T14:05","en");
 assert.equal(line,"Copied from paper sheet PAPTRI-1, written on 23/12/2026 14:05.");
 assert.equal(withPaperLine("Fever",line),line+"\nFever");
 assert.equal(withPaperLine("Fever",line,true),"Fever\n"+line,"in a triage the reason stays the first line, which the lists show");
 assert.equal(withPaperLine("Fever\n"+line,line,true),"Fever\n"+line);
 assert.equal(withPaperLine(line+"\nFever",paperLine("PAPNOT-2","2026-12-23T14:10","fr")),"Recopié de la feuille papier PAPNOT-2, écrite le 23/12/2026 14:10.\nFever","a second press replaces the line");
});

test("orders and results copied from a paper sheet say so and keep the real time",async()=>{
 const {orderReason,paperLine}=await import("../apps/web/lib/clinical/paper-sheet.ts"),line=paperLine("PAPLAB-7","2026-12-23T02:15","en");
 assert.equal(orderReason(" Fever ",line,300),"Fever "+line,"the reason stays first, as the lists show it");
 assert.equal(orderReason("",line,300),line);assert.equal(orderReason("Fever","",300),"Fever");assert.equal(orderReason("","",300),"");
 assert.equal(orderReason("x".repeat(280),line,300),null,"too long is told to the person, never cut");
 const flow=read("apps/web/components/lab/drawn/LabFlow.tsx"),drawers=read("apps/web/components/consultation/ConsultationDrawers.tsx"),imaging=read("apps/web/components/imaging/ImagingWorkbench.tsx");
 assert.match(flow,/setSheet\(no\);setAt\(toLocal\(real\)\)/,"the real time of the sheet becomes the time of the measurement");
 assert.match(flow,/\.\.\.\(sheet\?\{paperSheet:sheet\}:\{\}\)/);assert.match(flow,/s\(r\.paperSheet\)&&/,"whoever validates sees the sheet");
 assert.match(flow,/orderReason\(indication,copied,300\)/);assert.match(drawers,/orderReason\(labIndication,labPaper,300\)/);assert.match(drawers,/orderReason\(imgQuestion,imgPaper,1000\)/);
 assert.match(imaging,/set\("findings"\)\(withPaperLine\(f\.findings,line\)\)/);
 const api=JSON.parse(read("contracts/openapi/medicuria-m11-laboratory-v1.json")).paths,body=p=>api["/api/v1/clinical/lab"+p].post.requestBody.content["application/json"].schema.properties;
 assert.equal(body("/specimens/{id}/results").paperSheet.maxLength,60);assert.ok(body("/results/{id}/supersede").paperSheet);
 assert.equal(body("/results/submissions").paperSheet,undefined,"an analyser message never carries a sheet");
 const service=read(J+"laboratory/LabResultService.java");
 assert.match(service,/machine_note,paper_sheet,critical_alert_at_entry/);assert.match(service,/e\.paperSheet\(\) == null \? extra : extra \+ "\|paper:"/,"the sheet is part of the audited command");
 assert.match(read("services/clinical-core/db/migration/V1398__m11_result_copied_from_a_paper_sheet.sql"),/BETWEEN 1 AND 60 AND source = 'MANUAL_ENTRY'/);
});

test("a visit that ended leaves the lists and the payment rule",()=>{
 const arrivals=read(J+"triage/ConsultationArrivals.java"),events=read(J+"triage/EmergencyCaseEvents.java");
 assert.ok(events.includes("ConsultationArrivals.departed(")&&arrivals.includes('DEPARTED="DEPARTED"'));
 assert.ok(arrivals.includes("(point_id=? OR triage_case_id=?) AND released_at IS NULL"),"a cancelled arrival also closes its request at another point");
 const rule=read("services/clinical-core/db/migration/V1395__m03_emergency_ends_with_the_visit.sql"),before=read("services/clinical-core/db/migration/V1394__m11_m12_who_pays_later_merged_records.sql"),grants=read("services/operations-core/db/source-authority/clinical__m19_capture.sql");
 assert.match(rule,/q\.emergency AND q\.return_of IS NULL\) e/);
 // V1395 replaces the function of V1394: every line of it that reads merged records must still be there
 const merged=s=>s.split("patient_in_emergency(t uuid")[1].split("$emergency$;")[0].split("patient_chart_records(").length-1;
 assert.equal(merged(rule),merged(before)+2);
 assert.match(grants,/GRANT SELECT \(ended_at,return_of\) ON consultation_queue_entries/);
 assert.match(rule,/emergencyEndsAfterFinishHours'\)::integer[\s\S]{0,200}?, 12\)/);
 assert.match(read(J+"triage/ArrivalOption.java"),/"emergencyEndsAfterFinishHours",1,720,12\)/);
 assert.equal(JSON.parse(read("registers/facility-settings.d/registration-triage-workflow.json")).find(x=>x.key==="m03.emergency.endsAfterFinishHours").default,12);
});
test("an emergency first look recorded by mistake can be corrected on the queue, with a reason",()=>{
 const queue=read("apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx");
 assert.ok(queue.includes('{text:"NO_EMERGENCY_SIGNS",...why},"lookN")')&&queue.includes('pending.kind!=="enq"?!reason.trim()'));
 assert.equal(queue.split("lookWithdraw:").length,3,"English and French");
});
