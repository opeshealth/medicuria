// P01, P02, P08 and P13 bound previews: real response shapes, refusals, and no blank field that could pass for an answer.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {load,present,STRINGS,BOUND_CODES,at,letterhead}=await import("../apps/web/lib/print-bound/bindings.ts");
const {allowed,scopedQuery}=await import("../apps/web/lib/scheduling/proxy-policy.ts");
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const U=n=>"0f6b2c3e-1a2b-4c3d-8e4f-5a6b7c8d9e"+String(n).padStart(2,"0");
const R=U(1),P=U(2),N=U(3),A=U(4),STAFF=U(5);
const ok=body=>({status:200,body}),no=(status,code="x")=>({status,body:{error:code}});
/** Answers only the listed routes; anything else is a programming error. */
const server=routes=>{const seen=[];const f=async url=>{seen.push(url);const r=routes[url];if(r===undefined)throw new Error("unexpected "+url);return r;};f.seen=seen;return f;};
const reason=async(code,routes,ref=R)=>(await load(code,ref,server(routes))).reason;
const show=async(code,routes,locale="en")=>{const r=await load(code,R,server(routes));assert.ok(!r.reason,r.reason);return present(code,r.records,locale);};
const patient=(over={})=>({patientId:P,identityStatus:"VERIFIED",revision:3,mergedInto:null,legalName:"Synthetic Person",patientNumber:"SPH-0000123",dateOfBirth:"1990-05-17",estimatedAgeYears:null,birthInformation:"KNOWN",language:"en",history:[],...over});
const REG="/api/registry/proxy/read/";

test("an invalid reference and every main-source refusal stop the whole document without reading further",async()=>{
 const main={P01:REG+R,P02:"/api/scheduling/proxy/appointments/"+R,P08:"/api/beds/proxy/outcome/"+R,P09:"/api/referrals/proxy/detail/"+R,P13:"/api/operations/proxy/M14/cases/"+R,P14:"/api/blood-bank/proxy/unit/"+R,
  P03:"/api/lab/proxy/orders/"+R,P04:"/api/lab/proxy/orders/"+R,P05:"/api/imaging/proxy/requests/"+R,"HT-BLO-005":"/api/blood-bank/proxy/unit/"+R,"HT-BLO-006":"/api/blood-bank/proxy/unit/"+R,"HT-BLO-008":"/api/blood-bank/proxy/unit/"+R};
 for(const code of BOUND_CODES){
  for(const bad of [null,"","x","../"+R]){const s=server({});assert.equal((await load(code,bad,s)).reason,"badRef");assert.deepEqual(s.seen,[]);}
  for(const [reply,want] of [[no(401),"signin"],[no(403),"forbidden"],[no(404),code==="P08"?"noDischarge":"notFound"],[no(503,"module_not_authorized"),"dark"],[no(503),"unavailable"]]){
   const s=server({[main[code]]:reply});
   assert.deepEqual(await load(code,R,s),{reason:want},code+" "+want);assert.deepEqual(s.seen,[main[code]]);
  }
  assert.equal((await load(code,R,async()=>{throw new Error("offline");})).reason,"unavailable");
 }
});

