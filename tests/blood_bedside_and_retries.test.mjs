/**
 * Blood bank forms against a small answer table: letters typed small are not another bag, a wrong bag is still recorded, a retry repeats the same
 * command, a collection always has its bag number. Needs no database, browser or running service.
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
const {BLOOD}=await import("../apps/web/components/drawn-support/register/connect-blood.ts");
const {coded}=await import("../apps/web/components/blood-bank/unit-handoff.ts");
const UNIT="11111111-1111-4111-8111-111111111111",OTHER="22222222-2222-4222-8222-222222222222",PATIENT="33333333-3333-4333-8333-333333333333";
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
let units=[],answers={},sent=[],posts=[];
globalThis.fetch=async(url,init)=>{
 const u=new URL(String(url),"https://local.test"),route=u.pathname.replace("/api/blood-bank/proxy/","");
 if(init?.method==="POST"){sent.push({route,body:JSON.parse(init.body)});const a=posts.shift()??200;return Response.json(a===200?{unitId:UNIT,version:9}:{error:"operations_unavailable"},{status:a});}
 if(route==="units"){const want=u.searchParams.get("unitRef");return Response.json(units.filter(x=>!want||x.unitRef.toUpperCase()===want.toUpperCase()));}
 return route in answers?Response.json(answers[route]):Response.json({error:"operations_unavailable"},{status:503});
};
const bag=(o={})=>({unitId:UNIT,unitRef:"BAG-7",state:"ISSUED",version:4,reservation:{patientRef:PATIENT,status:"ISSUED"},...o});
const row=u=>({id:u.unitRef,key:u.unitId,version:u.version,raw:u,v:{}});
const begin=(list,a={},p=[])=>{units=list;answers=a;sent=[];posts=p;};

test("the witness who types the number of this bag in small letters is not recorded as holding another bag",async()=>{
 begin([bag()]);
 assert.equal((await BLOOD.verify.act.a0(row(bag()),{unit:" bag 7 ",patient:PATIENT})).ok,true);
 assert.equal(sent[0].body.scannedUnitRef,"BAG-7");
});
test("the number of another bag is still sent as read, so the service records it and stops",async()=>{
 begin([bag(),bag({unitId:OTHER,unitRef:"BAG-8"})]);
 await BLOOD.verify.act.a0(row(bag()),{unit:"BAG-8",patient:PATIENT});
 assert.equal(sent[0].body.scannedUnitRef,"BAG-8");
 begin([bag(),bag({unitId:OTHER,unitRef:"bag-7"})]);
 await BLOOD.verify.act.a0(row(bag()),{unit:"bag-7",patient:PATIENT});
 assert.equal(sent[0].body.scannedUnitRef,"bag-7","two bags that differ only by letter size are never taken for each other");
});
test("the first check sends the number of the bag that was found",async()=>{
 begin([bag()]);
 await BLOOD.verify.create({f0:PATIENT,f1:"bag-7"});
 assert.equal(sent[0].body.scannedUnitRef,"BAG-7");
});
test("a reaction whose answer was lost is sent again as the same command",async()=>{
 const u=bag({state:"ADMINISTERED"});begin([u],{},[503,200]);
 assert.equal((await BLOOD.monitor.act.a2(row(u),{why:"Fever"})).ok,false);
 await new Promise(r=>setTimeout(r,5));
 assert.equal((await BLOOD.monitor.act.a2(row(u),{why:"Fever"})).ok,true);
 assert.deepEqual(sent[1].body,sent[0].body);
});
test("a transfusion that started without its observations gets them on the second press and does not start twice",async()=>{
 const input={f0:PATIENT,f1:"BAG-7",f2:"14:30",f3:"BP 120/80"},note="Start 14:30 · BP 120/80",running=bag({state:"ADMINISTERED",version:7,reservation:{patientRef:PATIENT,status:"ADMINISTERED"}});
 begin([running],{["transfusion/"+UNIT]:[{kind:"START",observationCode:null}]});
 assert.equal((await BLOOD.monitor.create(input)).ok,true);
 assert.deepEqual(sent.map(x=>x.body.action),["RECORD_OBSERVATION"]);assert.equal(sent[0].body.note,note);
 begin([running],{["transfusion/"+UNIT]:[{kind:"START"},{kind:"OBSERVATION",observationCode:"PRE_TRANSFUSION",note}]});
 assert.equal((await BLOOD.monitor.create(input)).ok,true);assert.equal(sent.length,0);
 begin([bag()]);await BLOOD.monitor.create(input);
 assert.deepEqual(sent.map(x=>x.body.action),["ADMINISTER","RECORD_OBSERVATION"]);
});
test("the group of one sample is written once, and again when it is another group, another sample or no longer valid",async()=>{
 const input={f0:PATIENT,f1:"S1",f2:"O+",f3:"BAG-7",f4:"Compatible",f5:"2099-01-02"};
 const g=o=>({kind:"GROUPING",patientRef:PATIENT,sampleRef:"S1",groupCode:"O+",status:"RECORDED",validUntil:"2099-02-01T00:00:00Z",...o});
 const kinds=async list=>{begin([bag({state:"AVAILABLE"})],{"lab-results":list});await BLOOD.compat.create(input);return sent.map(x=>x.body.kind);};
 assert.deepEqual(await kinds([g()]),["CROSSMATCH"]);
 for(const o of [{status:"REJECTED"},{status:"REVOKED"},{groupCode:"A+"},{sampleRef:"S2"},{patientRef:OTHER},{validUntil:"2020-01-01T00:00:00Z"}])
  assert.deepEqual(await kinds([g(o)]),["GROUPING","CROSSMATCH"],JSON.stringify(o));
});
test("a donor registered without a bag number is asked for it at the collection",async()=>{
 const donor=f6=>({key:OTHER,version:2,v:{f6}});
 assert.deepEqual(BLOOD.donors.actFields(donor(""),"a1").map(f=>[f.k,f.r]),[["bag",true]]);
 assert.deepEqual(BLOOD.donors.actFields(donor("B1"),"a1"),[]);assert.deepEqual(BLOOD.donors.actFields(donor(""),"a0"),[]);
 begin([]);await BLOOD.donors.act.a1(donor(""),{bag:"Bag 12"});
 assert.equal(sent[0].body.bagRef,"Bag-12");assert.equal(sent[0].body.action,"COLLECT");
});
test("short texts become codes the service accepts",()=>{
 assert.equal(coded(" Box 4 "),"Box-4");assert.equal(coded("Poche cassée"),"Poche-cassee");assert.equal(coded(""),"");
});
test("a reserved bag can be cross-matched for the patient it is kept for",()=>{
 const src=readFileSync(new URL("../apps/web/components/blood-bank/BloodBankWorkbench.tsx",import.meta.url),"utf8");
 assert.match(src,/xmPatient=sel\?\.state==="RESERVED"\?res\?\.patientRef/);
 assert.match(src,/\["AVAILABLE","RESERVED"\]\.includes\(sel\.state\)&&<form[^>]*recordCrossmatch|recordCrossmatch\(\);\}\}>/);
 assert.match(src,/scannedUnitRef:bagRead\(\)/);
});
test("a saved specialty assessment leaves an empty form, so a second press is not a second session",()=>{
 const src=readFileSync(new URL("../apps/web/components/specialty/SpecialtyWorkbench.tsx",import.meta.url),"utf8");
 assert.match(src,/void run\("assess\/"\+detail\.id,[^\n]*setF\(s=>\(\{\.\.\.s,kind:"",content:"",supersedes:""\}\)\)\)/);
});
