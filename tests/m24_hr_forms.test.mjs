/** The HR forms send what the service takes: words no longer than it keeps, the address the job may use, hospital time, a valid command key. No server needed. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;try{return next(name+".ts",context);}catch{return next(name+".tsx",context);}}}});
const {actionSpec,createSpec,mayCreate,noteSpec}=await import("../apps/web/components/hr/people/forms.ts");
const {col}=await import("../apps/web/lib/hr/people/model.ts");
const {adoptFacilityProfile,NEUTRAL_PROFILE}=await import("../apps/web/lib/facility-profile.ts").then(async m=>({...m,NEUTRAL_PROFILE:m.NEUTRAL_PROFILE??(await import("../apps/web/lib/facility-profile-values.ts").catch(()=>({}))).NEUTRAL_PROFILE}));
const env=role=>({lang:"en",t:en=>en,role,openForm(){},say(){}});
const KEY="123e4567-e89b-42d3-a456-426614174000",ME="223e4567-e89b-42d3-a456-426614174000",ID="323e4567-e89b-42d3-a456-426614174000";
/** Runs a form with every answer 200 and returns the changes that were sent. */
async function sent(run,answer=()=>({})){
 const out=[],was=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{const u=String(url);
  if(init?.method==="POST")out.push({url:u,key:new Headers(init.headers).get("idempotency-key"),body:JSON.parse(init.body)});
  return new Response(JSON.stringify(answer(u)),{status:200,headers:{"content-type":"application/json"}});};
 try{out.result=await run();}finally{globalThis.fetch=was;}return out;
}
const row=(f={})=>({id:ID,ref:"R1",createdAt:"",status:"SUBMITTED",version:1,f});

test("a note or reason box stops at the 300 characters the service keeps; the text of a register may be longer",()=>{
 const max=(s,k)=>s.fields.find(f=>f.k===k).max??300;
 assert.equal(max(actionSpec(col("leave"),{k:"reject",l:["Refuse","Refuser"],note:1},row(),env("manager"),()=>{}),"note"),300);
 assert.equal(max(createSpec(col("transfers"),env("officer")),"why"),300);
 // the reason of these is sent behind a kind, in the same 300 characters
 assert.ok(max(createSpec(col("exits"),env("officer")),"notes")<=260);assert.ok(max(createSpec(col("assignments"),env("officer")),"reason")<=260);
 assert.equal(max(createSpec(col("discipline"),env("officer")),"facts"),1000);
 assert.equal(max(noteSpec(env("officer"),"R1"),"note"),1000);
 const people="../apps/web/components/hr/people/",src=f=>readFileSync(new URL(people+f,import.meta.url),"utf8");
 assert.match(src("Frame.tsx"),/maxLength=\{f\.max\?\?300\}/);assert.doesNotMatch(src("RecordPage.tsx"),/maxLength=\{1000\}/);
});
test("a register entry is offered to who may write it, or about oneself where the service takes that",()=>{
 assert.equal(mayCreate(col("missions"),false,false),false);
 assert.equal(mayCreate(col("missions"),true,false),true);
 assert.equal(mayCreate(col("missions"),false,true),true);
 assert.equal(mayCreate(col("housing"),true,false),false,"the service takes no housing request from the person");
 assert.equal(mayCreate(col("transfers"),false,false),true,"not a register entry: its own right is checked");
 assert.equal(mayCreate(col("bonds"),false,null),true,"rights not read yet: the service decides");
});
test("in their own file every job sends its own request to the own address",async()=>{
 for(const role of ["payroll","director","head","officer"])for(const k of ["letters","missions"]){
  const out=await sent(()=>createSpec(col(k),env(role),{staffId:ME,own:true}).run({place:"x"},KEY));
  assert.match(out[0].url,/me\/staff-records/,role+k);assert.equal("staffId" in out[0].body,false);
 }
 const type=col("leave").fields.find(f=>f.k==="type").opts[0][0];
 const out=await sent(()=>createSpec(col("leave"),env("director"),{staffId:ME,own:true}).run({type,from:"2027-01-04",to:"2027-01-05"},KEY),()=>({leaveTypes:[{id:ID,code:type}]}));
 assert.match(out[0].url,/me\/leave-requests/);
 const other=await sent(()=>createSpec(col("letters"),env("officer"),{staffId:ME}).run({},KEY));
 assert.doesNotMatch(other[0].url,/me\/staff-records/);assert.equal(other[0].body.staffId,ME);
});
test("a new shift template saves its minimum people with a key the service accepts, the same on a retry",async()=>{
 const go=()=>sent(()=>createSpec(col("shift-templates"),env("head")).run({name:"Night",hours:"19:00-07:00",dept:ME,cover:"2"},KEY),()=>({id:ID}));
 const a=await go(),b=await go();
 assert.equal(a.length,2);assert.match(a[1].key,/^[0-9a-f-]{36}$/);assert.notEqual(a[1].key,a[0].key);assert.equal(a[1].key,b[1].key);
});
test("clock times are hospital time and a night shift ends the next day",async()=>{
 if(NEUTRAL_PROFILE)adoptFacilityProfile({...NEUTRAL_PROFILE,timeZone:"Africa/Douala"});
 const add=v=>sent(()=>createSpec(col("attendance"),env("officer")).run({staff:ME,date:"2026-12-26",...v},KEY));
 let b=(await add({in:"19:00",out:"07:00"}))[0].body;
 assert.deepEqual([b.clockIn,b.clockOut],["2026-12-26T18:00:00.000Z","2026-12-27T06:00:00.000Z"]);
 b=(await add({in:"07:00",out:"15:00"}))[0].body;
 assert.deepEqual([b.clockIn,b.clockOut],["2026-12-26T06:00:00.000Z","2026-12-26T14:00:00.000Z"]);
 assert.equal((await add({in:"25:00"})).length,0,"an impossible time is said, not sent");
 const c=await sent(()=>actionSpec(col("attendance"),{k:"correct",l:["Correct","Corriger"],note:1},row({date:"2026-12-26"}),env("officer"),()=>{}).run({in:"19:00",out:"07:00",note:"badge"},KEY));
 assert.equal(c[0].body.clockOut,"2026-12-27T06:00:00.000Z");
});