test("P01 needs a current record with a name, shows the revision and states every missing item",async()=>{
 const own=over=>({[REG+R]:ok(patient({patientId:R,...over}))});
 const d=await show("P01",own());
 assert.deepEqual([1,2,4,5].map(n=>d.fields["patient_"+n]),[{value:"Synthetic Person"},{value:"SPH-0000123"},{value:"1990-05-17"},{value:"Verified"}]);
 assert.deepEqual(d.fields.document_6,{value:"Patient record "+R+" / Record revision 3"});
 for(const n of [1,2,3,4,5])assert.deepEqual(d.fields["document_"+n],{gap:"notIssued"});
 assert.deepEqual(d.fields.patient_3,{gap:"policy"});
 // the same listed patient without demographics is readable now, but a card without a name is refused
 assert.equal(await reason("P01",own({legalName:null,dateOfBirth:null,birthInformation:null})),"noName");
 assert.equal(await reason("P01",own({legalName:"  "})),"noName");
 assert.equal(await reason("P01",own({identityStatus:"MERGED",mergedInto:P})),"merged");
 assert.equal(await reason("P01",{[REG+R]:ok(patient())}),"unavailable","another patient's record is never printed");
 const est=await show("P01",own({dateOfBirth:null,estimatedAgeYears:42,birthInformation:"ESTIMATED_AGE"}));
 assert.deepEqual(est.fields.patient_4,{value:"Estimated age in years: 42"});
 const unknown=await show("P01",own({dateOfBirth:null,birthInformation:"UNKNOWN",identityStatus:"PROVISIONAL"}),"fr");
 assert.deepEqual(unknown.fields.patient_4,{gap:"notRecorded"});assert.deepEqual(unknown.fields.patient_5,{value:"Provisoire, non vérifié"});
});

const S="/api/scheduling/proxy/";
const appointment=(over={})=>({appointmentId:R,status:"CONFIRMED",version:2,patientRef:P,slotId:N,startsAt:"2026-12-10T08:00:00Z",endsAt:"2026-12-10T08:30:00Z",resourceId:A,resourceCode:"CARD-1",resourceType:"CLINIC",...over});
const slip=(over={},more={})=>({[S+"appointments/"+R]:ok(appointment(over)),[S+"facility/settings"]:ok({configured:true,timeZone:"Africa/Douala",version:1}),[S+"appointments/"+R+"/links"]:no(404),[REG+P]:ok(patient()),...more});
test("P02 reads the one appointment with time, place and version, and refuses a closed one",async()=>{
 const d=await show("P02",slip()),facts=Object.fromEntries(d.facts);
 const when="2026-12-10 09:00 Africa/Douala – 2026-12-10 09:30 Africa/Douala";
 assert.equal(d.fields.encounter_5,undefined,"a booked time is not an encounter start");assert.deepEqual(facts["Date and time"],{value:when});
 assert.deepEqual(d.fields.encounter_2,{value:"Clinic / CARD-1"});assert.deepEqual(facts["Record version"],{value:"2"});assert.deepEqual(facts.Appointment,{value:R});
 assert.deepEqual(d.fields.encounter_1,{gap:"notRecorded"},"an appointment id is not an encounter id");
 assert.deepEqual(d.fields.patient_1,{value:"Synthetic Person"});assert.deepEqual(d.fields.patient_2,{value:"SPH-0000123"});
 for(const n of [1,2,4,5,6])assert.deepEqual(d.fields["education_"+n],{gap:"noPreparation"});
 assert.deepEqual((await show("P02",slip({},{[S+"appointments/"+R+"/links"]:ok({encounterRef:N,referralRef:null,linkedAt:"x"})}))).fields.encounter_1,{value:N});
 for(const status of ["CANCELLED","NO_SHOW","FULFILLED"])assert.equal(await reason("P02",slip({status})),"closed");
 // a reschedule changes both the printed time and the version, so an open preview no longer matches
 const before=await load("P02",R,server(slip())),after=await load("P02",R,server(slip({version:3,slotId:A,startsAt:"2026-12-11T08:00:00Z",endsAt:"2026-12-11T08:30:00Z"})));
 assert.notEqual(JSON.stringify(before),JSON.stringify(after));
});
test("P02 names refused and unavailable secondary sources instead of leaving blanks",async()=>{
 const hidden=appointment();delete hidden.patientRef;
 const s=server(slip({},{[S+"appointments/"+R]:ok(hidden),[S+"facility/settings"]:no(503)}));
 const r=await load("P02",R,s),d=present("P02",r.records,"en");
 assert.ok(!s.seen.some(u=>u.startsWith(REG)),"no patient read without the patient grant");
 for(const k of ["patient_1","patient_2","patient_4","patient_5"])assert.deepEqual(d.fields[k],{gap:"refused"});
 assert.deepEqual(Object.fromEntries(d.facts)["Date and time"],{value:"2026-12-10 08:00 UTC – 2026-12-10 08:30 UTC"});
 assert.deepEqual((await show("P02",slip({},{[REG+P]:no(503)}))).fields.patient_1,{gap:"sourceDown"});
 assert.deepEqual((await show("P02",slip({},{[REG+P]:no(403)}))).fields.patient_1,{gap:"refused"});
});
test("the scheduling BFF forwards single-record reads by id only, without parameters",()=>{
 for(const one of ["appointments/"+R,"slots/"+R,"resources/"+R,"waitlist/"+R]){assert.ok(allowed("GET",one),one);assert.ok(!allowed("POST",one),one);}
 for(const bad of ["appointments/x","slots/x","appointments/"+R+"/override","patient_proofs/"+R])assert.ok(!allowed("GET",bad),bad);
 assert.equal(scopedQuery("appointments/"+R,new URLSearchParams())?.toString(),"");
 assert.equal(scopedQuery("appointments/"+R,new URLSearchParams("limit=1")),null);
});

