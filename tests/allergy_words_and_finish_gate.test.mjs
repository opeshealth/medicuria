// Patient-safety displays (training blockers T54, T55, T59, T60). Engineering evidence only; nothing here is a clinical approval.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {activeAllergies,allergyGapWords,allergyWords,readAllergySummary} from "../apps/web/lib/allergies/allergy-reading.mjs";
import {parseAllergies} from "../apps/web/lib/consultation/patient-summary.mjs";
import {allergyStateOfRead,parserFor} from "../apps/web/lib/dashboards/nurse.mjs";
import {finishGate,criticalOpenFor,seenResults} from "../apps/web/lib/consultation/finish-gate.mjs";
import {SAVED_NOTICE_MS,createNotice} from "../apps/web/lib/saved-notice.mjs";

const web=path.join(path.dirname(fileURLToPath(import.meta.url)),"..","apps","web"),read=f=>readFileSync(path.join(web,f),"utf8").replaceAll("\r\n","\n");
const P="11111111-1111-4111-8111-111111111111",Q="22222222-2222-4222-8222-222222222222",E="33333333-3333-4333-8333-333333333333";
const entry=(text,more={})=>({substance:{text},clinicalStatus:"active",verificationStatus:"confirmed",...more});
const summary=(assessmentState,entries=[])=>({patientId:P,assessmentState,entries});

test("only an explicit, complete assessment reads as no known allergy",()=>{
 assert.equal(readAllergySummary(summary("NO_KNOWN_ALLERGIES"),P).status,"none");
 for(const [body,why] of [[summary("NOT_ASSESSED"),"not-assessed"],[summary("UNKNOWN"),"incomplete"],[summary("SOMETHING_NEW"),"unread"],[summary(undefined),"unread"],[null,"unread"],[{},"unread"],
  [{patientId:P,assessmentState:"NO_KNOWN_ALLERGIES"},"unread"],[summary("NO_KNOWN_ALLERGIES",[null]),"unread"],[{...summary("NO_KNOWN_ALLERGIES"),patientId:Q},"unread"]]){
  const r=readAllergySummary(body,P);assert.equal(r.status,"unknown",JSON.stringify(body));assert.equal(r.why,why);
 }
});

test("an active allergy always wins, whatever the assessment says; only closed entries are left out",()=>{
 for(const state of ["HAS_ALLERGIES","NO_KNOWN_ALLERGIES","UNKNOWN","NOT_ASSESSED"])assert.equal(readAllergySummary(summary(state,[entry("Synthetic A")]),P).status,"present",state);
 assert.equal(readAllergySummary(summary("HAS_ALLERGIES"),P).status,"present","the service says there are allergies even when none is listed");
 const kept=activeAllergies([entry("a"),entry("b",{clinicalStatus:null}),entry("c",{clinicalStatus:"recurrence"}),entry("d",{clinicalStatus:"resolved"}),entry("e",{clinicalStatus:"inactive"}),entry("f",{verificationStatus:"refuted"}),entry("g",{verificationStatus:"entered-in-error"})]);
 assert.deepEqual(kept.map(e=>e.substance.text),["a","b","c"]);
});

test("every gap has its own words in English and French, and none of them says there is no allergy",()=>{
 for(const lang of ["en","fr"]){
  const words=["reading","not-assessed","incomplete","unread","denied",undefined].map(w=>allergyGapWords(w,lang));
  assert.equal(new Set(words).size,words.length);
  for(const w of words)assert.ok(w&&!/no known|aucune allergie|^—$/i.test(w),w);
 }
 assert.equal(allergyWords({status:"unknown",why:"incomplete"},"en"),allergyGapWords("incomplete","en"));
 assert.match(allergyWords(null,"en"),/not verified/);
});

test("the consultation and nurse readers keep the same rule",()=>{
 assert.equal(parseAllergies({assessmentState:"NO_KNOWN_ALLERGIES"}),null,"an answer without its list is not an answer");
 assert.equal(parseAllergies(summary("NO_KNOWN_ALLERGIES",[entry("Synthetic A")])).state,"HAS_ALLERGIES");
 assert.equal(parseAllergies(summary("UNKNOWN")).state,"UNKNOWN");
 const nurse=b=>allergyStateOfRead("ready",parserFor("allergy")(b)?.[0],"en");
 assert.deepEqual(nurse(summary("UNKNOWN")),{status:"unknown",why:"incomplete"});
 assert.deepEqual(nurse(summary("NO_KNOWN_ALLERGIES")),{status:"none"});
 assert.equal(nurse(summary("HAS_ALLERGIES",["a","b","c","d","e","f"].map(x=>entry(x)))).summary,"a, b, c, d, e, f","no allergy is cut from the list");
 for(const phase of ["denied","unavailable","off","unread",undefined])assert.equal(allergyStateOfRead(phase,undefined,"en").status,"unknown");
});

