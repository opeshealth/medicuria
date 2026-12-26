/** The HR forms send what the service takes: words no longer than it keeps, the address the job may use, hospital time, a valid command key. No server needed. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;try{return next(name+".ts",context);}catch{return next(name+".tsx",context);}}}});
const {actionSpec,createSpec,mayCreate,noteSpec}=await import("../apps/web/components/hr/people/forms.ts");
const {col,jobChoices}=await import("../apps/web/lib/hr/people/model.ts");
const {shiftHours}=await import("../apps/web/lib/hr/people/source.ts");
const {adoptFacilityProfile}=await import("../apps/web/lib/facility-profile.ts"),{NEUTRAL_PROFILE}=await import("../apps/web/lib/facility-configuration/facility-settings.ts");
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
test("resignation, transfer, overtime, swap and badge about oneself go to the own address, with only what that request needs",async()=>{
 const P="423e4567-e89b-42d3-a456-426614174000",D="523e4567-e89b-42d3-a456-426614174000",S="623e4567-e89b-42d3-a456-426614174000";
 const choices={linked:true,staffId:ME,departments:[{id:D,name:"Ward 2"}],positions:[{id:P,title:"Midwife",departmentId:D}],shifts:[{id:S,startsAt:"2027-02-03T07:00:00Z",endsAt:"2027-02-03T15:00:00Z",templateCode:"DAY"}],colleagues:[{id:ID,givenName:"A",familyName:"B"}]};
 const send=async(k,v)=>{const out=await sent(()=>createSpec(col(k),env("officer"),{own:true,staffId:ME}).run(v,KEY),u=>u.includes("request-choices")?choices:{});assert.equal(out.length,1,k);assert.equal(out[0].key,KEY);return [out[0].url.split("/").slice(-2).join("/"),out[0].body];};
 assert.deepEqual(await send("exits",{date:"2027-03-31",reason:"new job"}),["me/requests",{kind:"RESIGNATION",reason:"new job",workDate:"2027-03-31"}]);
 assert.deepEqual(await send("transfers",{date:"2027-03-31",post:P,reason:"closer"}),["me/requests",{kind:"TRANSFER",reason:"closer",workDate:"2027-03-31",toPositionId:P,toDepartmentId:D}]);
 assert.deepEqual(await send("overtime",{date:"2027-03-01",in:"20:00",out:"01:00",reason:"two emergencies"}),["me/requests",{kind:"OVERTIME",reason:"two emergencies",workDate:"2027-03-01",clockIn:"20:00",clockOut:"01:00"}]);
 assert.deepEqual(await send("id-cards",{reason:"photo changed"}),["me/requests",{kind:"BADGE_NEW",reason:"photo changed"}]);
 const swap=await send("shifts",{shift:S,with:ID,reason:"family event"});assert.match(swap[0],/roster-swaps$/);assert.deepEqual(swap[1],{staffId:ME,shiftId:S,colleagueStaffId:ID,reason:"family event"});
 const short=await sent(()=>createSpec(col("exits"),env("self")).run({date:"2027-03-31",reason:"x"},KEY),()=>choices);assert.equal(short.length,0,"nothing is sent without a reason");
 // the office keeps its own form for somebody else
 assert.ok(createSpec(col("exits"),env("officer")).fields.some(x=>x.k==="staff"));
});
test("a leaving stands on the exits list, never as a suspension: 'Order suspension' would have accepted it (demo, 25 December 2026)",async()=>{
 const {loadRows}=await import("../apps/web/lib/hr/people/source.ts");
 const item=(id,kind)=>({id,kind,status:"REQUESTED",effectiveDate:"2027-01-24",reason:"r",leavingReason:kind==="TERMINATE"?"RESIGNATION":null,canDecide:false,version:1,staffNumber:"S1",familyName:"F",givenName:"G",createdAt:"2026-12-25T10:00:00Z"});
 const real=globalThis.fetch;globalThis.fetch=async()=>new Response(JSON.stringify({items:[item("a","TERMINATE"),item("b","SUSPEND")],page:0,size:100,total:2}),{status:200,headers:{"content-type":"application/json"}});
 try{const s=await loadRows("suspensions"),x=await loadRows("exits");
  assert.deepEqual(s.data.rows.map(r=>r.id),["b"]);assert.deepEqual(x.data.rows.map(r=>[r.id,r.f.kind]),[["a","RESIGN"]]);
  assert.deepEqual(x.data.rows[0].may,{accept:false,reject:false},"no Accept for who may not decide (the director was offered one that is refused)");
 }finally{globalThis.fetch=real;}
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
 adoptFacilityProfile({...NEUTRAL_PROFILE,timeZone:"Africa/Douala"});
 const add=v=>sent(()=>createSpec(col("attendance"),env("officer")).run({staff:ME,date:"2026-12-26",...v},KEY));
 let b=(await add({in:"19:00",out:"07:00"}))[0].body;
 assert.deepEqual([b.clockIn,b.clockOut],["2026-12-26T18:00:00.000Z","2026-12-27T06:00:00.000Z"]);
 b=(await add({in:"07:00",out:"15:00"}))[0].body;
 assert.deepEqual([b.clockIn,b.clockOut],["2026-12-26T06:00:00.000Z","2026-12-26T14:00:00.000Z"]);
 assert.equal((await add({in:"25:00"})).length,0,"an impossible time is said, not sent");
 const c=await sent(()=>actionSpec(col("attendance"),{k:"correct",l:["Correct","Corriger"],note:1},row({date:"2026-12-26"}),env("officer"),()=>{}).run({in:"19:00",out:"07:00",note:"badge"},KEY));
 assert.equal(c[0].body.clockOut,"2026-12-27T06:00:00.000Z");
});

test("a form asks for a job from the hospital's positions, and a new position is written",()=>{
 const type=(k,f)=>createSpec(col(k),env("officer")).fields.find(x=>x.k===f)?.type;
 for(const k of ["vacancies","applications","transfers","assignments","offers"])assert.equal(type(k,"job"),"job",k);
 assert.equal(type("positions","job"),"text");
 // no form keeps a required choice with nothing to choose: it could never be saved
 for(const k of ["vacancies","leave","discipline","letters","exits"])for(const f of createSpec(col(k),env("officer")).fields)assert.ok(f.type!=="select"||f.opts.length||f.choices&&f.noChoice,k+" "+f.k);
});
test("jobs are offered once each, those of the chosen department first",()=>{
 const p=[{title:"Nurse",departmentId:"a"},{title:"Nurse",departmentId:"b"},{title:"Cashier",departmentId:"b"}];
 assert.deepEqual(jobChoices(p),["Cashier","Nurse"]);assert.deepEqual(jobChoices(p,"a"),["Nurse"]);assert.deepEqual(jobChoices(p,"c"),["Cashier","Nurse"]);assert.deepEqual(jobChoices([]),[]);
});
test("Human Resources is not offered a form only the holder may send",()=>{
 for(const k of ["licences","qualifications","account-links"]){assert.equal(mayCreate(col(k),false,true),false,k);assert.equal(mayCreate(col(k),true,false),true,k);}
});
test("a form asks nothing the service would throw away, and a form that cannot be saved is not offered",async()=>{
 const keys=(k,r="officer")=>createSpec(col(k),env(r)).fields.map(f=>f.k);
 assert.deepEqual(keys("contracts"),["staff","from","to","base"]);assert.deepEqual(keys("units"),["name"]);assert.ok(!keys("exits").includes("property"));
 for(const k of ["accounts","profile","settlements","access","stock"])assert.equal(mayCreate(col(k),true,true),false,k);
 assert.equal(mayCreate(col("exits"),false,true),true);assert.equal(mayCreate(col("exits"),true,true),true,"one's own resignation has an address (V1560)");
 const own=await sent(()=>createSpec(col("advances"),env("self")).run({amount:"10000",months:"3",reason:"School"},KEY));
 assert.equal(own[0].url.split("/proxy/")[1],"me/advances");assert.equal(own[0].body.monthlyAmount,"3334");
});
test("a shift template shows its hours, also over midnight",()=>{
 assert.equal(shiftHours("07:00",720),"07:00 – 19:00");assert.equal(shiftHours("19:00:00",720),"19:00 – 07:00");assert.equal(shiftHours("",0),"");
});
test("an HR record prints its whole title",()=>{
 assert.doesNotMatch(readFileSync(new URL("../apps/web/components/hr/people/RecordPage.tsx",import.meta.url),"utf8"),/pick\(d\.title,lang\)\[0\]/);
});
test("an HR form stands in the middle of the page",()=>{
 assert.match(readFileSync(new URL("../apps/web/components/hr/people/people.module.css",import.meta.url),"utf8"),/\.dialog\.dialog\{margin:auto\}/);
});
test("a new person's start of work is sent for approval by itself, and the staff file offers it too",()=>{
 const read=f=>readFileSync(new URL("../apps/web/components/hr/people/"+f,import.meta.url),"utf8");
 assert.match(read("DepartmentRole.tsx"),/kind:"ACTIVATE"/);
 assert.match(read("StaffFile.tsx"),/s\.status==="ONBOARDING"\?<Btn kind="p"/);
});
test("the leave form offers the leave types of this hospital, in words where they are known",async()=>{
 const {leaveTypeChoices}=await import("../apps/web/lib/hr/people/model.ts");
 const drawn=[["AL","Annual leave","Congé annuel"],["UNPAID","Unpaid leave","Congé sans solde"]];
 assert.deepEqual(leaveTypeChoices([{id:"1",code:"UNPAID"},{id:"2",code:"annual leave"},{id:"3",code:"RECUP"}],drawn,"fr"),[["1","Congé sans solde"],["2","Congé annuel"],["3","RECUP"]]);
});
