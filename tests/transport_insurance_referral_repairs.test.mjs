/**
 * What the audit of 24 December found on the transport, insurance and referral lists stays repaired: the crew reads where to collect the
 * patient, the vehicle comes from the fleet, half a list is never shown as the whole, and a handover names who received the patient.
 * Needs no database, browser or running service: the service is a small answer table.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {existsSync,readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
// The web sources import each other without an extension, as the bundler allows.
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
const {TRANSPORT}=await import("../apps/web/components/drawn-support/register/connect-transport.ts");
const {vehicleDatesPassed}=await import("../apps/web/components/drawn-support/register/connect-transport.ts");
const {withCases}=await import("../apps/web/components/drawn-support/register/connect-cases.ts");
const REQ="11111111-1111-4111-8111-111111111111",ASN="22222222-2222-4222-8222-222222222222",TRP="33333333-3333-4333-8333-333333333333";
const request={id:REQ,screen:"trequest",status:"PROGRESS",version:2,source:"REGISTER",fields:{f1:"Ward B",f2:"Regional hospital",f3:"Oxygen, stretcher",f4:"14:30",f5:"Nurse on ward B",f6:"Yes"}};
const assignment={id:ASN,screen:"assign",status:"SENT",version:3,source:"REGISTER",source_case:REQ,fields:{f0:"11111111",f1:"LT 123 AB",f2:"Driver A, Nurse B",f3:"N5",f4:"Regional hospital"}};
const trip={id:TRP,screen:"trips",status:"SENT",version:1,source:"REGISTER",source_case:ASN,fields:{f0:"22222222",f1:"14:40",f4:"Regional hospital"}};
let answers={},sent=[];
globalThis.fetch=async(url,init)=>{
 if(init?.method==="POST")sent.push({url:String(url),body:JSON.parse(init.body)});
 const path=String(url).replace("/api/operations/proxy/M25/transport/","").replace(/\?.*/,"");
 const a=answers[path];
 return a===undefined?new Response('{"error":"operations_unavailable"}',{status:503}):typeof a==="number"?new Response('{"error":"capability_denied"}',{status:a}):Response.json(a);
};
const words=(d,label)=>{const v=d.extra.find(([k])=>k.en===label)?.[1];return typeof v==="object"?v.en:v;};
const row=raw=>({id:raw.id.slice(0,8),key:raw.id,st:raw.status,version:raw.version,raw,v:raw.fields});

