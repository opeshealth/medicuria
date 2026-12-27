/**
 * The registers of drawing 17 offer a step only where it can be done: an incoming referral is accepted where it stands, a record of the service
 * itself shows no step the service would always refuse, and a job without the right sees no button. A record also shows what followed it.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
const dir="../apps/web/components/drawn-support/register/";
const {REFERRALS}=await import(dir+"connect-referrals.ts"),{INSURANCE}=await import(dir+"connect-insurance.ts"),{TRANSPORT}=await import(dir+"connect-transport.ts");
const {withFollowers}=await import(dir+"followed-by.ts"),{specOf}=await import(dir+"spec-lookup.ts");
const row=raw=>({id:"11111111",key:"11111111-1111-4111-8111-111111111111",st:"PENDING",v:{},raw});
const RECEIVED=row({direction:"RECEIVED"}),OWN=row({status:"SENT"}),CASE=row({source:"REGISTER"});

test("an incoming referral is accepted and refused where it stands; an own referral waiting for its answer offers neither",()=>{
 const a=REFERRALS.raccept;
 assert.deepEqual(a.actFields(RECEIVED,"a0").map(f=>[f.l.en,f.r]),[["Receiving person",true],["Bed or slot",true],["Expected on",true],["At",true]]);
 assert.deepEqual([a.actFields(CASE,"a0").length,a.actFields(RECEIVED,"a1").length],[0,0]);
 for(const s of ["a0","a1"])assert.deepEqual([a.offers(RECEIVED,s),a.offers(CASE,s),a.offers(OWN,s)],[true,true,false],s);
 assert.deepEqual([REFERRALS.rworklist.offers(RECEIVED,"a0"),REFERRALS.rworklist.offers(RECEIVED,"a1"),REFERRALS.rworklist.offers(CASE,"a1")],[true,false,true]);
});
test("a record of the service itself offers only the steps the service has for it",()=>{
 assert.deepEqual(["a0","a1","a2"].map(s=>REFERRALS.rprep.offers(OWN,s)),[true,true,false]);
 assert.equal(REFERRALS.rhandover.offers(OWN,"a0"),false);
 assert.equal(INSURANCE.eligibility.offers(row({}),"a0"),false);
 assert.deepEqual([INSURANCE.preauth.offers(row({}),"a0"),INSURANCE.preauth.offers(CASE,"a2")],[true,true]);
});
test("a job without the right is offered no step of a referral or a cover",()=>{
 const of=(service,permissions)=>featureStatuses({[service]:{ok:true,permissions}});
 const clerk=of("referrals",["m16:read"]),reader=of("insurance",["m20:read"]),doctor=of("referrals",["m16:read","m16:create","m16:send","m16:receiving_review","m16:attend"]);
 const names=c=>[c.may?.create,...Object.values(c.may?.act??{})].filter(Boolean);
 for(const [id,c] of Object.entries(REFERRALS)){
  assert.deepEqual(Object.keys(c.may.act),specOf(id).screen.acts.map(a=>a.id),id+": every step says its right");
  for(const n of names(c))assert.equal(clerk["read."+n],"role",id+" "+n);
 }
 for(const id of ["payers","eligibility","preauth","tracking"])for(const n of names(INSURANCE[id]))assert.equal(reader["read."+n],"role",id+" "+n);
 assert.notEqual(doctor["read.referralSign"],"role","whoever writes and sends a form may sign it");
 assert.equal(doctor["read.referralTransfer"],"role");
});
test("a record shows what followed it, and nothing when nothing did",async()=>{
 const asked=[],io={list:async s=>{asked.push(s);return s==="submissions"?{ok:true,data:[{id:"22222222-2222-4222-8222-222222222222",source_case:CASE.key,status:"SENT",fields:{f2:"2026-12-27"},created_at:"2026-12-27"},
  {id:"33333333-3333-4333-8333-333333333333",source_case:"other",status:"SENT",fields:{}}]}:s==="appeals"?{ok:true,data:[]}:{ok:false,error:"x",status:s==="trips"?403:503};}};
 const of=async screens=>(await withFollowers({detail:async()=>({log:[]})},screens,io).detail(CASE)).related;
 const [sent,...rest]=await of(["submissions","appeals"]);
 assert.equal(rest.length,0);assert.deepEqual(sent.rows.map(r=>r.ref),["22222222"]);assert.equal(sent.rows[0].cells[1],"27/12/2026");
 assert.equal(sent.columns.length,sent.rows[0].cells.length);
 assert.deepEqual(await of(["trips"]),[],"a register this job may not read is no fault");
 assert.equal((await of(["raccept"]))[0].rows,null,"a failed read is said, never shown as empty");
 asked.length=0;assert.deepEqual(await withFollowers({},["trips"],io).detail(OWN),{});assert.equal(asked.length,0);
 for(const c of [TRANSPORT.trequest,TRANSPORT.assign,INSURANCE.claims,INSURANCE.preauth,REFERRALS.rprep])assert.equal(typeof c.detail,"function");
});
test("accepting tells the other hospital who receives the patient, where and when, and a second press after a lost reply is the same command",async()=>{
 const {seedFacilityClock}=await import("../apps/web/lib/facility-profile.ts");
 seedFacilityClock({timeZone:"Africa/Douala",values:{dateFormat:"DMY",timeFormat:"24"}});
 const kept=new Map(),storage={getItem:k=>kept.get(k)??null,setItem:(k,v)=>{kept.set(k,String(v));}},sent=[];
 globalThis.window??=globalThis;Object.defineProperty(globalThis,"localStorage",{value:storage,configurable:true});
 if(!globalThis.navigator?.locks)Object.defineProperty(globalThis,"navigator",{value:{onLine:true,locks:{request:(_k,work)=>work()}},configurable:true});
 let lost=true;
 globalThis.fetch=async(url,init)=>{
  if(init?.method!=="POST")return new Response(JSON.stringify({items:[]}),{headers:{"X-Referral-Scope":"a".repeat(64)}});
  sent.push({url:String(url),key:init.headers["Idempotency-Key"],body:JSON.parse(init.body)});
  if(lost){lost=false;throw new Error("lost");}
  return new Response(JSON.stringify({kind:"ACCEPTED"}),{status:201});
 };
 const press=()=>REFERRALS.raccept.act.a0(RECEIVED,{person:"Dr on duty",place:"Bed 4",day:"2030-01-02",time:"09:30",ok:true},null);
 assert.equal((await press()).ok,false);assert.deepEqual(await press(),{ok:true});
 assert.equal(sent.length,2);assert.equal(sent[0].key,sent[1].key);
 assert.match(sent[0].url,/notice\/11111111-1111/);
 assert.deepEqual(sent[1].body,{kind:"ACCEPTED",appointmentAt:"2030-01-02T08:30:00.000Z",message:"Dr on duty · Bed 4"});
 assert.equal((await REFERRALS.raccept.act.a0(OWN,{},null)).error,"use_working_screen");
});
