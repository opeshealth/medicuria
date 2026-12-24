/** Everybody can report their own exposure or accident, and their own requests use the address made for them. No server needed. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;try{return next(name+".ts",context);}catch{return next(name+".tsx",context);}}}});
const {actionSpec,createSpec,ownReport}=await import("../../../components/hr/people/forms.ts");
const {col,listed}=await import("./model.ts");
const {COLLECTIONS}=await import("./catalogue.ts");
const env=role=>({lang:"en",t:en=>en,role,openForm(){},say(){}});

test("a blood exposure is always the person's own, whatever the job",()=>{
 for(const role of ["self","head","officer","manager","payroll","director"]){
  assert.equal(ownReport("exposures",role),true,role);
  const spec=createSpec(col("exposures"),env(role),{onDone(){}});
  assert.ok(!spec.fields.some(f=>f.name==="staff"||f.name==="staffId"),`${role} is not asked whose exposure it is`);
 }
});
test("a head may also record the accident of somebody in the team; nobody else gets other lists",()=>{
 assert.equal(ownReport("accidents","head"),false);assert.equal(ownReport("accidents","payroll"),true);
 assert.equal(ownReport("discipline","officer"),false);
});
test("an own report is sent to the address that takes the person from the sign-in",async()=>{
 const seen=[];const was=globalThis.fetch;
 globalThis.fetch=async(url)=>{seen.push(String(url));return new Response("{}",{status:201,headers:{"content-type":"application/json"}});};
 try{const spec=createSpec(col("exposures"),env("payroll"),{onDone(){}});await (spec.run??spec.onSubmit??spec.go)?.({},"k");}finally{globalThis.fetch=was;}
 assert.ok(seen.some(u=>u.includes("me/staff-records")),seen.join(" ")||"nothing sent");
});
const sentBy=async(key,role,values)=>{let sent=null;const was=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{sent={url:String(url),body:JSON.parse(init.body)};return new Response("{}",{status:201,headers:{"content-type":"application/json"}});};
 try{await createSpec(col(key),env(role),{onDone(){}}).run(values,"k");}finally{globalThis.fetch=was;}return sent;};
test("a person sends their own permission, grievance, report, cover and call-back requests",async()=>{
 for(const key of ["permissions","time-off","grievances","protected-reports","medical-cover","callbacks"]){
  const sent=await sentBy(key,"self",{why:"x"});
  assert.match(sent.url,/me\/staff-records/,key);assert.equal(sent.body.kind,key);assert.equal("staffId" in sent.body,false,key);
 }
});
test("a payment of a final settlement carries amount, day and reference",async()=>{
 const c=col("settlements"),sum=String(900_000);let sent=null;const was=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{sent={url:String(url),body:JSON.parse(init.body)};return new Response("{}",{status:201,headers:{"content-type":"application/json"}});};
 const spec=actionSpec(c,c.actions.find(a=>a.k==="pay"),{id:"s1",ref:"S1",createdAt:"",status:"APPROVED",version:3,f:{}},env("payroll"),()=>{});
 assert.deepEqual(spec.fields.map(f=>f.k),["amount","on","ref","note"]);
 try{await spec.run({amount:sum,on:"2026-11-07",ref:" TR-1 "},"k");}finally{globalThis.fetch=was;}
 assert.match(sent.url,/final-settlements\/s1\/payment/);
 assert.deepEqual(sent.body,{expectedVersion:3,amount:sum,paidOn:"2026-11-07",reference:"TR-1"});
});
test("nothing says a bonus, a call-back or a deduction was sent to pay: payroll enters it",()=>{
 for(const [key,k] of [["bonuses","PAID"],["callbacks","PAID"],["absences","DEDUCTED"]])
  assert.match(col(key).statuses.find(x=>x.k===k).l[0],/to enter in pay/i,key);
});
test("the hospital director has every list HR has, except occupational health",()=>{
 const missing=COLLECTIONS.filter(c=>listed(c,"officer")&&!listed(c,"director")).map(c=>c.key).sort();
 assert.deepEqual(missing,["dosimetry","exposures","medical"]);
});
