// 27 December 2026: how many days ahead a contract or a licence counts as "ending soon" is one hospital setting (hr_expiry_warning_days).
// The lists, the director's figures and the phone follow it; no page holds its own number of days.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;return next(name+".ts",context);}}});
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const {loadRows}=await import("../apps/web/lib/hr/people/source.ts");
const inDays=n=>new Date(Date.now()+n*86_400_000).toISOString().slice(0,10);

test("a list opened first reads the hospital's own warning time before it says that something ends soon",async t=>{
 const asked=[];
 t.mock.method(globalThis,"fetch",async url=>{
  const at=String(url);asked.push(at);
  return new Response(JSON.stringify(at.includes("/facility-settings")?{settings:[{key:"hr_expiry_warning_days",value:20}]}
   :{items:[{id:"a",status:"ACTIVE",effectiveTo:inDays(10)},{id:"b",status:"ACTIVE",effectiveTo:inDays(60)}],total:2}),{status:200,headers:{"Content-Type":"application/json"}});
 });
 const first=await loadRows("contracts");assert.ok(first.ok);
 assert.deepEqual(first.data.rows.map(r=>r.status),["ENDING","ACTIVE"],"60 days is not soon in a hospital that chose 20");
 await loadRows("contracts");
 assert.equal(asked.filter(x=>x.includes("/facility-settings")).length,1,"not asked again within the minute");
});
test("no screen names its own number of days",()=>{
 for(const p of ["apps/web/lib/hr/people/catalogue.ts","apps/web/components/analytics/director/Staff.tsx","apps/web/components/analytics/director/documents.tsx","apps/web/components/analytics/director/data.tsx",
  "apps/workforce-mobile/src/drawn/wire/office/director.ts"])assert.doesNotMatch(read(p),/90 (?:days|jours)|WithinDays[=:] ?90/,p);
});
test("the service falls back to the setting, not to a number in the code",()=>{
 const java="services/hr-payroll-core/src/main/java/org/medicuria/hr/";
 assert.doesNotMatch(read(java+"Api.java"),/expiringWithinDays",defaultValue/);
 assert.match(read(java+"TimeService.java"),/withinDays!=null\?withinDays:\(int\)FacilitySettings\.number\(FacilitySettings\.current\(db\),"hr_expiry_warning_days"\)/);
});
