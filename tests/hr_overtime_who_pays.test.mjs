// Overtime that waits for payment: the page offers the step to whoever may take it, names the jobs, and says it when nobody is left.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;return next(name+".ts",context);}}});
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const {loadRows}=await import("../apps/web/lib/hr/people/source.ts");
const {col,offersFor}=await import("../apps/web/lib/hr/people/model.ts");
const {isAllowed}=await import("../apps/web/lib/hr/proxy-policy.ts");
const shift={startsAt:"2026-12-07T06:00:00Z",endsAt:"2026-12-07T14:00:00Z",status:"AUTHORIZED",worked:true};

test("the two steps follow what was marked, and the service says who may take them",async t=>{
 const items=[
  {...shift,id:"a",overtimeWorkedAt:null,overtimePaidAt:null,mayMarkWorked:true,mayMarkPaid:false},
  {...shift,id:"b",overtimeWorkedAt:"2026-12-08T08:00:00Z",overtimePaidAt:null,mayMarkWorked:false,mayMarkPaid:true},
  {...shift,id:"c",overtimeWorkedAt:"2026-12-08T08:00:00Z",overtimePaidAt:null,mayMarkWorked:false,mayMarkPaid:false},
  {...shift,id:"d",overtimeWorkedAt:"2026-12-08T08:00:00Z",overtimePaidAt:"2026-12-09T08:00:00Z",mayMarkWorked:false,mayMarkPaid:false},
  {...shift,id:"old"}];
 t.mock.method(globalThis,"fetch",async()=>new Response(JSON.stringify({items,total:items.length}),{status:200,headers:{"Content-Type":"application/json"}}));
 const r=await loadRows("overtime");assert.ok(r.ok);
 assert.deepEqual(r.data.rows.map(x=>x.status),["AUTHORISED","WORKED","WORKED","PAID","WORKED"]);
 const c=col("overtime"),offers=(i,role)=>offersFor(c,r.data.rows[i].status,role,false,r.data.rows[i].may).map(a=>a.k);
 assert.deepEqual(offers(0,"officer"),["worked"],"a clock record alone is not the step");
 assert.deepEqual(offers(1,"officer"),["pay"],"the HR officer, who has the right, is offered it too");
 assert.deepEqual(offers(2,"payroll"),[],"the payroll officer who worked these hours is not");
 assert.deepEqual(offers(4,"payroll"),["pay"],"an older service: the drawn jobs");
});
test("who may pay is asked of the HR service and said in both languages",()=>{
 const id="11111111-1111-4111-8111-111111111111";
 assert.equal(isAllowed("GET",`overtime/${id}/payers`),true);assert.equal(isAllowed("POST",`overtime/${id}/payers`),false);
 const card=read("apps/web/components/hr/people/OvertimePayers.tsx");
 for(const words of ["Nobody can hand these hours to payroll now.","Personne ne peut remettre ces heures à la paie pour le moment.","JOB_HR_OFFICER","JOB_PAYROLL_OFFICER"])assert.ok(card.includes(words),words);
 assert.match(card,/somebodyCan===false/,"no answer is not taken for nobody");
 assert.match(read("apps/web/components/hr/people/RecordPage.tsx"),/c\.key==="overtime"&&row\?\.status==="WORKED"&&<OvertimePayers /);
});
test("the jobs named are the ones that prepare the payroll",()=>{
 const jobs=/JOBS=List\.of\(([^)]*)\)/.exec(read("services/hr-payroll-core/src/main/java/org/medicuria/hr/OvertimePayers.java"))[1].match(/JOB_\w+/g);
 const keys=new Map(read("deploy/synthetic/init/job-access.catalog").split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|")).map(f=>[f[0],f[1]]));
 assert.ok(jobs.length===2&&jobs.every(j=>[...keys.values()].includes(j)),String(jobs));
});
