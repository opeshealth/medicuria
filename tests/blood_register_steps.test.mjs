/**
 * Blood bank registers: every step shown on a line does something, and only the steps the state of the bag allows are shown. Runs the connector against a
 * small answer table; needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {existsSync,readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
const {BLOOD}=await import("../apps/web/components/drawn-support/register/connect-blood.ts");
const {SPEC16}=await import("../apps/web/components/drawn-support/register/spec16.ts");
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const UNIT=id(1),PATIENT=id(3),REQ=id(4),NURSE=id(5),SOON="2099-01-02T00:00:00Z";
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
let get={},sent=[],refuse={};
globalThis.fetch=async(url,init)=>{
 const u=new URL(String(url),"https://local.test"),route=u.pathname.replace("/api/blood-bank/proxy/","");
 if(init?.method==="POST"&&!route.startsWith("/")){
  const body=JSON.parse(init.body);sent.push({route,body});
  const no=refuse[body.action];if(no)return Response.json({error:no},{status:409});
  return Response.json({...bag(),state:body.action==="RESERVE"?"RESERVED":"X",version:(body.expectedVersion??0)+1,reservation:{patientRef:PATIENT,status:"ACTIVE"}});
 }
 if(route==="units"){const want=u.searchParams.get("unitRef");return Response.json((get.units??[]).filter(x=>!want||x.unitRef.toUpperCase()===want.toUpperCase()));}
 return route in get?Response.json(get[route]):Response.json({error:"operations_unavailable"},{status:503});
};
const bag=(o={})=>({unitId:UNIT,unitRef:"BAG-7",productCode:"PACKED_RED_CELLS",groupCode:"O+",state:"AVAILABLE",version:4,expiresAt:SOON,reservation:null,...o});
const row=u=>({id:u.unitRef,key:u.unitId,version:u.version,raw:u,v:{}});
const rules=[{kind:"STORAGE",label:"FRIDGE-1"},{kind:"SCREENING",label:"PACKED_RED_CELLS · HIV = NEGATIVE"},{kind:"SCREENING",label:"PACKED_RED_CELLS · HCV = NON_REACTIVE"},{kind:"SCREENING",label:"PLASMA · HIV = NEGATIVE"}];
const begin=(a={},no={})=>{get=a;refuse=no;sent=[];};
const lab=(o={})=>({resultId:id(6),kind:"CROSSMATCH",patientRef:PATIENT,groupCode:null,unitId:UNIT,unitRef:"BAG-7",resultCode:"COMPATIBLE",sampleRef:"S1",validUntil:SOON,recordedAt:"2026-12-25T09:00:00Z",status:"RECORDED",version:1,...o});
const ask=(o={})=>({requestId:REQ,patientRef:PATIENT,product:"PACKED_RED_CELLS",units:1,urgency:"ROUTINE",indication:"x",status:"ACKNOWLEDGED",version:2,createdAt:"2026-12-25T08:00:00Z",...o});

test("every step drawn on a line that the page can show is connected; the one exception is said here",()=>{
 // verify a1: a mismatch is recorded by the witness, who sends the numbers as read; reactions a0: a reported reaction is already under investigation.
 const open=["verify a1","reactions a0","discards a0"];
 for(const s of SPEC16.screens.filter(x=>x.id in BLOOD))for(const a of s.acts)if(!open.includes(s.id+" "+a.id))assert.equal(typeof BLOOD[s.id].act?.[a.id],"function",s.id+" "+a.id);
});
test("a bag offers only what the service allows from its state",()=>{
 const may=state=>["a0","a1","a2"].filter(x=>BLOOD.units.offers(row(bag({state})),x)).join();
 assert.deepEqual(["AVAILABLE","RESERVED","ISSUED","RETURNED","QUARANTINED","RECEIVED"].map(may),["a0,a2","","","a1,a2","a2","a2"]);
});
test("hold and discard send the reason as the code the service keeps; without a reason nothing is sent",async()=>{
 begin();await BLOOD.units.act.a0(row(bag()),{why:"Poche percée, 2 cm"});await BLOOD.units.act.a2(row(bag()),{why:"Broken"});
 assert.deepEqual(sent.map(x=>[x.body.action,x.body.reasonCode]),[["QUARANTINE","Poche-percee-2-cm"],["DISCARD","Broken"]]);
 begin();assert.equal((await BLOOD.units.act.a0(row(bag()),{why:" ?! "})).error,"reason_required");assert.equal(sent.length,0);
});
test("the screening form asks each test of the hospital's rule for that product, and never answers it",async()=>{
 const f=BLOOD.intake.actFields(row(bag({state:"RECEIVED"})),"a0",{rules});
 assert.deepEqual(f.map(x=>[x.k,x.r,x.o.map(y=>y.v)]),[["test:HIV",true,["NEGATIVE","POSITIVE"]],["test:HCV",true,["NON_REACTIVE","REACTIVE"]]]);
 begin();await BLOOD.intake.act.a0(row(bag({state:"RECEIVED"})),{"test:HIV":"NEGATIVE","test:HCV":"REACTIVE"},{rules});
 assert.deepEqual(sent[0].body.results,[{testCode:"HIV",resultCode:"NEGATIVE"},{testCode:"HCV",resultCode:"REACTIVE"}]);
 begin();assert.equal((await BLOOD.intake.act.a0(row(bag()),{},{rules:[]})).error,"screening_policy_not_configured");assert.equal(sent.length,0);
});
test("a test the hospital added is asked too, and the page says when no screening rule names it",async()=>{
 const required=[{code:"HIV",en:"HIV",fr:"VIH"},{code:"MALARIA",en:"Malaria",fr:"Paludisme"},{code:"HTLV",en:"HTLV test",fr:"Test HTLV"}],bagIn=row(bag({state:"RECEIVED"}));
 const f=BLOOD.intake.actFields(bagIn,"a0",{rules,required});
 assert.deepEqual(f.map(x=>x.k),["test:HIV","test:HCV","test:MALARIA","test:HTLV"]);
 assert.deepEqual(f[2].o.map(x=>x.v),["NEGATIVE","POSITIVE"]);assert.equal(f[3].l.fr,"Test HTLV");
 begin();await BLOOD.intake.act.a0(bagIn,{"test:HIV":"NEGATIVE","test:HCV":"NON_REACTIVE","test:MALARIA":"POSITIVE","test:HTLV":"NEGATIVE"},{rules,required});
 assert.deepEqual(sent[0].body.results.at(-2),{testCode:"MALARIA",resultCode:"POSITIVE"});assert.equal(sent[0].body.results.length,4);
 // A product without any rule still needs its rules first.
 assert.deepEqual(BLOOD.intake.actFields(row(bag({productCode:"PLATELETS"})),"a0",{rules,required}),[]);
 const all=[...rules,{kind:"COMPATIBILITY",label:"x"}],answer={products:[],maxUnits:20,sampleValidityDays:3,sampleAfterValidity:"WARN",screeningTests:required};
 begin({units:[],donors:[],"policy-rows":all,"request-options":answer});const r=await BLOOD.intake.read();
 assert.equal(r.phase,"ready");assert.match(r.warn.en,/Malaria \(Red cells, Plasma\); HTLV test/);assert.match(r.warn.fr,/Paludisme \(globules rouges, plasma\)/);
});
test("the approved places are offered; the only one is written already, also for a donor's bag",async()=>{
 begin({units:[],donors:[{donorId:id(7),bagRef:"D-1",updatedAt:"2026-12-25T08:00:00Z"}],"policy-rows":rules});
 const r=await BLOOD.intake.read();
 assert.deepEqual(r.ctx.start,{f4:"FRIDGE-1"});assert.deepEqual(r.ctx.choices.f4.list.map(x=>x.v),["FRIDGE-1"]);assert.equal("f4" in r.ctx.fill[id(7)],false);
});
test("an open request waits first on the cross-match page and opens the form with its patient; an answered one does not",async()=>{
 begin({"lab-results":[],units:[bag()],requests:[ask()]});
 let r=await BLOOD.compat.read();
 assert.deepEqual([r.rows[0].st,r.rows[0].patientRef,Object.values(r.ctx.fill[REQ])],["NEW",PATIENT,[PATIENT]]);
 assert.deepEqual(r.ctx.choices.f3.list.map(x=>x.v),["BAG-7"]);
 begin({"lab-results":[lab()],units:[bag()],requests:[ask()]});
 r=await BLOOD.compat.read();assert.deepEqual(r.rows.map(x=>x.st),["PENDING"]);
});
test("the second check keeps the bag for the patient's request; a refusal to keep it never undoes the check",async()=>{
 const ok={"lab-results":[lab({status:"VERIFIED"})],["unit/"+UNIT]:bag(),requests:[ask()]};
 begin(ok);assert.equal((await BLOOD.compat.act.a0({key:id(6),version:1,raw:lab()},{answer:"RIGHT"})).ok,true);
 assert.deepEqual(sent.map(x=>x.body.decision??[x.body.action,x.body.patientRef,x.body.requestRef]),["VERIFY",["RESERVE",PATIENT,REQ]]);
 begin(ok,{RESERVE:"patient_grouping_evidence_required"});assert.equal((await BLOOD.compat.act.a0({key:id(6),version:1,raw:lab()},{answer:"RIGHT"})).ok,true);
 begin({...ok,requests:[ask({status:"ISSUED"})]});await BLOOD.compat.act.a0({key:id(6),version:1,raw:lab()},{answer:"RIGHT"});
 assert.equal(sent.length,1,"a request that has its bag gets no second one by itself");
 begin(ok);await BLOOD.compat.act.a0({key:id(6),version:1,raw:lab()},{answer:"WRONG",note:"other sample"});assert.equal(sent.length,1);
});
test("handing over compares the bag and the patient, keeps a free bag first, and stops on another bag or another patient",async()=>{
 const a={"custody-receivers":[{receiverId:NURSE}],requests:[ask()]},input={bag:"bag-7",patient:PATIENT,carrier:NURSE,box:"Box 4"};
 begin({...a,units:[bag({state:"RESERVED",reservation:{patientRef:PATIENT,status:"ACTIVE"}})]});
 assert.equal((await BLOOD.issue.act.a0(row(bag()),input)).ok,true);assert.deepEqual([sent[0].body.action,sent[0].body.receiverId,sent[0].body.transportRef],["ISSUE",NURSE,"Box-4"]);
 begin({...a,units:[bag()]});await BLOOD.issue.act.a0(row(bag()),input);assert.deepEqual(sent.map(x=>[x.body.action,x.body.expectedVersion]),[["RESERVE",4],["ISSUE",5]]);
 begin({...a,units:[bag()]},{RESERVE:"crossmatch_evidence_required"});assert.equal((await BLOOD.issue.act.a0(row(bag()),input)).error,"crossmatch_evidence_required");assert.equal(sent.length,1);
 begin({...a,units:[bag({unitId:id(8),unitRef:"BAG-8"})]});assert.equal((await BLOOD.issue.act.a0(row(bag()),{...input,bag:"BAG-8"})).error,"bag_is_not_this_one");assert.equal(sent.length,0);
 begin({...a,units:[bag({state:"RESERVED",reservation:{patientRef:id(9),status:"ACTIVE"}})]});assert.equal((await BLOOD.issue.act.a0(row(bag()),input)).error,"patient_does_not_match_reservation");assert.equal(sent.length,0);
});
test("return, decision on the return and conclusion of a reaction are saved from the line",async()=>{
 begin();await BLOOD.issue.act.a2(row(bag({state:"ISSUED"})),{why:"Seal intact"});
 await BLOOD.issue.act.a3(row(bag({state:"RETURNED"})),{found:"Cold",decision:"AVAILABLE",place:"FRIDGE-1"});await BLOOD.issue.act.a3(row(bag({state:"RETURNED"})),{found:"Warm",decision:"DISCARD"});
 await BLOOD.reactions.act.a1({raw:{unitId:UNIT,version:9}},{imputability:"POSSIBLE",category:"",severity:"",why:"Fever only"});
 assert.deepEqual(sent.map(x=>x.body.action),["RETURN","RETURN_REVIEW","RETURN_REVIEW","REVIEW_REACTION"]);
 assert.equal(sent[1].body.storageCode,"FRIDGE-1");assert.equal("storageCode" in sent[2].body,false);
 assert.deepEqual(sent[3].body.review,{imputability:"POSSIBLE",category:null,severity:null,note:"Fever only"});
 begin();assert.equal((await BLOOD.issue.act.a3(row(bag()),{found:"Cold",decision:"AVAILABLE",place:""})).error,"storage_not_approved");assert.equal(sent.length,0);
});
test("the page hides a step the state does not allow and starts the form with the patient of the line",()=>{
 const app=readFileSync(new URL("../apps/web/components/drawn-support/register/RegisterApp.tsx",import.meta.url),"utf8");
 assert.match(app,/conn\?\.offers\?\.\(x,a\.id\)!==false/);assert.match(app,/dialog\.fill\?\.\[PATIENT_KEY\]/);
});
test("at the bedside this bag in small letters is this bag, any other number is sent as read; products are said in words",async()=>{
 const {bagAsRead,productWords}=await import("../apps/web/lib/blood-bank/bedside.ts");
 assert.deepEqual([bagAsRead(" bag 7","BAG-7"),bagAsRead("BAG-8","BAG-7"),bagAsRead("bag-70","BAG-7")],["BAG-7","BAG-8","bag-70"]);
 assert.deepEqual([productWords("PACKED_RED_CELLS","en"),productWords("PACKED_RED_CELLS","fr"),productWords("NEW_ONE","fr"),productWords(null,"en")],["Red cells","Globules rouges","NEW ONE",""]);
 const nurse=readFileSync(new URL("../apps/web/components/nursing/NurseTransfusion.tsx",import.meta.url),"utf8");
 assert.match(nurse,/scannedUnitRef:bagRead/);assert.match(nurse,/observationCode:"OBSERVATION",note:obsCode\.trim\(\)/);
});
test("the blood bank may not search patients: the number on the request is compared with the patient the bag is kept for, and another number is refused",async()=>{
 const reserved=bag({state:"RESERVED",reservation:{patientRef:PATIENT,status:"ACTIVE"}}),registry=o=>({["/api/registry/proxy/read/"+PATIENT]:{patientId:PATIENT,patientNumber:"SPH-0000118"},"custody-receivers":[{receiverId:NURSE}],...o});
 const input={bag:"BAG-7",patient:"sph 118",carrier:NURSE.slice(0,8),box:"Box 4"};
 begin(registry({units:[reserved]}));
 assert.deepEqual(await BLOOD.issue.act.a0(row(reserved),input),{ok:true});
 assert.deepEqual([sent.length,sent[0].body.action,sent[0].body.receiverId],[1,"ISSUE",NURSE]);
 begin(registry({units:[reserved]}));
 assert.equal((await BLOOD.issue.act.a0(row(reserved),{...input,patient:"SPH-0000119"})).ok,false);assert.equal(sent.length,0);
 // A free bag: only a patient whose request is open can be found this way.
 begin(registry({units:[bag()],requests:[ask()],"lab-results":[lab({status:"VERIFIED"})]}));
 assert.deepEqual(await BLOOD.issue.act.a0(row(bag()),input),{ok:true});assert.deepEqual(sent.map(x=>x.body.action),["RESERVE","ISSUE"]);
 begin(registry({units:[bag()],requests:[ask({status:"FULFILLED"})]}));
 assert.equal((await BLOOD.issue.act.a0(row(bag()),input)).ok,false);assert.equal(sent.length,0);
});
test("a colleague who may only make the second check can release a screened bag; a reject stays with the screening reviewer",()=>{
 const intake=BLOOD.intake;
 assert.deepEqual(intake.rights.act.a1,["m15:second_check","m15:screen_review"]);
 assert.equal(intake.rights.act.a2,"m15:screen_review");assert.equal(intake.rights.act.a0,"m15:intake");
});
test("a bag whose transfusion is finished reads Done in the inventory; one that still runs or has an open reaction does not",async()=>{
 const given=(status,o={})=>bag({state:"ADMINISTERED",reservation:{patientRef:PATIENT,status,...o}});
 const reads=async u=>{begin({units:[u],"policy-rows":rules});return (await BLOOD.units.read()).rows[0].st;};
 assert.equal(await reads(given("COMPLETED")),"DONE");
 assert.equal(await reads(given("ADMINISTERED")),"PROGRESS");
 assert.equal(await reads(given("COMPLETED",{reactionOpen:true})),"PROGRESS");
 assert.equal(await reads(bag({state:"ISSUED",reservation:{patientRef:PATIENT,status:"ISSUED"}})),"PROGRESS");
});
test("the service asks a colleague's release only for the second check, never again for the reviewer's right",()=>{
 const store=readFileSync(new URL("../services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java",import.meta.url),"utf8");
 assert.match(store,/if\(action==Action\.SCREEN_REVIEW\)requireChecker\(a\);else a\.require\(action\.permission\);/);
 assert.match(store,/if\(action==Action\.SCREEN_REVIEW\)BloodWorkflow\.state\(/);
});

// 27 December 2026 (owner: no missing way to the next step, and a page shows everything about its record).
test("the page of a bag shows its screening results, and the second person reads them before releasing it",async()=>{
 const waiting=bag({state:"RECEIVED",screeningResults:1,originRef:"DON-9",collectedAt:"2026-12-25T08:00:00Z"});
 begin({units:[waiting],donors:[],"policy-rows":rules,["screening/"+UNIT]:[{testCode:"HIV",resultCode:"NEGATIVE",recordedBy:NURSE,recordedAt:SOON}],["trace/"+UNIT]:[]});
 const list=await BLOOD.intake.read(),line=list.rows.find(x=>x.key===UNIT);
 assert.equal(line.st,"PENDING");assert.deepEqual(line.facts.map(([k,v])=>[k.en,v.en]),[["HIV","Negative"]]);
 const own=await BLOOD.intake.detail(line);assert.deepEqual(own.extra.map(([k])=>k.en),["Collected on","Came from"],"the results are not written twice");
 for(const id of ["units","discards"]){const d=await BLOOD[id].detail(row(waiting));assert.ok(d.extra.some(([k,v])=>k.en==="HIV"&&v.en==="Negative"),id);assert.deepEqual(d.log,[]);}
 delete get["screening/"+UNIT];
 const lost=await BLOOD.units.detail(row(waiting));assert.ok(lost.extra.some(([,v])=>v.en==="Could not be read"),"a failed read is said");
});
test("a bag whose results do not stand on the release form says to read them first, in both languages",async()=>{
 const waiting=bag({state:"RECEIVED",screeningResults:1});
 begin({units:[waiting],donors:[],"policy-rows":rules});
 const line=(await BLOOD.intake.read()).rows.find(x=>x.key===UNIT);
 assert.equal(line.facts,undefined);assert.match(line.warning.text.en,/^Read the screening results/);assert.match(line.warning.text.fr,/^Lisez les résultats/);
 const many=Array.from({length:41},(_,i)=>bag({unitId:"00000000-0000-4000-8000-"+String(i).padStart(12,"0"),unitRef:"BAG-"+i,state:"RECEIVED",screeningResults:1}));
 begin({units:many,donors:[],"policy-rows":rules,...Object.fromEntries(many.map(u=>["screening/"+u.unitId,[{testCode:"HIV",resultCode:"NEGATIVE",recordedBy:NURSE,recordedAt:SOON}]]))});
 const rows=(await BLOOD.intake.read()).rows;
 assert.equal(rows.filter(x=>x.facts&&!x.warning).length,40);assert.equal(rows.filter(x=>!x.facts&&x.warning).length,1);
 const form=readFileSync(new URL("../apps/web/components/drawn-support/register/RegisterApp.tsx",import.meta.url),"utf8");
 assert.match(form,/step&&row&&<RowWarning row=\{row\}/);
});
test("the page of a request leads to the cross-match still to do and to its bags",async()=>{
 const file=async(o={})=>(await BLOOD.requests.detail({key:REQ,raw:ask(o),v:{}})).related;
 begin({units:[bag({state:"RESERVED",reservation:{patientRef:PATIENT,requestRef:REQ,status:"ACTIVE"}}),bag({unitId:id(7),unitRef:"BAG-8"})],"lab-results":[lab({recordedAt:"2026-12-24T09:00:00Z"})]});
 const [matches,bags]=await file();
 assert.equal(matches.screen,"compat");assert.deepEqual(matches.rows.map(x=>[x.cells[0].en,x.ref]),[["Not done yet",REQ.slice(0,8).toUpperCase()]],"an older cross-match is not this request's");
 assert.deepEqual(bags.rows.map(x=>x.ref),["BAG-7"]);
 get["lab-results"]=[lab()];assert.deepEqual((await file())[0].rows.map(x=>x.ref),[id(6)]);
 get["lab-results"]=[];assert.deepEqual((await file({status:"REFUSED"}))[0].rows,[]);
 delete get["lab-results"];assert.equal((await file())[0].rows,null,"a list that was not read is not empty");
});
test("a request whose bag came back says that a unit is due again, also when it asked for one",async()=>{
 const kept=(n,status,o={})=>bag({unitId:id(n),reservation:{patientRef:PATIENT,requestRef:REQ,status},...o}),mark=async(units,o)=>{begin({units,requests:[ask({status:"ISSUED",...o})]});return (await BLOOD.requests.read()).rows[0].mark?.en;};
 assert.equal(await mark([kept(1,"RETURNED")]),"1 unit due again");
 assert.equal(await mark([kept(1,"RETURNED"),kept(2,"ISSUED")]),undefined,"another bag took its place");
 assert.equal(await mark([kept(1,"COMPLETED")]),undefined);
 assert.equal(await mark([kept(1,"RETURNED"),kept(2,"ISSUED")],{units:3}),"2 units due again");
 begin({requests:[ask({status:"ISSUED"})]});assert.equal((await BLOOD.requests.read()).phase,"ready","bags that could not be read never hide the requests");
});
test("the page of a donor says why he was refused and leads to the bag that was collected",async()=>{
 const donor=(o={})=>({key:id(8),raw:{donorId:id(8),status:"COLLECTED",bagRef:"DON-9",createdAt:"2026-12-25T08:00:00Z",registeredBy:NURSE,bagInUnits:false,...o},v:{}});
 begin({units:[bag({originRef:"DON-9"})]});
 let d=await BLOOD.donors.detail(donor());assert.deepEqual([d.related[0].screen,d.related[0].rows[0].ref],["intake","DON-9"]);assert.equal(d.log[0].what.en,"Donor registered");
 d=await BLOOD.donors.detail(donor({bagInUnits:true}));assert.deepEqual([d.related[0].screen,d.related[0].rows[0].ref],["units","BAG-7"]);
 d=await BLOOD.donors.detail(donor({status:"DEFERRED",deferralReason:"Low haemoglobin"}));assert.deepEqual(d.related,[]);assert.equal(d.extra[0][1],"Low haemoglobin");
});