test("the patient record is green only for the explicit answer",()=>{
 const src=read("components/encounters/PatientRecord.tsx");
 assert.ok(src.includes("readAllergySummary(res.data,p)"));
 assert.ok(!/assessment==="NOT_ASSESSED"/.test(src),"the old rule: everything but not assessed was green");
 assert.equal(src.match(/tone="ok" icon=\{ShieldCheck\}/g).length,1);
 assert.match(src,/allergies\.status==="none"\?<Tag tone="ok" icon=\{ShieldCheck\}>/);
});

test("bedside, theatre, ward, pharmacy and printed displays say why an allergy status is not known",()=>{
 for(const f of ["nursing/NurseSamples","nursing/NurseTriage","nursing/NurseTriageAgain","nursing/NurseVitalsRecord","nursing/NursePatientRecord","nursing/NursePatientPrints","nursing/NurseMedicationRound","nursing/NursingWorkbench","nursing/WardRound",
  "surgery-and-theatre/M14Workbench","wards-maternity/InpatientRecord","pharmacy/drawn/dispense","pharmacy/drawn/PharmacyDrawnPages","pharmacy/PharmacyDetailPages","lab/drawn/LabFlow","record-detail/RecordDetail",
  "dashboards/diagnostics/LabHomePanels","dashboards/diagnostics/DiagnosticsDashboard","dashboards/doctor/drawn/OrderPanel","dashboards/doctor/drawn/ResultReviewDrawer","consultation/ConsultationOverview","consultation/PatientSummaryCard"])
  assert.ok(read("components/"+f+".tsx").includes("allergyGapWords("),f);
 assert.ok(!read("components/pharmacy/drawn/PharmacyDrawnPages.tsx").includes('prescriber:"",allergy:""'),"the prescription slip is not printed with an empty allergy line");
 assert.ok(!read("components/pharmacy/drawn/prints-data.ts").includes('d.rx.allergy||"—"'));
 assert.ok(!read("components/wards-maternity/InpatientRecord.tsx").includes('d?.allergies||"—"'),"the wristband");
 assert.match(read("components/nutrition/Worklist.tsx"),/noKnownAllergies===true\?/);
});

const ok=body=>({status:200,body}),good=(o={})=>({lab:ok({orders:[]}),imaging:ok({items:[]}),critical:ok({notifications:[]}),imagingCritical:ok({items:[]}),...o});
test("a failed read of orders is never counted as no orders",()=>{
 assert.deepEqual(finishGate(good(),P,E),{phase:"ready",unread:[],tests:0,critical:[]});
 for(const part of ["lab","imaging","critical","imagingCritical"])for(const bad of [{status:0,body:null},{status:500,body:{}},{status:403,body:{code:"permission_denied"}},{status:404,body:null},ok(null),ok({}),ok({orders:"x",items:"x",notifications:"x"})]){
  const g=finishGate(good({[part]:bad}),P,E);
  assert.equal(g.phase,"failed",part+" "+JSON.stringify(bad));assert.deepEqual(g.unread,[part]);
 }
 assert.deepEqual(finishGate({lab:{status:0},imaging:{status:0},critical:{status:0},imagingCritical:{status:0}},P,E).unread,["lab","imaging","critical","imagingCritical"]);
});
test("imaging that the hospital has not switched on is not a failed read; the same answer for critical results is a failed read",()=>{
 const off={status:503,body:{code:"module_not_authorized"}};
 assert.equal(finishGate(good({imaging:off,imagingCritical:off}),P,E).phase,"ready");
 assert.equal(finishGate(good({critical:off}),P,E).phase,"failed");assert.equal(finishGate(good({lab:off}),P,E).phase,"failed");
});
test("the orders of this visit and the open critical results of this patient are counted",()=>{
 const g=finishGate({lab:ok({items:[{encounterId:E.toUpperCase()},{encounterId:null},{encounterId:Q}]}),
  imaging:ok({items:[{patientId:P,encounterId:E},{patientId:Q,encounterId:E},{patientId:P,encounterId:Q}]}),
  imagingCritical:ok({items:[]}),critical:ok({notifications:[{patientId:P,status:"OPEN",resultId:Q,testCode:"ELEC",analyteCode:"K",value:"6.9",unit:"mmol/L"},{patientId:P,status:"ACKNOWLEDGED"},{patientId:Q,status:"OPEN"}]})},P,E);
 assert.deepEqual(g,{phase:"ready",unread:[],tests:3,critical:[{resultId:Q,words:"K 6.9 mmol/L"}]});
});
test("an open critical result is still told when another read failed, and its id is what the finish carries",()=>{
 const row={patientId:P,status:"OPEN",resultId:Q.toUpperCase(),testCode:"K"};
 const g=finishGate(good({lab:{status:500,body:null},critical:ok({notifications:[row]})}),P,E);
 assert.equal(g.phase,"failed");assert.deepEqual(seenResults(g.critical),[Q]);
 assert.deepEqual(seenResults(null),[]);assert.deepEqual(seenResults([{resultId:"",words:""}]),[]);
});
test("an open critical imaging finding of this patient is told, and its id is never sent as a laboratory result",()=>{
 const alert=(o={})=>({alertId:Q,patientId:P.toUpperCase(),status:"OPEN",procedureDisplay:"CT head",...o});
 const g=finishGate(good({imagingCritical:ok({items:[alert(),alert({patientId:Q}),alert({status:"ACKNOWLEDGED"})]})}),P,E);
 assert.equal(g.phase,"ready");assert.deepEqual(g.critical.map(r=>r.words),["CT head"]);assert.deepEqual(seenResults(g.critical),[]);
 // The service sends 200 at most: a full list without this patient is not proof that there is none.
 assert.deepEqual(finishGate(good({imagingCritical:ok({items:Array(200).fill(alert({patientId:Q}))})}),P,E).unread,["imagingCritical"]);
});
test("the chart never stops the doctor on a critical result or a failed read: one tick, recorded with the result",()=>{
 const src=read("components/encounters/EncounterOverview.tsx");
 assert.ok(src.includes("data-critical-seen"));assert.ok(src.includes('criticalSeen:"I have seen it"')&&src.includes('criticalSeen:"Je l’ai vu"'));
 assert.ok(!/finishing is blocked|clôture est bloquée/.test(src));
 assert.ok(!/const gateBlocked=gate\.phase==="failed"/.test(src));
 assert.ok(src.includes('queueCommand(ticket,"COMPLETE",newIntentKey(),undefined,undefined,seenRef.current)'));
});
test("the consultation screen names the part that could not be read, in both languages",()=>{
 const src=read("components/encounters/EncounterOverview.tsx");
 assert.ok(src.includes("finishGate({lab,imaging,critical,imagingCritical},visit.patient,visit.encounter)"));
 for(const part of ["lab","imaging","critical","imagingCritical"])assert.equal(src.split("unread_"+part+":").length,3,part);
 assert.match(src,/\{l\} could not be read\. This does not mean there are none/);
});