const L="/api/clinical/longitudinal/"+P+"/"+R;
const wrap=data=>ok({resource:"x",patientId:P,encounterId:R,facilityId:A,data});
const row=(id,over={})=>({id,status:"SIGNED",title:"Discharge summary",confidential:false,parent:null,...over});
const note=(id,over={})=>({id,status:"SIGNED",author:STAFF,title:"Discharge summary",body:"Synthetic course",confidential:false,signer:STAFF,signedAt:"2026-12-01T10:00:00Z",cosignPending:false,sections:{plan:"Synthetic plan"},...over});
const stay=(over={})=>({
 ["/api/beds/proxy/outcome/"+R]:ok({outcomeId:A,patientId:P,outcome:"DISCHARGED",status:"CONFIRMED",reason:"Synthetic reason",proposedBy:STAFF,proposedAt:"2026-12-01T09:00:00Z",confirmedBy:A,confirmedAt:"2026-12-01T11:00:00Z"}),
 [L+"/summary"]:wrap({encounterId:R,revision:9,stage:"DISCHARGED",onLeave:false,notes:1,observations:0,auditHead:"0"}),
 [L+"/note-index?limit=50"]:wrap({notes:[row(N),row(A,{title:"Ward round"})],nextId:null}),
 [L+"/notes/"+N]:wrap(note(N)),
 ["/api/diagnoses/proxy/lineage/"+R]:ok({diagnoses:[{display:"Synthetic diagnosis",codeSystem:"LOCAL",code:"D1",certainty:"CONFIRMED",role:"PRIMARY",status:"ACTIVE"},{display:"Old",codeSystem:"LOCAL",code:"D0",certainty:"SUSPECTED",role:"SECONDARY",status:"SUPERSEDED"}]}),
 [REG+P]:ok(patient()),...over});
