/** The page of a record shows what its service already knows, leads to the next step, and offers a new record only to the job that may save one. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
import {existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx","/index.ts"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
const P="a0000000-0000-4000-8000-000000000001",Q="a0000000-0000-4000-8000-000000000002",O="b0000000-0000-4000-8000-000000000001",T="c0000000-0000-4000-8000-000000000001",I="d0000000-0000-4000-8000-000000000001";
let answers={};
globalThis.fetch=async url=>{const path=new URL(String(url),"https://local.test").pathname,key=Object.keys(answers).find(k=>path.endsWith(k));
 return key?Response.json(answers[key]):Response.json({error:"nutrition_unavailable"},{status:503});};
const {CONNS_18}=await import("../apps/web/components/support-clinics/connections-18.ts");
const {lg}=await import("../apps/web/components/support-clinics/register/text.ts");
const {SPEC_18}=await import("../apps/web/components/support-clinics/spec-18.ts");
const {ofBody}=await import("../apps/web/components/drawn-support/register/related.ts");
const {historyLines,historyPaths,hasHistory}=await import("../apps/web/lib/programmes/drawn/history.ts");
const page=items=>({items,page:0,size:100,total:items.length});
const row=id=>({id,state:"ACTIVE",values:{}});

test("a patient's page shows his orders, fasting and meals, and leads to a diet order only when he has none",async()=>{
 const w=(patientRef,orderId)=>({patientRef,patientLabel:"Test "+patientRef.slice(-1),wardCode:"W1",bedCode:"1",orderId,dietCategory:null,texture:null,restrictions:[],excludedAllergens:[],hasException:false,exceptions:[]});
 answers={"/worklist":page([w(P,null),w(Q,O)])};
 await CONNS_18.patients.list({});
 assert.deepEqual(CONNS_18.patients.goTo(row(P)).map(g=>[g.screen,g.about]),[["orders",P]]);
 assert.deepEqual(CONNS_18.patients.goTo(row(Q)),[]);
 answers={["/worklist/"+P]:{orders:[{id:O,status:"APPROVED",dietCategory:"DIABETIC",texture:"NORMAL",updatedAt:"2026-12-26T08:00:00Z"}],fasting:[],meals:[{mealDate:"2026-12-26",mealType:"LUNCH",status:"HELD",holdReason:"FASTING_ACTIVE",dietCategory:"DIABETIC",texture:"NONE"}]}};
 const [orders,fasting,meals]=await CONNS_18.patients.parts(row(P),{});
 assert.deepEqual(orders.table.go,[{screen:"orders",record:O}]);assert.equal(fasting.table.rows.length,0);
 assert.match(lg(meals.table.rows[0][0],"fr"),/Déjeuner/);
 // An order that waits for approval: the service refuses a second one, so none is offered until that one is decided.
 for(const [status,offered] of [["PRESCRIBED",0],["CANCELLED",1]]){
  answers={["/worklist/"+P]:{orders:[{id:O,status,dietCategory:"DIABETIC",texture:"NORMAL",updatedAt:"2026-12-26T08:00:00Z"}]}};
  await CONNS_18.patients.parts(row(P),{});
  assert.equal(CONNS_18.patients.goTo(row(P)).length,offered,status);
 }
 assert.doesNotMatch(meals.table.rows[0].map(v=>lg(v,"fr")).join(" "),/HELD|FASTING|_/,"no code is shown");
 answers={};assert.equal(await CONNS_18.patients.parts(row(P),{}),null,"not read is said, never shown as empty");
});
test("a list of meals shows who eats what and who was left out; a tray shows its steps and leads back from its incident",async()=>{
 answers={["/batches/"+O]:{id:O,plannedBy:"x",preparedBy:null,dispatchApprovedBy:null,portions:{},lines:[{id:"m",patientRef:Q,patientLabel:"Test 2",bedCode:"2",dietCategory:"RENAL",texture:"NORMAL",status:"PLANNED",holdReason:null}],exceptions:[{patientRef:P,codes:["DIET_UNKNOWN"]},{patientRef:Q,codes:["DIET_UNKNOWN"]}]},
  "/worklist":page([{patientRef:P,patientLabel:"Test 1",wardCode:"W1",bedCode:"1"}])};
 const [lines,left]=await CONNS_18.production.parts(row(O),{});
 assert.equal(lines.table.rows[0][0],"Test 2");assert.equal(left.table.rows.length,1);assert.equal(left.table.rows[0][0],"Test 1");
 answers={["/trays/"+T]:{id:T,wardCode:"W1",bedCode:"2",deliveredBy:null,identityMethod:"WRISTBAND_SCAN",incidents:[{id:I,description:"Late",severity:"LOW",status:"OPEN"}],events:[{action:"LOAD",toStatus:"LOADED",actorId:"x",occurredAt:"2026-12-26T08:00:00Z"}]}};
 const parts=await CONNS_18.delivery.parts(row(T),{});
 assert.deepEqual(parts[1].table.go,[{screen:"kincident",record:I}]);
 assert.equal(lg((await CONNS_18.delivery.history(row(T),{}))[0].what,"fr"),"Chargé");
 answers={"/trays":page([]),"/incidents":page([{id:I,trayId:T,description:"Late",severity:"LOW",status:"OPEN",incidentType:"LATE",version:1,createdAt:"2026-12-26T08:00:00Z"}])};
 await CONNS_18.kincident.list({});
 assert.deepEqual(CONNS_18.kincident.goTo(row(I)).map(g=>[g.screen,g.record]),[["delivery",T]]);
});
test("a new record is offered only to a job that holds the right to save it",()=>{
 const rights=JSON.parse(readFileSync(new URL("../apps/workforce-mobile/src/medicuria/jobRights.generated.json",import.meta.url),"utf8")),of=name=>{
  const all=Object.values(rights.jobs??rights),hit=all.filter(j=>Array.isArray(j?.rights)&&name(j.rights));return hit.flatMap(j=>j.rights);};
 const diet=of(r=>r.includes("m26:order_approve")),kitchen=of(r=>r.includes("m26:prep_record"));
 assert.ok(diet.includes("m26:plan_manage")&&!kitchen.includes("m26:plan_manage"));
 assert.ok(kitchen.includes("m26:delivery_record")&&!diet.includes("m26:delivery_record"));
 assert.deepEqual(CONNS_18.production.createJobs,["diet"]);
 assert.ok(CONNS_18.delivery.createJobs.includes("kitchen")&&!CONNS_18.delivery.createJobs.includes("diet"));
 for(const k of ["indicators","schedules","catalogue","history","submissions"])assert.deepEqual(CONNS_18[k].createJobs,["stat"],k);
 for(const [k,c] of Object.entries(CONNS_18))for(const j of c.createJobs??[])assert.ok(SPEC_18.people.some(p=>p.id===j),k+" "+j);
 const src=readFileSync(new URL("../apps/web/components/support-clinics/register/Workspace.tsx",import.meta.url),"utf8");
 assert.match(src,/if\(!scr\.create\|\|!mayMake\)return;/);assert.match(src,/scr\.create&&!looks&&mayMake\?/);
});
test("a sent report opens with its figures, and an episode opens the patient's chart",()=>{
 for(const k of ["submissions","archive"])assert.match(CONNS_18[k].goTo(row(O))[0].href,new RegExp("\\?report="+O+"$"));
 assert.match(CONNS_18.obg.goTo({...row(O),patientRef:P})[0].href,new RegExp("\\?patientId="+P+"$"));
 assert.deepEqual(CONNS_18.obg.goTo(row(O)),[]);
});
test("the page of a body shows its own moves, release and handover, and leaves out what may not be read",()=>{
 const r=(id,raw)=>({id,key:"k-"+id,st:"",v:{},raw,at:null}),ready=rows=>({phase:"ready",rows}),say=()=>({en:"Done",fr:"Fait"}),day=x=>x,body=r("MIN-1",{});
 const reads={MOVE:ready([r("CUS-1",{intakeRef:"MIN-1",fields:{from:"Ward",to:"Bay 1"}}),r("CUS-2",{intakeRef:"MIN-2",fields:{}})]),
  RELEASE:ready([r("REL-1",{intakeRecordId:"k-MIN-1",fields:{claimant:"Marie"}})]),HANDOVER:ready([r("HND-1",{fields:{releaseReference:"rel-1",recipient:"Marie"}}),r("HND-2",{fields:{releaseReference:"REL-9"}})])};
 assert.deepEqual(ofBody(body,reads,say,day).map(l=>[l.screen,l.rows.map(x=>x.ref)]),[["storage",["CUS-1"]],["release",["REL-1"]],["handover",["HND-1"]]]);
 assert.deepEqual(ofBody(body,{...reads,MOVE:{phase:"denied"},RELEASE:{phase:"unavailable"}},say,day).map(l=>[l.screen,l.rows]),[["release",null],["handover",null]]);
});
test("a programme record tells its history from the reading its service gives, in both languages",()=>{
 assert.deepEqual(historyPaths("fever",{id:P}),["registers/fever/"+P]);
 assert.deepEqual(historyPaths("mcase",{id:P,src:"register"}),["registers/mcase/"+P],"a line of the register is not looked for among the cases");
 assert.deepEqual(historyPaths("mcase",{id:P}),["sur/cases/"+P,"drawn/mcase/"+P]);
 assert.deepEqual(historyPaths("mover",{id:"WARD-1"}),[]);assert.deepEqual(historyPaths("credit",{id:P,src:"refund"}),[]);
 assert.equal(hasHistory("complaint",{id:P,raw:{history:[]}}),true);
 const steps={steps:[{step:"a0",toStatus:"DONE",actorId:"u",recordedAt:"2026-12-26T08:00:00Z"},{step:"correct",toStatus:"DONE",reason:"Typing error",recordedAt:"2026-12-26T09:00:00Z"}]};
 const fr=historyLines("fever",{raw:{}},[steps],"fr");
 assert.deepEqual(fr.map(l=>l.what),["Corrigé",fr[1].what]);assert.equal(fr[0].note,"Typing error");assert.doesNotMatch(fr[1].what,/DONE|a0/);
 assert.match(historyLines("mcase",{raw:{}},[{history:[{action:"OPENED",state:"under_review",recordedAt:"2026-12-26T08:00:00Z"}]}],"en")[0].what,/^Case opened - Under review$/);
});