test("a saved message can be read before it goes; a failure stays until it is closed or replaced",()=>{
 assert.ok(SAVED_NOTICE_MS>=6000);
 const shown=[],timers=new Map();let n=0;
 const notice=createNotice(s=>shown.push(s),{later:(f,ms)=>{timers.set(++n,{f,ms});return n;},cancel:id=>timers.delete(id)});
 notice.say("Saved");assert.deepEqual(shown.at(-1),{text:"Saved",error:false});assert.equal([...timers.values()][0].ms,SAVED_NOTICE_MS);
 notice.fail("Refused");assert.equal(timers.size,0,"the earlier success cannot take the failure away");assert.deepEqual(shown.at(-1),{text:"Refused",error:true});
 notice.say("Saved again");assert.equal(timers.size,1);[...timers.values()][0].f();assert.equal(shown.at(-1).text,"");
 notice.fail("Refused");notice.clear();assert.equal(shown.at(-1).text,"");
 const src=read("components/ui/SavedNotice.tsx");
 assert.ok(src.includes('role="status"')&&src.includes('role="alert"')&&src.includes("Close message")&&src.includes("Fermer le message"));
});

const files=(dir,out=[])=>{for(const e of readdirSync(path.join(web,dir),{withFileTypes:true})){const f=dir+"/"+e.name;if(e.isDirectory())files(f,out);else if(/\.(tsx?|mjs)$/.test(e.name))out.push(f);}return out;};
const sources=[...files("components"),...files("app"),...files("lib")];
test("no page takes its message away with a short timer of its own",()=>{
 const short=sources.filter(f=>[...read(f).matchAll(/setTimeout\(\(\)=>\{?\s*set\w*(?:toast|said|msg|message|notice|saved)\w*\((?:""|null|false)\)\}?,\s*([\d_]+)/gi)].some(m=>Number(m[1].replaceAll("_",""))<6000));
 assert.deepEqual(short,[]);
});
test("screens say Consultation and Not available yet, not Rencontre or Not built yet",()=>{
 // A stored copy of a bill is recognised by the words its service printed on it; those are read there (two patterns), never said by the page.
 const words=f=>f==="lib/billing-and-cashier/stored-copy.ts"?read(f).replace("|référence de la rencontre|","|").replace("|référence de la rencontre)$/i",")$/i"):read(f);
 const said=sources.filter(f=>/\brencontres?\b|not built yet|pas encore construit/i.test(words(f)));
 assert.deepEqual(said,[]);
});

test("the open critical results of one patient: only theirs, only still open, and unread is null",()=>{
 const read=notifications=>({status:200,body:{notifications}});
 assert.equal(criticalOpenFor(read([{patientId:P.toUpperCase(),status:"OPEN"},{patientId:P,status:"ACKNOWLEDGED"},{patientId:Q,status:"OPEN"}]),P).length,1);
 assert.deepEqual(criticalOpenFor(read([]),P),[]);
 for(const bad of [{status:0,body:null},{status:403,body:{}},{status:200,body:{}}])assert.equal(criticalOpenFor(bad,P),null);
});