test("P08 binds the confirmed discharge, its signed summary and the active diagnoses",async()=>{
 const d=await show("P08",stay());
 assert.deepEqual(d.fields.discharge_1,{value:"Synthetic reason"});
 assert.deepEqual(d.fields.discharge_2,{value:"Synthetic diagnosis (LOCAL D1, Confirmed, Primary)"});
 assert.deepEqual(d.fields.discharge_7,{value:"Discharged / 2026-12-01 11:00 UTC"});
 for(const n of [3,4,5,6])assert.deepEqual(d.fields["discharge_"+n],{gap:"seeSummary"});
 assert.deepEqual(d.fields.signature_1,{value:STAFF});assert.deepEqual(d.fields.signature_4,{value:"2026-12-01 10:00 UTC"});assert.equal(d.fields.signature_6,undefined);
 assert.equal(d.texts.length,1);assert.equal(d.texts[0].body,"Synthetic course\n\nplan: Synthetic plan");
 assert.deepEqual((await show("P08",stay({["/api/diagnoses/proxy/lineage/"+R]:no(403)}))).fields.discharge_2,{gap:"refused"});
});
test("P08 refuses unconfirmed, cancelled, unsigned, ambiguous, uncountersigned and foreign discharges",async()=>{
 const out=o=>({["/api/beds/proxy/outcome/"+R]:ok({patientId:P,outcome:"DISCHARGED",status:"CONFIRMED",confirmedAt:"2026-12-01T11:00:00Z",...o})});
 const index=notes=>({[L+"/note-index?limit=50"]:wrap({notes,nextId:null})});
 assert.equal(await reason("P08",stay(out({status:"PROPOSED"}))),"noDischarge");
 assert.equal(await reason("P08",stay(out({outcome:"ADMISSION_CANCELLED"}))),"noDischarge");
 assert.equal(await reason("P08",stay(out({patientId:undefined}))),"unavailable");
 assert.equal(await reason("P08",stay({[L+"/summary"]:wrap({encounterId:R,revision:9,stage:"ACTIVE"})})),"noDischarge");
 assert.equal(await reason("P08",stay({[L+"/summary"]:no(404)})),"notFound");
 assert.equal(await reason("P08",stay(index([]))),"noSummary");
 for(const status of ["DRAFT","REVIEW","READY","ENTERED_IN_ERROR"])assert.equal(await reason("P08",stay(index([row(N,{status})]))),"noSummary",status);
 assert.equal(await reason("P08",stay(index([row(N),row(A)]))),"manySummaries");
 assert.equal(await reason("P08",stay({[L+"/notes/"+N]:wrap(note(N,{cosignPending:true}))})),"cosign");
 assert.equal(await reason("P08",stay({[L+"/notes/"+N]:no(404)})),"notFound");
 assert.equal(await reason("P08",stay(index([row(N,{status:"AMENDED"}),row(A,{status:"ENTERED_IN_ERROR",parent:N})]))),"noSummary","the only amendment was withdrawn");
});
test("P08 keeps the original and every signed amendment, in signing order, across index pages",async()=>{
 const d=await show("P08",stay({
  [L+"/note-index?limit=50"]:wrap({notes:[row(A,{title:"Untitled draft",parent:N})],nextId:A}),
  [L+"/note-index?limit=50&afterId="+A]:wrap({notes:[row(N,{status:"AMENDED",title:"Résumé de sortie"})],nextId:null}),
  [L+"/notes/"+N]:wrap(note(N,{status:"AMENDED"})),[L+"/notes/"+A]:wrap(note(A,{title:"Untitled draft",body:"Synthetic correction",sections:{},signer:P,signedAt:"2026-12-02T10:00:00Z"}))}));
 assert.deepEqual(d.texts.map(x=>x.body),["Synthetic course\n\nplan: Synthetic plan","Synthetic correction"]);
 assert.match(d.texts[0].heading,/Amended: read with the later text/);assert.match(d.texts[1].heading,/Signed \//);
 assert.deepEqual(d.fields.signature_1,{value:P});
});

const C="/api/operations/proxy/M14/cases/"+R;
const operation=(over={},row={})=>({[C]:ok({case:{caseId:R,patientRef:P,procedureCode:"PROC1",laterality:"LEFT",surgeonId:STAFF,priority:"ELECTIVE",roomCode:"R1",scheduledStart:"2026-12-01T07:00:00Z",scheduledEnd:"2026-12-01T09:00:00Z",state:"RECOVERY",version:5,...row},
 anaesthesia:[{entryId:N,fieldCode:"F1",value:"wrong",observedAt:"2026-12-01T08:00:00Z",correctsEntryId:null},{entryId:A,fieldCode:"F1",value:"right",observedAt:"2026-12-01T08:00:00Z",correctsEntryId:N}],
 intraop:[{eventKind:"TEAM_MEMBER",value:"SCRUB",staffId:A},{eventKind:"SPECIMEN",value:"Synthetic specimen"}],
 outcome:{completedAt:"2026-12-01T09:10:00Z",summary:"Synthetic findings",recordedBy:STAFF},handover:null,
 audit:[{action:"PROCEDURE_STARTED",occurredAt:"2026-12-01T07:20:00Z"}],...over}),[REG+P]:ok(patient())});
test("P13 prints recorded times and findings, never the planned slot, and refuses a case without an outcome",async()=>{
 const d=await show("P13",operation()),facts=Object.fromEntries(d.facts);
 assert.deepEqual(d.fields.procedure_1,{value:"PROC1 / Left"});assert.deepEqual(d.fields.patient_2,{value:"SPH-0000123"});
 assert.deepEqual(d.fields.procedure_2,{value:"Start: 2026-12-01 07:20 UTC / End: 2026-12-01 09:10 UTC"});
 assert.deepEqual(d.fields.procedure_4,{value:"Surgeon "+STAFF+"; SCRUB / "+A});
 assert.deepEqual(d.fields.procedure_5,{value:"F1: right (2026-12-01 08:00 UTC)"},"a corrected entry is not printed as current");
 assert.deepEqual(d.fields.procedure_6,{value:"Synthetic findings"});assert.deepEqual(d.fields.procedure_7,{value:"Synthetic specimen"});
 assert.deepEqual(facts["Recovery handover acknowledged"],{gap:"notRecorded"});
 for(const n of [1,2,3,4,5,6])assert.deepEqual(d.fields["signature_"+n],{gap:"notSigned"});
 assert.equal(await reason("P13",operation({outcome:null},{state:"IN_PROCEDURE"})),"noOutcome");
 assert.equal(await reason("P13",operation({outcome:null},{state:"CANCELLED"})),"noOutcome");
 const acknowledged=await show("P13",operation({handover:{receiverName:"Synthetic receiver",acknowledgedBy:A,completedAt:"2026-12-01T10:00:00Z"}},{state:"COMPLETED",patientRef:"ext-pt-1"}));
 assert.deepEqual(Object.fromEntries(acknowledged.facts)["Recovery handover acknowledged"],{value:"Synthetic receiver / "+A+" / 2026-12-01 10:00 UTC"});
 assert.deepEqual(acknowledged.fields.patient_1,{gap:"noSource"},"an external patient reference is not looked up");
});

test("every refusal, gap, fact and value has EN and FR wording, and every French string is queued unreviewed",()=>{
 assert.deepEqual(Object.keys(STRINGS.en).sort(),Object.keys(STRINGS.fr).sort());
 const src=read("apps/web/lib/print-bound/bindings.ts");
 for(const union of ["Reason","Gap"])for(const [,k] of src.match(new RegExp("export type "+union+"=([^;]+);"))[1].matchAll(/"(\w+)"/g))assert.ok(STRINGS.en[k]&&STRINGS.fr[k],k);
 const queue=new Map(JSON.parse(read("docs/certification/FRENCH_REVIEW_QUEUE.json")).entries.map(e=>[e.key,e]));
 for(const [k,fr] of Object.entries(STRINGS.fr)){
  if(k==="lang")continue;
  const e=queue.get("print.bound."+k);assert.ok(e,"not queued: "+k);assert.equal(e.fr,fr);assert.equal(e.en,STRINGS.en[k]);assert.equal(e.reviewed,false);
 }
});
test("the renderer keeps the preview mark and the blocked gate, reads again before printing and has no blank line for a missing value",()=>{
 const doc=read("apps/web/components/print-bound/BoundDocument.tsx");
 assert.match(doc,/kind="preview" reference=/);assert.ok(doc.includes("NO_PRINT_EVIDENCE")&&doc.includes('status:"SAMPLE_ONLY"'));
 assert.ok(!doc.includes("____"));assert.match(doc,/const next=await fetchState\(\);[\s\S]*if\(same&&next\.k==="ready"\)printDocument\(paper\(next\),lang\)/);assert.match(doc,/kind:"BOUND_DOCUMENT",ref:reference/);
 assert.equal(doc.match(/printDocument\(/g).length,1);assert.doesNotMatch(doc,/window\.print\(/);
 assert.equal(at("not a date"),"");assert.equal(at("2026-12-10T08:00:00Z","No/Zone"),"2026-12-10 08:00 UTC");
});

test("P13 shows the internal signature of the responsible surgeon only for the current, verified version, with the exact signed text",async()=>{
 const D="d".repeat(64),sig=(over={})=>({signatureId:N,version:2,role:"AUTHOR",status:"VALID",signerId:STAFF,privilege:"SURGEON",signedAt:"2026-12-01T12:00:00Z",contentDigest:D,...over});
 const signed=(...signatures)=>({...operation(),[C+"/operative-summary"]:ok({current:{version:2,language:"en",text:"Exact signed text",contentDigest:D},signatures})});
 const d=await show("P13",signed(sig()));
 assert.deepEqual(d.fields.signature_1,{value:"Surgeon "+STAFF});assert.deepEqual(d.fields.signature_2,{value:"SURGEON"});assert.deepEqual(d.fields.signature_4,{value:"2026-12-01 12:00 UTC"});
 assert.deepEqual(d.fields.signature_5,{value:N+" / SHA-256 "+D});assert.deepEqual(d.fields.signature_3,{gap:"policy"});assert.equal(d.texts.at(-1).body,"Exact signed text");
 for(const bad of [sig({version:1}),sig({status:"REVOKED"}),sig({status:"INVALID"}),sig({status:"KEY_COMPROMISED"}),sig({contentDigest:"e".repeat(64)}),sig({signerId:A})]){
  const x=await show("P13",signed(bad));assert.deepEqual(x.fields.signature_1,{gap:"notSigned"});assert.ok(!x.texts.some(t=>t.body==="Exact signed text"));
 }
});
test("P08 lists open laboratory orders with their owner and the confirmed medicines, and never turns an unread or full list into none",async()=>{
 const LAB="/api/lab/proxy/patients/"+P+"/orders",MED="/api/medication/proxy/reconciliations/"+P;
 const order=(over={})=>({orderId:N,encounterId:R,orderingClinicianId:STAFF,status:"RECEIVED",...over});
 const med=status=>ok({items:[{encounterId:A,status:"CONFIRMED",lines:[]},{encounterId:R,status,lines:[{reportedText:"Synthetic medicine",doseText:"as recorded",disposition:"CONTINUE"}]}]});
 const d=await show("P08",stay({[LAB]:ok({orders:[order(),order({status:"VERIFIED"}),order({encounterId:A})]}),[MED]:med("CONFIRMED")}));
 assert.deepEqual(d.fields.discharge_4,{value:"Laboratory order "+N+" (specimen received) / result followed by "+STAFF});
 assert.deepEqual(d.fields.discharge_5,{value:"Medication reconciliation: confirmed\nSynthetic medicine as recorded: continue"});
 const none=await show("P08",stay({[LAB]:ok({orders:[order({status:"CANCELLED"})]}),[MED]:med("SUBMITTED")}));
 assert.deepEqual(none.fields.discharge_4,{value:"No laboratory order of this encounter is open"});assert.deepEqual(none.fields.discharge_5,{value:"Medication reconciliation: waiting for confirmation"});
 for(const lab of [no(403),no(503),ok({}),ok({orders:Array.from({length:100},()=>order({status:"VERIFIED"}))})])assert.deepEqual((await show("P08",stay({[LAB]:lab,[MED]:no(403)}))).fields.discharge_4,{gap:"seeSummary"});
});

test("P01 fills the identity group only from the registry and names every unconnected item, in English and French",async()=>{
 const own={[REG+R]:ok(patient({patientId:R,identityStatus:"PROVISIONAL",birthInformation:"ESTIMATED_AGE",dateOfBirth:null,estimatedAgeYears:30}))};
 const en=await show("P01",own),fr=await show("P01",own,"fr");
 assert.deepEqual(en.fields.identity_3,{value:"Synthetic Person"});
 assert.deepEqual(en.fields.identity_4,{value:"Provisional, not verified"});
 assert.deepEqual(en.fields.identity_6,{value:"Birth information: age estimated / Record revision 3"});
 assert.deepEqual(fr.fields.identity_4,{value:"Provisoire, non vérifié"});
 assert.deepEqual(fr.fields.identity_6,{value:"Information de naissance : âge estimé / Révision du dossier 3"});
 for(const n of [1,2,5])assert.deepEqual(en.fields["identity_"+n],{gap:"noSource"},"a registry without identity documents has no connected source; nothing is invented");
});

test("P01 shows the identity documents of the M01 read: type and issuer, reference and steward, in English and French",async()=>{
 const S="0b3c1a2e-4d5f-4a6b-8c7d-9e0f1a2b3c4d";
 const docs=[{attributeId:P,type:"SYN.CARD",typeLabelEn:"Synthetic card",typeLabelFr:"Carte synthétique",reference:"SYN-DOC-4410",issuer:"SYN AUTHORITY",stewardId:S,recordedAt:"2026-01-05T08:30:00Z"},
  {attributeId:P,type:"SYN.OTHER",typeLabelEn:null,typeLabelFr:null,reference:"SYN-7",issuer:null,stewardId:S,recordedAt:"2026-01-06T09:00:00Z"}];
 const own=over=>({[REG+R]:ok(patient({patientId:R,...over}))});
 const en=await show("P01",own({identityDocuments:docs,identityDocumentsStatus:"available"})),fr=await show("P01",own({identityDocuments:docs,identityDocumentsStatus:"available"}),"fr");
 assert.deepEqual(en.fields.identity_1,{value:"Synthetic card / SYN AUTHORITY; SYN.OTHER"});
 assert.deepEqual(fr.fields.identity_1,{value:"Carte synthétique / SYN AUTHORITY; SYN.OTHER"});
 assert.deepEqual(en.fields.identity_2,{value:"SYN-DOC-4410; SYN-7"});
 assert.deepEqual(en.fields.identity_5,{value:"Recorded by "+S+" / 2026-01-05 08:30 UTC; Recorded by "+S+" / 2026-01-06 09:00 UTC"});
 assert.match(fr.fields.identity_5.value,/^Enregistré par /);
 const none=await show("P01",own({identityDocuments:[],identityDocumentsStatus:"available"}));
 for(const n of [1,2,5])assert.deepEqual(none.fields["identity_"+n],{gap:"notRecorded"});
 for(const st of ["refused","outside_care_scope"]){
  const d=await show("P01",own({identityDocuments:null,identityDocumentsStatus:st}));
  for(const n of [1,2,5])assert.deepEqual(d.fields["identity_"+n],{gap:"refused"},st);
 }
 const down=await show("P01",own({identityDocuments:null,identityDocumentsStatus:"unavailable"}));
 for(const n of [1,2,5])assert.deepEqual(down.fields["identity_"+n],{gap:"sourceDown"});
 const forged=await show("P01",own({identityDocuments:docs,identityDocumentsStatus:"refused"}));
 assert.deepEqual(forged.fields.identity_2,{gap:"refused"},"documents are shown only when the registry says they are available");
});

test("P02 shows the professional, the department and the patient's language, never an order or an invented preparation",async()=>{
 const d=await show("P02",slip({resourceType:"PROVIDER",resourceCode:"DR-OKA"},{[REG+P]:ok(patient({language:"fr"}))}));
 assert.deepEqual(d.fields.provider_1,{value:"DR-OKA"});
 assert.deepEqual(d.fields.provider_3,{value:"Professional / DR-OKA"});
 for(const n of [2,4,5])assert.deepEqual(d.fields["provider_"+n],{gap:"noSource"});
 assert.deepEqual(d.fields.education_3,{value:"Preferred language: fr / interpreter need not recorded"});
 for(const n of [1,2,4,5,6])assert.deepEqual(d.fields["education_"+n],{gap:"noPreparation"});
 const clinic=await show("P02",slip(),"fr");
 assert.deepEqual(clinic.fields.provider_1,{gap:"notRecorded"},"a clinic is not a clinician");
 const hidden=await show("P02",slip({patientRef:undefined}));
 assert.deepEqual(hidden.fields.education_3,{gap:"noPreparation"},"no patient read, no language");
});

test("P02 prints the hospital's own preparation sentence in the slip's language, and says it is missing when the setting is not read",async()=>{
 const desk=ok({version:1,settings:[{key:"m01.reception.appointmentPreparationFr",value:"Venez à jeun."},{key:"m01.reception.appointmentPreparationEn",value:"Come fasting."}]});
 const routes=slip({},{"/api/registry/proxy/reception-settings":desk});
 assert.deepEqual((await show("P02",routes)).fields.education_1,{value:"Come fasting."});
 assert.deepEqual((await show("P02",routes,"fr")).fields.education_1,{value:"Venez à jeun."});
 for(const status of [403,503])assert.deepEqual((await show("P02",slip({},{"/api/registry/proxy/reception-settings":no(status)}))).fields.education_1,{gap:"noPreparation"});
});

test("the letterhead comes from the M29 hospital profile and is never invented",()=>{
 const profile={configured:true,values:{hospitalName:"Synthetic Hospital",address:"1 Example Road",phone:"+000 000",email:"desk@example.org",logoMediaType:"image/png",logoBase64:"iVBORw0KGgo="}};
 const en=letterhead(profile,{footerEn:"Footer EN",footerFr:"Pied FR",nameFr:"Hôpital synthétique"},"en");
 // Updated 2026-12-19: the letterhead model grew the drawn parts (cf543aaef): the other-language name, seal, both footers, tax and authorisation
 // numbers, the confidentiality line, verification and copy number; phone and e-mail are separate lines. Nothing absent is invented.
 assert.deepEqual(en,{name:"Synthetic Hospital",altName:"Hôpital synthétique",logo:"data:image/png;base64,iVBORw0KGgo=",seal:null,lines:["1 Example Road","+000 000","desk@example.org"],
  footer:"Footer EN",footerEn:"Footer EN",footerFr:"Pied FR",taxNumber:null,authorisationNumber:null,confidentiality:"Confidential: protected medical information.",
  verificationCode:null,verificationPayload:null,copyNumber:null});
 assert.equal(letterhead(profile,{nameFr:"Hôpital synthétique"},"fr").name,"Hôpital synthétique");
 assert.equal(letterhead(profile,{},"fr").name,"Synthetic Hospital");
 const none=letterhead(null,{},"en");
 assert.deepEqual({name:none.name,altName:none.altName,logo:none.logo,seal:none.seal,lines:none.lines,footer:none.footer,taxNumber:none.taxNumber,authorisationNumber:none.authorisationNumber},
  {name:null,altName:null,logo:null,seal:null,lines:[],footer:null,taxNumber:null,authorisationNumber:null},"no profile, no name: the print says so");
 assert.equal(letterhead({values:{...profile.values,logoMediaType:"image/svg+xml"}},{},"en").logo,null,"only PNG or JPEG logos");
 assert.equal(letterhead({values:{...profile.values,logoBase64:"\"><script>"}},{},"en").logo,null);
 const src=read("apps/web/components/print-bound/BoundDocument.tsx");
 assert.match(src,/readFacilityProfile/);assert.doesNotMatch(src,/Synthetic Hospital|Medicuria Hospital/);
});