test("the crew reads on the open trip where to collect the patient, the needs, the emergency and the vehicle",async()=>{
 answers={["registers/cases/"+ASN]:assignment,["registers/cases/"+REQ]:request,["registers/cases/"+TRP+"/steps"]:[]};
 const d=await TRANSPORT.trips.detail(row(trip));
 assert.equal(words(d,"Pickup"),"Ward B");assert.equal(words(d,"Destination"),"Regional hospital");assert.equal(words(d,"Clinical needs"),"Oxygen, stretcher");
 assert.equal(words(d,"Emergency"),"Yes");assert.equal(words(d,"Vehicle"),"LT 123 AB");assert.equal(words(d,"Crew"),"Driver A, Nurse B");
});
test("a request that could not be read says Not read, and an emergency left open counts as one",async()=>{
 answers={["registers/cases/"+ASN]:assignment,["registers/cases/"+TRP+"/steps"]:[]};
 let d=await TRANSPORT.trips.detail(row(trip));
 assert.equal(words(d,"Vehicle"),"LT 123 AB");assert.equal(words(d,"Clinical needs"),"Not read");assert.equal(words(d,"Emergency"),"Not read");
 const {f6,...open}=request.fields;
 answers={["registers/cases/"+ASN]:assignment,["registers/cases/"+REQ]:{...request,fields:open},["registers/cases/"+TRP+"/steps"]:[]};
 d=await TRANSPORT.trips.detail(row(trip));
 assert.match(words(d,"Emergency"),/^Yes/);
});
test("the crew that checks the equipment sees the needs on the assignment",async()=>{
 answers={["registers/cases/"+REQ]:request,["registers/cases/"+ASN+"/steps"]:[]};
 const d=await TRANSPORT.assign.detail(row(assignment));
 assert.equal(words(d,"Clinical needs"),"Oxygen, stretcher");
});
test("the history speaks in the drawing's words, never in codes",async()=>{
 answers={["registers/cases/"+REQ+"/steps"]:[{step:"a0",from_status:"NEW",to_status:"PROGRESS",actor_id:"x",occurred_at:"2026-12-24T10:00:00Z"}]};
 const d=await TRANSPORT.trequest.detail(row(request));
 assert.match(d.log[0].what.en,/^Accept/);assert.match(d.log[0].what.fr,/^Accepter/);assert.doesNotMatch(d.log[0].what.en,/NEW|PROGRESS/);
});
test("a vehicle whose insurance ended or whose service is overdue is warned about with its dates, and still offered",async()=>{
 assert.equal(vehicleDatesPassed({f2:"2026-12-27",f3:""},"2026-12-27"),undefined,"the last day still counts");
 assert.equal(vehicleDatesPassed({f2:"2026-12-01",f3:"2026-11-15"},"2026-12-27").en,"the insurance ended on 01/12/2026 and the service was due on 15/11/2026");
 answers={board:{trips:[],vehicles:[]},"registers/trequest":[],"registers/assign":[],vehicles:[{registration:"LT 9",status:"ACTIVE",kind:"AMBULANCE",vehicleId:"w",insuranceUntil:"2020-01-01",nextServiceOn:"2099-01-01"}]};
 const c=(await TRANSPORT.assign.read()).ctx.choices.f1.list[0];
 assert.match(c.warn.en,/insurance ended on 01\/01\/2020\.$/);assert.match(c.warn.fr,/assurance a pris fin/);
 // The page of the vehicle says it too; a vehicle with good dates has no warning.
 answers.vehicles.push({registration:"LT 10",status:"ACTIVE",kind:"UTILITY",vehicleId:"y",insuranceUntil:"2099-01-01",nextServiceOn:"2099-01-01"});
 const [old,good]=(await TRANSPORT.fleet.read()).rows;
 assert.match(old.warning.text.en,/insurance ended on 01\/01\/2020/);assert.match(old.warning.text.fr,/assurance a pris fin/);assert.equal(good.warning,undefined);
});
test("a request that waits opens the assignment form filled in, and the vehicle is offered from the fleet",async()=>{
 answers={board:{trips:[],vehicles:[]},"registers/trequest":[request],"registers/assign":[],
  vehicles:[{registration:"LT 123 AB",status:"OUT_OF_SERVICE",kind:"AMBULANCE",vehicleId:"v"},{registration:"LT 9",status:"ACTIVE",kind:"AMBULANCE",vehicleId:"w"}]};
 const r=await TRANSPORT.assign.read();
 assert.equal(r.phase,"ready");
 assert.deepEqual(r.ctx.fill[REQ],{f0:"11111111",f3:"Ward B → Regional hospital",f4:"Regional hospital"});
 assert.deepEqual(r.ctx.choices.f1.list.map(x=>x.v),["LT 9","LT 123 AB"]);
 assert.match(r.ctx.choices.f1.list[1].l.en,/Out of service/);
});
test("a fleet that could not be read is said, and the assignment still works",async()=>{
 answers={board:{trips:[],vehicles:[]},"registers/trequest":[request],"registers/assign":[]};
 const r=await TRANSPORT.assign.read();
 assert.equal(r.phase,"ready");assert.equal(r.ctx.choices.f1.list,null);
});
test("a handover records who received the patient and when, in the note of the step",async()=>{
 const fields=TRANSPORT.trips.actFields(row({...trip,status:"PROGRESS"}),"a2");
 assert.deepEqual(fields.map(f=>[f.l.en,f.r]),[["Received by",true],["Time",true]]);
 assert.equal(TRANSPORT.trips.actFields(row(trip),"a1").length,0);
 answers={["registers/cases/"+TRP+"/step"]:trip};sent=[];
 assert.deepEqual(await TRANSPORT.trips.act.a2(row(trip),{[fields[0].k]:"Dr on duty",[fields[1].k]:"15:20"},null),{ok:true});
 assert.equal(sent[0].body.step,"a2");assert.equal(sent[0].body.note,"Received by / Reçu par : Dr on duty, 15:20");
});
const io=(cases)=>({list:async()=>cases,steps:async()=>({ok:true,data:[]}),create:async()=>({ok:true}),step:async()=>({ok:true})});
test("half a list is never shown as the whole list",async()=>{
 const own={read:async()=>({phase:"ready",rows:[]})};
 let r=await withCases(own,"claims",io({ok:false,error:"unavailable",status:503})).read();
 assert.equal(r.phase,"ready");assert.ok(r.warn?.en&&r.warn.fr);
 r=await withCases({read:async()=>({phase:"unavailable"})},"claims",io({ok:true,data:[]})).read();
 assert.equal(r.phase,"ready");assert.ok(r.warn);
 r=await withCases(own,"claims",io({ok:true,data:[]})).read();
 assert.equal(r.warn,undefined);
 r=await withCases(own,"claims",io({ok:true,data:Array.from({length:100},(_,i)=>({id:String(i),status:"NEW",fields:{}}))})).read();
 assert.match(r.warn.en,/100/,"a list that is cut says so");
});
test("a person who may only ask for transport sees own requests, without the dispatcher's steps",async()=>{
 answers={board:403,"registers/trequest":[request]};
 const r=await TRANSPORT.trequest.read();
 assert.equal(r.phase,"ready");assert.equal(r.rows.length,1);assert.equal(r.warn,undefined);assert.equal(r.ctx.ownOnly,true);
});
const app=readFileSync(new URL("../apps/web/components/drawn-support/register/RegisterApp.tsx",import.meta.url),"utf8");
test("Correct details and Attach a file are offered only where they are connected",()=>{
 assert.match(app,/screen\.create&&conn\?\.correct&&/);assert.match(app,/attachable\(screen\.id\)&&<button/);
});
test("the crew's home shows the assignments whose equipment waits for its check, and leads there",async()=>{
 const src=readFileSync(new URL("../apps/web/components/drawn-support/area-homes.ts",import.meta.url),"utf8");
 const crew=src.slice(src.indexOf("const transportCrew"),src.indexOf("const transportCrew")+900);
 assert.match(crew,/F_ASSIGN/);assert.match(crew,/dispatch-assignment/);
});

