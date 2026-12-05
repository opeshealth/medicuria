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
 assert.ok(read(root+"app/workforce/specialties/page.tsx").includes('redirect(screenPath("M17-S01"))'),"the specialties entry resolves the registered workstation");
});
test("M17 owner-evidence messages exist in both languages and withdrawn links are labelled",()=>{
 const ui=read(root+"components/specialty/SpecialtyWorkbench.tsx");
 for(const k of ["legacyLink","withdrawnLink","ownerUnavailable","referralUsed"])
  assert.equal(ui.split(k+':"').length-1,2,k+" in EN and FR");
 assert.ok(ui.includes("ownerNote(o.owner_status)")&&ui.includes("ownerNote(detail.referral_owner_status)"));
 assert.ok(ui.includes('"referral_already_used"?t.referralUsed'));
});
test("M17 BFF is authenticated, CSRF protected and origin pinned",()=>{
 const proxy=read(root+"app/api/specialty/proxy/[...segments]/route.ts");
 for(const required of ["opsConfig","opsCheckCsrf","opsCheckOrigin","Idempotency-Key","Cache-Control",'redirect:"error"',"MEDICURIA_SPECIALTY_API_ORIGIN"])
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
test("M17 package screens P01-P08 cover the 24 canonical screens, bilingual and with no protocol content",async()=>{
 const {PACKAGE_SCREENS,composeRecord,refusal,KIND}=await import("../apps/web/lib/specialty/package-screens.ts");
 const {PACKAGES}=await import("../apps/web/lib/specialty/proxy-policy.ts");
 const canon=JSON.parse(read("registers/canonical-screens.json")).screen_register.filter(r=>/^M17-P\d\d-S\d\d$/.test(r.id));
 assert.equal(canon.length,24);
 assert.deepEqual(PACKAGE_SCREENS.map(s=>s.id).sort(),canon.map(r=>r.id).sort());
 for(const s of PACKAGE_SCREENS){
  const c=canon.find(r=>r.id===s.id);
  assert.equal(s.en.toLowerCase(),c.name.toLowerCase(),s.id);
  assert.ok(PACKAGES.includes(s.packageCode),s.id);
  assert.ok(s.groups.length>=3&&s.groups.every(g=>g.en&&g.fr),s.id);
  for(const g of s.groups)assert.ok(c.data_input_groups.toLowerCase().includes(g.en.toLowerCase().split(" ")[0]),s.id+" "+g.en);
 }
 assert.ok(!/\d+\s*(mg|kg|mmol|%)/i.test(read(root+"lib/specialty/package-screens.ts")),"no clinical quantities");
 assert.equal(refusal("ASSESSMENT",false,"REGISTERED"),"no_package");
 assert.equal(refusal("ASSESSMENT",true,null),"no_episode");
 assert.equal(refusal("TREATMENT",true,"ASSESSED"),"treatment_not_started");
 assert.equal(refusal("FOLLOWUP",true,"CLOSED"),"closed");
 assert.equal(refusal("TREATMENT",true,"TREATMENT_FOLLOWUP"),null);
 assert.equal(composeRecord([{en:"A",fr:"Afr"},{en:"B",fr:"Bfr"}],{1:" x "},"fr"),"Bfr: x");
 assert.equal(composeRecord([{en:"A",fr:"Afr"}],{},"en"),"");
 assert.ok(Object.values(KIND).every(k=>/^[A-Z][A-Z0-9_]{1,63}$/.test(k)));
 assert.ok(read(root+"app/workforce/clinical/[screenId]/page.tsx").includes("SpecialtyPackageScreen"));
 const ui=read(root+"components/specialty/SpecialtyPackageScreen.tsx");
 for(const n of ["module_not_authorized","role=\"alert\"","noReview","Français"])assert.ok(ui.includes(n),n);
});
test("bound printables bind only real source fields and refuse without a source",async()=>{
 const {load,present,validRef,isBoundCode}=await import("../apps/web/lib/print-bound/bindings.ts");
 assert.ok(isBoundCode("P09")&&!isBoundCode("P03")&&!validRef("x")&&validRef(U));
 const from=async(code,bodies)=>{let i=0;const r=await load(code,U,async()=>({status:200,body:bodies[i++]}));assert.ok(!r.reason,r.reason);return present(code,r.records,"en").fields;};
 assert.deepEqual(await from("P09",[{patient_ref:U,recipient_facility:"F",reason_code:"R",urgency:null}]),{patient_2:{value:U},referral_1:{value:"F"},referral_2:{value:"R"}});
 assert.deepEqual((await from("P14",[{unitRef:"UR",productCode:"PC",reservation:null},[{recordedAt:"T",kind:"START",observationCode:null}]])).transfusion_4,{value:"T / START"});
 // P01, P02, P08 and P13 have their own suite: tests/print_bound_sources.test.mjs
 assert.deepEqual(await load("P08",U,async()=>({status:404,body:{}})),{reason:"noDischarge"});
 assert.deepEqual(await load("P02",U,async()=>({status:404,body:{}})),{reason:"notFound"});
 const doc=read(root+"components/print-bound/BoundDocument.tsx");
 assert.ok(doc.includes("NO_PRINT_EVIDENCE")&&doc.includes("syn-doc-sample-ribbon"));
});
