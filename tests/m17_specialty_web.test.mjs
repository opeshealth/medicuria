import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ids=["M17-S01","M17-S02","M17-S03","M17-S04"];
const U="17200000-0000-4000-8000-000000000001";
test("M17 shared screens S01-S04 are routed to distinct bilingual workstations",()=>{
 const route=read(root+"app/workforce/specialties/[screen]/page.tsx");
 const ui=read(root+"components/specialty/SpecialtyWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json"));
 const shared=canon.screen_register.filter(r=>r.module==="M17"&&/^M17-S0\d$/.test(r.id)).map(r=>r.id).sort();
 assert.deepEqual(shared,ids);
 for(const id of ids){assert.ok(route.includes(id));assert.ok(ui.includes(id));}
 for(const needle of ["Français","aria-current","aria-live","role=\"status\"","role=\"alert\"","window.confirm","signin","forbidden"])assert.ok(ui.includes(needle),needle);
 assert.ok(!ui.includes("mockData"));
 assert.ok(read(root+"app/workforce/specialties/page.tsx").includes("/workforce/specialties/M17-S01"),"the nav target /workforce/specialties resolves");
});
test("M17 BFF is authenticated, CSRF protected and origin pinned",()=>{
 const proxy=read(root+"app/api/specialty/proxy/[...segments]/route.ts");
 for(const required of ["opsConfig","opsCheckCsrf","opsCheckOrigin","Idempotency-Key","Cache-Control",'redirect:"error"',"SYNQORIA_SPECIALTY_API_ORIGIN"])
  assert.ok(proxy.includes(required),required);
 assert.ok(read(root+"lib/specialty/client.ts").includes('credentials:"same-origin"'));
});
test("M17 BFF allow-list exposes only the documented routes",async()=>{
 const {validSegments,policy,upstreamRoute,scopedQuery}=await import("../apps/web/lib/specialty/proxy-policy.ts");
 for(const r of ["list","config","detail/"+U,"history/"+U])assert.ok(policy("GET",r),r);
 for(const r of ["enrol","cfg-package","cfg-pathway","cfg-reason","assess/"+U,"start/"+U,"followup/"+U,"resolve/"+U,"link/"+U,"close/"+U,"cancel/"+U,
   "cfg-package/"+U+"/approve","cfg-package/"+U+"/suspend","cfg-pathway/"+U+"/approve","cfg-pathway/"+U+"/retire"])assert.ok(policy("POST",r),r);
 for(const r of ["detail/x","admin/"+U,"close/"+U+"/x","cfg-package/"+U+"/retire","cfg-pathway/"+U+"/suspend","delete/"+U,"orders"])
  assert.ok(!policy("POST",r)&&!policy("GET",r),r);
 assert.ok(!policy("GET","enrol"));
 assert.equal(upstreamRoute("list"),"/api/v1/specialty/episodes");
 assert.equal(upstreamRoute("start/"+U),"/api/v1/specialty/episodes/"+U+"/start-treatment");
 assert.equal(upstreamRoute("resolve/"+U),"/api/v1/specialty/followups/"+U+"/resolve");
 assert.equal(upstreamRoute("cfg-pathway/"+U+"/approve"),"/api/v1/specialty/config/pathways/"+U+"/approve");
 assert.equal(upstreamRoute("nope"),null);
 assert.ok(validSegments(["detail",U])&&!validSegments(["a/b"])&&!validSegments([])&&!validSegments(["..","x"]));
 assert.equal(scopedQuery("GET",new URLSearchParams("limit=50&status=CLOSED&package=ONCOLOGY&followupDue=true")).toString(),"limit=50&status=CLOSED&package=ONCOLOGY&followupDue=true");
 for(const bad of ["limit=0","limit=101","status=NOPE","package=ASTROLOGY","followupDue=false","x=1","limit=1&limit=2"])assert.equal(scopedQuery("GET",new URLSearchParams(bad)),null,bad);
 assert.equal(scopedQuery("POST",new URLSearchParams("a=1")),null);
});