const {letterSections}=await import("../apps/web/lib/referrals/letter.ts");
const PAT="44444444-4444-4444-8444-444444444444",REF="55555555-5555-4555-8555-555555555555",VIS="66666666-6666-4666-8666-666666666666",OLD="77777777-7777-4777-8777-777777777777",
 NOTE="88888888-8888-4888-8888-888888888888",MED="99999999-9999-4999-8999-999999999999",DRAFT="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const chart={
 ["/api/referrals/proxy/detail/"+REF]:{id:REF,attachments:[{document_ref:NOTE,kind_code:"CLINICAL_SUMMARY",digest_sha256:"x"}]},
 ["/api/beds/proxy/encounter-worklist-chart/"+PAT]:{items:[{encounterId:VIS,patientId:PAT,stage:"OPEN",startedAt:"2026-12-24T08:00:00Z"},{encounterId:OLD,patientId:PAT,stage:"CLOSED",startedAt:"2026-12-01T08:00:00Z"}]},
 [`/api/clinical/longitudinal/${PAT}/${VIS}/note-index`]:{patientId:PAT,encounterId:VIS,data:{notes:[]}},
 [`/api/clinical/longitudinal/${PAT}/${OLD}/note-index`]:{patientId:PAT,encounterId:OLD,data:{notes:[{id:NOTE,title:"Summary",status:"SIGNED",confidential:false}]}},
 [`/api/clinical/longitudinal/${PAT}/${OLD}/notes/${NOTE}`]:{patientId:PAT,encounterId:OLD,data:{id:NOTE,title:"Summary",status:"SIGNED",body:"Acute abdomen since two days.",sections:{}}},
 ["/api/allergies/proxy/summary/"+PAT]:{patientId:PAT,assessmentState:"HAS_ALLERGIES",entries:[{substance:{display:"Penicillin"},criticality:"high"}]},
 ["/api/medication/proxy/patientOrders/"+PAT]:{items:[{orderId:MED,encounterId:VIS,medication:"Paracetamol 1 g",status:"AUTHORIZED"},{orderId:DRAFT,encounterId:VIS,medication:"Never signed",status:"DRAFT"}]},
 ["/api/medication/proxy/detail/"+MED]:{fhir:{dosageInstruction:[{doseAndRate:[{doseQuantity:{value:1,unit:"g"}}],timing:{code:{text:"every 6 hours"}}}]}},
};
const reader=table=>async url=>table[url]===undefined?{ok:false,body:null}:{ok:true,body:table[url]};
const letter=async(table,ref={id:REF,patientId:PAT})=>Object.fromEntries((await letterSections(ref,"en",reader(table))).flatMap(s=>s.rows.map(([k,v])=>[s.heading+"/"+k,v])));
test("every address the referral letter reads has a door in the web app",async()=>{
 const {existsSync,readFileSync:text}=await import("node:fs"),web=new URL("../apps/web/",import.meta.url);
 const doors=[...text(new URL("lib/referrals/letter.ts",web),"utf8").matchAll(/"\/api\/([a-z-]+)\/([a-z-]+)\//g)].map(m=>m[1]+"/"+m[2]);
 assert.ok(doors.includes("allergies/proxy")&&doors.length>=5,doors.join());
 for(const d of doors)assert.ok(existsSync(new URL("app/api/"+d,web)),d);
});
test("the referral letter carries the signed summary, the allergies and the medicines of the record",async()=>{
 const l=await letter(chart);
 assert.equal(l["Clinical summary/Summary"],"Acute abdomen since two days.");
 assert.match(l["Allergies/Allergies"],/Penicillin/);
 assert.equal(l["Medicines/Paracetamol 1 g"],"1 g · every 6 hours");
 assert.ok(!Object.keys(l).some(k=>k.includes("Never signed")),"a draft was never prescribed");
});
test("a part of the letter that could not be read says Not read, never none",async()=>{
 const l=await letter({});
 assert.deepEqual(Object.values(l),["Not read","Not read","Not read"]);
 const {["/api/medication/proxy/detail/"+MED]:_,...noDose}=chart;
 assert.equal((await letter(noDose))["Medicines/Paracetamol 1 g"],"Dose not read");
});
test("no allergy is written only when the record says it was asked, and no medicine only when the list was read",async()=>{
 const l=await letter({...chart,["/api/allergies/proxy/summary/"+PAT]:{patientId:PAT,assessmentState:"NOT_ASSESSED",entries:[]},["/api/medication/proxy/patientOrders/"+PAT]:{items:[]}});
 assert.match(l["Allergies/Allergies"],/not yet assessed/);
 assert.equal(l["Medicines/Medicines"],"No medicine prescribed on the record");
});
test("a drawn referral form prints the summary and the treatment written on it",async()=>{
 const l=await letter(chart,{id:"x",patientId:null,form:{summary:"Seen for pain",treatment:"Fluids"}});
 assert.equal(l["Clinical summary/Summary"],"Seen for pain");assert.equal(l["Clinical summary/Current treatment"],"Fluids");
 assert.equal(l["Allergies/Allergies"],"Not read");
});

const {INSURANCE}=await import("../apps/web/components/drawn-support/register/connect-insurance.ts");
const {preparedClaims}=await import("../apps/web/lib/insurance/prepared-claims.ts");
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
const CLM="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",CLN="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
test("Record the answer asks approved or refused, and sends the outcome with the step",async()=>{
 const track=row({...request,screen:"tracking"});
 assert.deepEqual(INSURANCE.tracking.actFields(track,"a1").map(f=>[f.l.en,f.r]),[["Answer",true],["Approved limit",false]]);
 assert.equal(INSURANCE.tracking.actFields(track,"a0").length,0);assert.equal(INSURANCE.tracking.actFields({...track,raw:{id:"x"}},"a1").length,0);
 sent=[];await INSURANCE.tracking.act.a1(track,{outcome:"REFUSED",limit:"",why:"Not covered"},null);
 assert.equal(sent[0].body.outcome,"REFUSED");assert.ok(!("amountMinor" in sent[0].body));
 sent=[];assert.equal((await INSURANCE.tracking.act.a1(track,{outcome:"REFUSED",limit:"100",why:"x"},null)).ok,false);
 assert.equal(sent.length,0,"a refusal with a limit is not sent");
 await INSURANCE.submissions.act.a1(row({...request,screen:"submissions"}),{paid:"3000",why:"Short"},null);
 assert.equal(sent[0].body.note,"3000 · Short");
});
test("the amount the insurer paid goes into the note as a plain figure, and one with a point for thousands is refused",async()=>{
 const sub=row({...request,screen:"submissions"});
 for(const paid of ["25.000","25,000","2 5"]){sent=[];assert.equal((await INSURANCE.submissions.act.a1(sub,{paid,why:"Short"},null)).error,"invalid_amount",paid);assert.equal(sent.length,0);}
 sent=[];await INSURANCE.submissions.act.a1(sub,{paid:"25 000",why:"Short"},null);assert.equal(sent[0].body.note,"25000 · Short");
 sent=[];await INSURANCE.submissions.act.a1(sub,{paid:"",why:"Not covered"},null);assert.equal(sent[0].body.note,"Not covered");
});
test("every amount of the insurance and trip forms is typed in a text box, so a value the browser does not understand is never left out in silence",async()=>{
 const {SPEC17}=await import("../apps/web/components/drawn-support/register/spec17.ts");
 for(const s of SPEC17.screens){const money=s.f.filter(f=>f.l.en.includes("{currency}")).map(f=>f.k),c=INSURANCE[s.id]??TRANSPORT[s.id];for(const k of money)assert.ok(c?.money?.includes(k),s.id+" "+k);}
 assert.ok(INSURANCE.preauth.money.includes("limit")&&INSURANCE.tracking.money.includes("limit"));
 const page=readFileSync(new URL("../apps/web/components/drawn-support/register/RegisterApp.tsx",import.meta.url),"utf8");
 assert.match(page,/if\(money\)return <label>\{label\}<input name=\{f\.k\} type="text" inputMode="decimal"/);assert.match(page,/!isMoney\(f\)&&input/);
});
test("a bill that another claim holds is refused in both languages, and the reason to claim it again is asked, sent and shown",async()=>{
 const {refusedWords}=await import("../apps/web/components/drawn-support/register/text.ts");
 assert.match(refusedWords("bill_already_claimed","en"),/Another claim/);assert.match(refusedWords("bill_already_claimed","fr"),/Une autre demande/);
 const page=readFileSync(new URL("../apps/web/components/drawn-support/register/RegisterApp.tsx",import.meta.url),"utf8");
 assert.match(page,/bill_already_claimed"\)setAgain\(true\)/);assert.match(page,/<textarea name="f9"/);
 sent=[];await INSURANCE.claims.create({f0:"P",f1:"Insurer A",f2:"V",f3:"A09",f4:"1 x Scan = 9000",f9:"Wrong diagnosis"},null);assert.equal(sent[0].body.fields.f9,"Wrong diagnosis");
 answers={};const d=await INSURANCE.claims.detail(row({id:CLM,screen:"claims",status:"NEW",version:1,source:"REGISTER",fields:{f9:"Wrong diagnosis"}}));
 assert.deepEqual(d.extra[0][1],"Wrong diagnosis");
});
test("the officer's claims join the claims list, never as settled money",()=>{
 const claim=(id,status)=>({id,source:"REGISTER",status,version:1,amount_minor:5000,currency:"XAF",fields:{f0:"P-1",f1:"Insurer A",f3:"B50"}});
 const out=preparedClaims([claim(CLM,"OK"),claim(CLN,"NEW")],[{source_case:CLM,status:"DONE"}]);
 assert.deepEqual(out.map(c=>[c.status,c.patient_word,c.payer_word,c.total_minor]),[["ADJUDICATED","P-1","Insurer A",5000],["DRAFT","P-1","Insurer A",5000]]);
 assert.equal(preparedClaims([claim(CLM,"OK")],[{source_case:CLM,status:"SENT"}])[0].status,"SUBMITTED");
});
test("a bill that changed is said in both languages, and the claim can be prepared again from any unsent state",()=>{
 const refusals=readFileSync(new URL("../apps/web/lib/insurance/settings.ts",import.meta.url),"utf8");
 assert.match(refusals,/bill_changed:\["The bill changed: prepare again\.[^"]*","La facture a changé/);
 const page=readFileSync(new URL("../apps/web/components/billing-and-cashier/cx/Insurance.tsx",import.meta.url),"utf8");
 assert.match(page,/\(s==="DRAFT"\|\|s==="VALIDATED"\)&&revise/);assert.doesNotMatch(page,/authorizationIds:\[\]/);assert.match(page,/share_waiting===true/);
});

test("a record of the register before this one is read in its own words: the vehicle is never the pick-up place",async()=>{
 answers={["registers/cases/"+REQ]:request,["registers/cases/"+ASN+"/steps"]:[{step:"a1",from_status:"OK",to_status:"SENT",actor_id:"x",occurred_at:"2026-12-24T10:00:00Z"}],
  ["registers/cases/"+REQ+"/steps"]:[{step:"a0",from_status:"NEW",to_status:"PROGRESS",actor_id:"x",occurred_at:"2026-12-24T09:00:00Z"}]};
 const waiting=await TRANSPORT.trips.detail(row(assignment));
 assert.equal(words(waiting,"Vehicle"),"LT 123 AB");assert.equal(words(waiting,"Crew"),"Driver A, Nurse B");assert.equal(words(waiting,"Pickup"),"Ward B");
 assert.match(waiting.log[0].what.en,/^Dispatch/);
 const asked=await TRANSPORT.assign.detail(row(request));
 assert.equal(words(asked,"Clinical needs"),"Oxygen, stretcher");
 assert.match(asked.log[0].what.en,/^Accept/);
});
test("a vehicle check sent again after a lost answer is the same check; the next one is a new check",async()=>{
 const input={f0:"LT 9",f1:"Full",f2:"Full",f3:"Yes",f4:""},fleet=[{registration:"LT 9",status:"IN_SERVICE",kind:"AMBULANCE",vehicleId:"w"}];
 sent=[];answers={vehicles:fleet};
 assert.equal((await TRANSPORT.checks.create(input)).ok,false);
 answers={vehicles:fleet,"vehicle-checks":{checkId:"c"}};
 assert.equal((await TRANSPORT.checks.create(input)).ok,true);
 assert.equal((await TRANSPORT.checks.create(input)).ok,true);
 const keys=sent.map(x=>x.body.commandId);
 assert.equal(keys.length,3);assert.equal(keys[0],keys[1]);assert.notEqual(keys[1],keys[2]);
});
test("each transport step names the right its service asks for",()=>{
 const service=["TransportRegisterService","TransportFleetService","TransportTrackingService","TransportService"].map(f=>readFileSync(new URL("../services/operations-core/src/main/java/org/medicuria/operations/"+f+".java",import.meta.url),"utf8")).join("\n");
 const sql=readFileSync(new URL("../services/operations-core/db/migration/V920__m25_drawn_transport_register_cases.sql",import.meta.url),"utf8");
 for(const screen of ["trequest","assign","trips","exceptions"])
  for(const [step,right] of Object.entries(TRANSPORT[screen].rights.act))assert.match(sql,new RegExp("\\('"+screen+"','"+step+"',[^)]*'"+right+"'\\)"),screen+" "+step);
 for(const screen of ["assign","trips","exceptions"])assert.match(sql,new RegExp("\\('"+screen+"','[A-Z]+','"+TRANSPORT[screen].rights.create+"'"));
 for(const screen of ["board","fleet","checks","tripcost"])for(const right of Object.values(TRANSPORT[screen].rights.act))assert.ok(service.includes('a.require("'+right+'")'),screen);
});
test("a refused dispatch says what to do in both languages, not a support code",async()=>{
 const {refusedWords}=await import("../apps/web/components/drawn-support/register/text.ts");
 for(const code of ["vehicle_check_required","vehicle_out_of_service","vehicle_fault_open","trip_already_started","vehicle_not_registered","vehicle_already_registered","cost_already_recorded","decider_must_be_independent"]){
  assert.ok(refusedWords(code,"en"),code);assert.ok(refusedWords(code,"fr"),code);assert.notEqual(refusedWords(code,"en"),refusedWords(code,"fr"));
 }
 assert.equal(refusedWords("something_else","en"),null);
});

test("a vehicle or a crew member still on a trip is refused with the number of that trip, and the handover check has its own words",async()=>{
 const {refusedWords}=await import("../apps/web/components/drawn-support/register/text.ts");
 for(const who of ["vehicle","crew"])for(const lang of ["en","fr"]){
  const said=refusedWords(who+"_on_other_trip_1A2B3C4D",lang);
  assert.match(said,/ 1A2B3C4D\./,who+" "+lang);assert.doesNotMatch(said,/\{trip\}/);
 }
 assert.notEqual(refusedWords("crew_on_other_trip_1A2B3C4D","en"),refusedWords("crew_on_other_trip_1A2B3C4D","fr"));
 for(const code of ["patient_transfer_consent_required","receiving_facility_acceptance_required"])assert.notEqual(refusedWords(code,"en"),refusedWords(code,"fr"));
 // A refusal about the vehicle or the trip is not said as "your job does not include this".
 const before=globalThis.fetch;
 try{
  for(const [connector,step,code] of [["assign","a1","vehicle_on_other_trip_1A2B3C4D"],["assign","a1","crew_on_other_trip_1A2B3C4D"],["trips","a2","patient_transfer_consent_required"]]){
   globalThis.fetch=async()=>Response.json({error:code},{status:code.endsWith("required")?403:409});
   const r=await TRANSPORT[connector].act[step](row(connector==="assign"?assignment:trip),{h1:"Nurse B",h2:"15:10"});
   assert.equal(r.ok,false);assert.equal(r.error,code);assert.equal(r.status,422,code);
  }
 }finally{globalThis.fetch=before;}
 const O="../services/operations-core/",read=f=>readFileSync(new URL(O+f,import.meta.url),"utf8");
 const sql=read("db/migration/V1850__m25_one_vehicle_one_trip_and_the_handover_check_on_the_pages.sql"),service=read("src/main/java/org/medicuria/operations/TransportRegisterService.java");
 assert.match(sql,/pg_advisory_xact_lock/);assert.match(sql,/BEFORE INSERT ON medicuria_operations\.transport_register_cases/);assert.match(sql,/BEFORE INSERT ON medicuria_operations\.transport_register_steps/);
 assert.match(service,/if\(leaves\)noOtherTrip\(a,id\)/);assert.match(service,/"a2"\.equals\(r\.step\(\)\)\)handoverProofs\(a,id,creator\)/);
 assert.ok(read("db/undo/U1850__m25_one_vehicle_one_trip_and_the_handover_check_on_the_pages.sql").includes("DROP COLUMN handover_check_required"));
});

test("the history of a transport or insurance record names the person, and a list of numbers names the patient first",async()=>{
 const WHO="44444444-4444-4444-8444-444444444444",before=globalThis.fetch;
 globalThis.fetch=async(url,init)=>String(url).includes("practitioners/all")?Response.json({practitioners:[{practitionerId:WHO,displayName:"Driver A"}]}):before(url,init);
 try{
  answers={["registers/cases/"+ASN]:assignment,["registers/cases/"+REQ]:request,["registers/cases/"+TRP+"/steps"]:[{step:"a1",from_status:"SENT",to_status:"PROGRESS",actor_id:WHO,occurred_at:"2026-12-25T10:00:00Z"}]};
  const d=await TRANSPORT.trips.detail(row(trip));
  assert.equal(d.log[0].by,"Driver A");
 }finally{globalThis.fetch=before;}
 const app=readFileSync(new URL("../apps/web/components/drawn-support/register/RegisterApp.tsx",import.meta.url),"utf8");
 assert.match(app,/i===0\?<><b>\{who\(x,f\)\|\|shown\(x,f\)\|\|x\.id\}<\/b>/);
});

test("a request for transport starts with the signed-in person as requester; a write without an answer is not called unsaved",async()=>{
 const before=globalThis.fetch;
 globalThis.fetch=async(url,init)=>String(url).includes("me/profile")?Response.json({linked:true,employment:{givenName:"Esther",familyName:"Ngo"}}):before(url,init);
 try{
  answers={board:403,"registers/trequest":[request]};
  const r=await TRANSPORT.trequest.read();
  assert.equal(r.ctx.start.f5,"Esther Ngo");assert.equal(r.ctx.ownOnly,true);
 }finally{globalThis.fetch=before;}
 const app=readFileSync(new URL("../apps/web/components/drawn-support/register/RegisterApp.tsx",import.meta.url),"utf8");
 const lost=new RegExp(/ANSWER_LOST=\/(.+)\/;/.exec(app)[1]);
 for(const x of ["operations_upstream_unavailable","operations_unavailable","insurance_unavailable"])assert.ok(lost.test(x),x);
 for(const x of ["vehicles_unavailable","trips_unavailable"])assert.ok(!lost.test(x),x);
 // The code a save really gets when its answer is lost comes before the words "You are offline. Nothing was saved." (27 December: said of a saved vehicle).
 const says=app.slice(app.indexOf("function refusalText("),app.indexOf("const patientField"));
 assert.ok(says.indexOf("LOST_CODE.test(res.error)")>0&&says.indexOf("LOST_CODE.test(res.error)")<says.indexOf("r.offline"));
 // Offline before the press: nothing is sent, in the form and on a one-press button; a file whose answer was lost may be stored.
 assert.equal(app.split("if(navigator.onLine===false)").length-1,2);assert.match(says,/res\.error==="offline"\|\|typeof navigator!=="undefined"&&navigator\.onLine===false\)\)return r\.offline/);
 const cut=globalThis.fetch;globalThis.fetch=async()=>{throw new TypeError("Failed to fetch");};
 try{assert.equal((await TRANSPORT.fleet.create({f0:"LT 1",f1:"Ambulance",f2:"2099-01-01",f3:"2099-01-01"})).error,"operations_answer_lost");}finally{globalThis.fetch=cut;}
});

test("the limit of the insurer's answer is shown on the tracking list, and a patient without a readable name keeps the number",()=>{
 const src=readFileSync(new URL("../apps/web/components/drawn-support/register/connect-insurance.ts",import.meta.url),"utf8");
 assert.match(src,/tracking:\{[^\n]*\.\.\.withLimit\(withCases\(tracking/);
 const app=readFileSync(new URL("../apps/web/components/drawn-support/register/RegisterApp.tsx",import.meta.url),"utf8");
 assert.match(app,/names\(x\.patientRef\)\.replace\(\/\^—\$\/,""\):""\)\|\|show\(x\.v\[f\.k\],f,lang\)/);
});

test("who only asks for transport never sends the read of the dispatch board, and still gets the own requests",async()=>{
 const {setViewerAccess}=await import("../apps/web/lib/app-shell/viewer-access.ts");
 const before=globalThis.fetch,asked=[];
 globalThis.window=globalThis.window??{};
 globalThis.fetch=async(url,init)=>{asked.push(String(url));return before(url,init);};
 try{
  answers={board:403,"registers/trequest":[request]};
  setViewerAccess({"read.transport":"role","read.transportRequests":"available"});
  const r=await TRANSPORT.trequest.read();
  assert.equal(r.phase,"ready");assert.equal(r.rows.length,1);assert.equal(r.ctx.ownOnly,true);
  assert.ok(!asked.some(u=>u.includes("/transport/board")),"the board is not asked");
  setViewerAccess({"read.transport":"available"});await TRANSPORT.trequest.read();
  assert.ok(asked.some(u=>u.includes("/transport/board")),"the transport desk still reads it");
 }finally{setViewerAccess(null);globalThis.fetch=before;delete globalThis.window;}
});

test("one insurance officer can send a claim and chase the payer; the finance manager is offered no step the service would refuse",async()=>{
 const {featureStatuses}=await import("../apps/web/lib/app-shell/module-status.mjs");
 const can=permissions=>featureStatuses({insurance:{ok:true,permissions}});
 const finance=can(["m20:read","m20:settle","m20:auth_record"]),officer=can(["m20:read","m20:auth_request","m20:claim_submit","m20:adjudicate"]);
 for(const right of ["claimSend","claimAnswer"]){assert.equal(finance["read."+right],"role",right);assert.notEqual(officer["read."+right],"role",right);}
 // Writing, checking, approving and correcting a claim, and the steps of an appeal, wait for the officer.
 for(const [screen,may] of [["claims","claimSend"],["submissions","claimAnswer"],["appeals","claimSend"]]){
  const w=INSURANCE[screen].waits;
  assert.deepEqual([w.may,w.steps,w.create,w.who.en],[may,["a0","a1","a2"],true,"Waiting for the insurance officer"],screen);
 }
 assert.deepEqual(INSURANCE.tracking.waits.steps,["a1"],"chasing the payer is not kept for the finance manager");
 // The setting on the page is the claim's own one, and the service and the database know it.
 const at=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 assert.match(at("apps/web/components/drawn-support/register/settings-17.ts"),/two:regIO\(insRead,insWrite,"claim_second_person_required","bool"\)/);
 const sql=at("services/insurance-core/db/migration/V1300__m20_one_officer_and_the_chase.sql");
 assert.match(sql,/self_approved boolean\s+GENERATED ALWAYS AS \(second_person AND/);assert.match(sql,/SET permission='m20:auth_request' WHERE screen='tracking' AND step='a0'/);
 assert.match(sql,/register_transitions FORCE ROW LEVEL SECURITY;\r?\nCOMMIT;/);
 const setting=JSON.parse(at("registers/facility-settings.d/drawn-registers-17.json")).find(s=>s.key==="claim_second_person_required");
 assert.equal(setting.default,false);assert.equal(setting.approval,"two-person");
});

test("a claim one person approved alone says so in its history",async()=>{
 const by="44444444-4444-4444-8444-444444444444";
 answers={["/api/insurance/proxy/register-steps/"+CLM]:[{step:"a1",from_status:"PENDING",to_status:"OK",actor_id:by,second_person:true,self_approved:true,occurred_at:"2026-12-25T10:00:00Z"},
  {step:"a1",from_status:"PENDING",to_status:"OK",actor_id:by,second_person:true,self_approved:false,occurred_at:"2026-12-25T11:00:00Z"}]};
 const claims=[{...request,id:CLM,screen:"claims",status:"PENDING"}],settings=value=>({settings:[{key:"claim_second_person_required",value}]});
 answers={...answers,"/api/insurance/proxy/registers/claims":claims,"/api/insurance/proxy/register-settings":settings(false)};
 assert.equal((await INSURANCE.claims.read()).rows.find(x=>x.key===CLM).onePerson,true,"the form does not ask for another person");
 answers["/api/insurance/proxy/register-settings"]=settings(true);
 assert.ok(!(await INSURANCE.claims.read()).rows.find(x=>x.key===CLM).onePerson);
 const d=await INSURANCE.claims.detail(row({...request,id:CLM,screen:"claims"}));
 assert.match(d.log[0].what.en,/\(no second person\)$/);assert.match(d.log[0].what.fr,/\(sans seconde personne\)$/);assert.doesNotMatch(d.log[1].what.en,/second person/);
});

test("a trip that arrived shows its arrival and its receiver in the columns, not only in the history",async()=>{
 const {withArrival}=await import("../apps/web/components/drawn-support/register/connect-transport.ts");
 const at="2026-12-25T18:51:00Z",row_=raw=>({id:"x",key:"x",st:"DONE",raw,log:[],v:{f0:"A",f1:"19:40",f2:"",f3:"",f4:"Regional hospital"}});
 const rows=[row_({screen:"trips",arrived_at:at,handover_note:"Received by / Reçu par : Nurse B, 15:10"}),row_({screen:"trips",arrived_at:null,handover_note:null}),row_({screen:"assign"})];
 const r=await withArrival({read:async()=>({phase:"ready",rows})},ms=>new Date(ms).toISOString().slice(11,16)).read();
 assert.equal(r.rows[0].v.f2,"18:51");assert.equal(r.rows[0].v.f4,"Nurse B, 15:10");
 assert.deepEqual([r.rows[1].v.f2,r.rows[1].v.f4,r.rows[2].v.f4],["","Regional hospital","Regional hospital"]);
});

test("the dispatcher who escalates a delay can resolve it; a second person is a hospital setting, off by default",()=>{
 const at=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8"),J="services/operations-core/src/main/java/org/medicuria/operations/",key="escalated_delay_second_person";
 const setting=JSON.parse(at("registers/facility-settings.d/drawn-registers-17.json")).find(s=>s.key===key);
 assert.deepEqual([setting?.module,setting?.default,setting?.approval],["M25",0,"two-person"]);
 const java=at(J+"FacilitySettings.java"),service=at(J+"TransportRegisterService.java");
 assert.match(java.slice(java.indexOf('"'+key+'"')),/^[^;]*?",0,0,1\)/);assert.ok(java.includes('"M25/'+key+'"'),"a change of the setting is decided by two people");
 // Only an escalated delay follows it; the value in force is stamped on the step, where the database checks it.
 assert.match(service,/boolean escalated="exceptions"\.equals\(sc\)&&"a1"\.equals\(r\.step\(\)\)&&"ALERT"\.equals\(from\);/);
 assert.match(service,/AS self_approved/);
 const page=at("apps/web/components/drawn-support/register/RegisterPages.tsx");
 assert.match(at("apps/web/components/drawn-support/register/settings-17.ts"),/esc:opsIO\("M25","escalated_delay_second_person"\)/);
 assert.match(page,/k:"esc",type:"toggle"/);assert.match(page,/SETTINGS_TOGGLE=new Set\(\[[^\]]*"esc"/);
});

test("the write-off of an appeal and the approval of a trip cost ask for another person only while the hospital does",async()=>{
 const S="/api/insurance/proxy/register-settings",O="/api/operations/proxy/M25/facility-settings",claim={...request,id:CLM,screen:"appeals",status:"PENDING"};
 const appeal=async()=>(await INSURANCE.appeals.read()).rows.find(x=>x.key===CLM).onePerson,cost=async()=>(await TRANSPORT.tripcost.read()).rows[0].onePerson;
 answers={"/api/insurance/proxy/registers/appeals":[claim],costs:[{costId:TRP,tripId:TRP,decision:"PENDING"}]};
 assert.ok(!await appeal(),"not read: the words stay");assert.ok(!await cost(),"not read: the words stay");
 answers[S]={settings:[{key:"register_single_person_allowed",value:true}]};answers[O]={settings:[{key:"trip_cost_needs_second_person",value:0}]};
 assert.equal(await appeal(),true);assert.equal(await cost(),true);
 answers[S]={settings:[{key:"register_single_person_allowed",value:false}]};answers[O]={settings:[{key:"trip_cost_needs_second_person",value:1}]};
 assert.ok(!await appeal());assert.ok(!await cost());
});

test("the claim page names a second person for the insurer's answer and the write-off only when the hospital asks for one, in both languages",()=>{
 const at=p=>readFileSync(new URL("../apps/web/components/billing-and-cashier/cx/"+p,import.meta.url),"utf8"),page=at("Insurance.tsx"),words=at("words.ts");
 for(const key of ["claim_payment_answer_second_person","claim_write_off_second_person"])assert.ok(page.includes('second("'+key+'")'),key);
 assert.match(page,/asked\?\.own_decision_allowed===true\?/);
 for(const x of [...page.matchAll(/two(?:Answer|WriteOff)===(?:true|false)\?("[^"]+")/g),...page.matchAll(/:("[^"]+unless your hospital lets one person do both\.")/g)])assert.ok(words.includes(x[1]+":"),x[1]);
});
test("a read as long as its limit is marked as cut, also when only some of its rows stand in the register",async()=>{
 const {INSURANCE}=await import("../apps/web/components/drawn-support/register/connect-insurance.ts"),kept=globalThis.fetch;
 const claims=n=>Array.from({length:n},(_,i)=>({id:String(i).padStart(8,"0")+"-1111-4111-8111-111111111111",status:i%3?"SUBMITTED":"DRAFT",total_minor:1}));
 try{
  for(const [n,cut] of [[100,true],[99,false]]){
   globalThis.fetch=async url=>/\/claims(\?|$)/.test(String(url))&&!/registers/.test(String(url))?Response.json(claims(n)):Response.json([]);
   const r=await INSURANCE.submissions.read();assert.equal(r.phase,"ready");assert.ok(r.rows.length&&r.rows.length<n);assert.equal(!!r.cut,cut);
  }
 }finally{globalThis.fetch=kept;}
 const trips=n=>Array.from({length:n},(_,i)=>({trip_id:String(i),status:i%2?"DISPATCHED":"REQUESTED"}));
 for(const [n,cut] of [[50,true],[49,false]]){
  answers={board:{trips:trips(n),vehicles:[]},"registers/trips":[],"registers/assign":[]};
  assert.equal(!!(await TRANSPORT.trips.read()).cut,cut);
 }
});
