/**
 * The specialty screens and routes: 24 screens in both languages, only documented addresses, and prints only from recorded values.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ids=["M17-S01","M17-S02","M17-S03","M17-S04"];
const U="17200000-0000-4000-8000-000000000001";
test("M17 shared screens S01-S04 are routed to distinct bilingual workstations",async()=>{
 const route=read(root+"app/workforce/specialties/[screen]/page.tsx");
 const ui=read(root+"components/specialty/SpecialtyWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json"));
 const shared=canon.screen_register.filter(r=>r.module==="M17"&&/^M17-S0\d$/.test(r.id)).map(r=>r.id).sort();
 assert.deepEqual(shared,ids);
 // Updated 2026-12-19: the route resolves any registered specialty screen code to its plain address (0ffed1cb5) instead of naming each id.
 assert.match(route,/screenPath\(screen\)\.split\("\/"\)\[2\]==="specialties"/);assert.match(route,/if\(!registered\(screen\)\)notFound\(\);\s*redirect\(screenPath\(screen\)\);/);
 const {screenPath}=await import("../apps/web/lib/app-shell/workforce-routes.mjs");
 assert.equal(new Set(ids.map(id=>screenPath(id))).size,ids.length,"distinct workstations");
 for(const id of ids){assert.ok(screenPath(id).startsWith("/workforce/specialties/"),id);assert.ok(ui.includes(id));}
 for(const needle of ["Français","aria-live","StateMessage","role=\"alert\"","useConfirmDialog","signin","forbidden"])assert.ok(ui.includes(needle),needle);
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
 assert.ok(policy("POST","cfg-reason/MOVED_AWAY")&&!policy("GET","cfg-reason/MOVED_AWAY")&&!policy("POST","cfg-reason/moved"));
 assert.equal(upstreamRoute("cfg-reason/MOVED_AWAY"),"/api/v1/specialty/config/closure-reasons/MOVED_AWAY");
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
  // The register only says "filters, records, actions"; the record headings are free-text sections, each bilingual.
  assert.ok(s.groups.length>=2&&s.groups.every(g=>g.en&&g.fr),s.id);
 }
 assert.ok(!/\d+\s*(mg|kg|mmol|%)/i.test(read(root+"lib/specialty/package-screens.ts")),"no clinical quantities");
 assert.equal(refusal("ASSESSMENT",false,"REGISTERED"),"no_package");
 assert.equal(refusal("ASSESSMENT",true,null),"no_episode");
 assert.equal(refusal("TREATMENT",true,"ASSESSED"),"treatment_not_started");
 assert.equal(refusal("FOLLOWUP",true,"CLOSED"),"closed");
 assert.equal(refusal("TREATMENT",true,"TREATMENT_FOLLOWUP"),null);
 assert.equal(composeRecord([{en:"A",fr:"Afr"},{en:"B",fr:"Bfr"}],{1:" x "},"fr"),"[Bfr]\nx");
 assert.equal(composeRecord([{en:"A",fr:"Afr"}],{},"en"),"");
 assert.ok(Object.values(KIND).every(k=>/^[A-Z][A-Z0-9_]{1,63}$/.test(k)));
 assert.ok(read(root+"app/workforce/clinical/[screenId]/page.tsx").includes("SpecialtyPackageScreen"));
 const ui=read(root+"components/specialty/SpecialtyPackageScreen.tsx");
 for(const n of ["module_not_authorized","role=\"alert\"","noReview","Français"])assert.ok(ui.includes(n),n);
});
test("one person may switch on a programme or pathway: a hospital setting, yes as shipped, checked by the service and the database",async()=>{
 const {policy,upstreamRoute}=await import("../apps/web/lib/specialty/proxy-policy.ts");
 const {proposal,valueAt}=await import("../apps/web/lib/facility-configuration/facility-settings.ts");
 assert.ok(policy("POST","cfg-one-person")&&!policy("GET","cfg-one-person"));
 assert.equal(upstreamRoute("cfg-one-person"),"/api/v1/specialty/config/one-person");
 const s=JSON.parse(read(root+"lib/facility-configuration/facility-settings.json")).find(x=>x.key==="m17.specialty.onePersonSwitchesOn");
 assert.equal(s.default,true);assert.equal(s.state,"form_here");
 const answer={onePerson:{value:true,version:3,mayChange:true,maySwitchOn:true}};
 assert.equal(valueAt(answer,s.web.valuePath),true);
 assert.deepEqual(proposal(s.web.write,{value:false,reason:"Two specialists now"},U,answer),{body:{expectedVersion:3,value:false,reason:"Two specialists now"}});
 // The database reads the stamp, and only a trigger writes the stamp.
 const sql=read("services/specialty-core/db/migration/V112__m17_one_person_switches_on.sql"),store=read("services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyStore.java");
 assert.match(sql,/LIMIT 1\),true\)/);assert.match(sql,/approved_by<>proposed_by OR single_person_allowed IS TRUE/);
 assert.equal(store.split('r.get("proposed_by"))&&!onePerson(a))').length-1,2);assert.ok(!store.includes("single_person_allowed="));
 // The page: one press proposes and switches on; the second-person note is shown only where the hospital asks for one.
 const ui=read(root+"components/specialty/SpecialtyWorkbench.tsx");
 assert.match(ui,/if\(direct&&r\?\.ok&&r\.data\.id\)await run\(route\+"\/"\+r\.data\.id\+"\/approve"/);
 assert.ok(ui.includes('switchOn:"Switch on"')&&ui.includes('switchOn:"Activer"')&&ui.includes("cfg?.onePerson?.value===true?say("));
});
test("bound printables bind only real source fields and refuse without a source",async()=>{
 const {load,present,validRef,isBoundCode}=await import("../apps/web/lib/print-bound/bindings.ts");
 // P03 (specimen collection label) is now bound to the lab service (lib/lab/specimen-collection-label.ts); P06 is still a blank template only.
 assert.ok(isBoundCode("P09")&&isBoundCode("P03")&&!isBoundCode("P06")&&!validRef("x")&&validRef(U));
 const from=async(code,bodies)=>{let i=0;const r=await load(code,U,async()=>({status:200,body:bodies[i++]}));assert.ok(!r.reason,r.reason);return present(code,r.records,"en").fields;};
 const letter=await from("P09",[{patient_ref:U,recipient_facility:"F",reason_code:"R",urgency:null},{legalName:"Test Patient",patientNumber:"SPH-0000123"}]);
 assert.deepEqual([letter.patient_1,letter.patient_2,letter.referral_1,letter.referral_2],[{value:"Test Patient"},{value:"SPH-0000123"},{value:"F"},{value:"R"}]);
 assert.deepEqual((await from("P14",[{unitRef:"UR",productCode:"PC",reservation:null},[{recordedAt:"T",kind:"START",observationCode:null}]])).transfusion_4,{value:"T / START"});
 // P01, P02, P08 and P13 have their own suite: tests/print_bound_sources.test.mjs
 assert.deepEqual(await load("P08",U,async()=>({status:404,body:{}})),{reason:"noDischarge"});
 assert.deepEqual(await load("P02",U,async()=>({status:404,body:{}})),{reason:"notFound"});
 const doc=read(root+"components/print-bound/BoundDocument.tsx");
 assert.ok(doc.includes("NO_PRINT_EVIDENCE")&&doc.includes("syn-doc-sample-ribbon"));
});
test("every M17 state and refusal code the service, proxy and client can return has its own English and French text",async()=>{
 const {STATUS_LABELS,REFUSAL_LABELS,statusLabel,refusalText}=await import("../apps/web/lib/specialty/labels.ts");
 const java="services/specialty-core/src/main/java/org/medicuria/specialty/";
 const server=read(java+"SpecialtyStore.java")+read(java+"SpecialtyApplication.java")+read(java+"SpecialtyApi.java");
 const codes=new Set([...server.matchAll(/Problem\("([a-z0-9_]+)"\)/g)].map(m=>m[1]));
 for(const m of server.matchAll(/Map\.of\("error",(?:[^)]*\?)?"([a-z0-9_]+)"(?::"([a-z0-9_]+)")?\)/g)){codes.add(m[1]);if(m[2])codes.add(m[2]);}
 assert.ok(codes.size>=30&&codes.has("stale_version")&&codes.has("malformed_request")&&codes.has("specialty_database_unavailable"),"server codes were read");
 for(const m of read(root+"app/api/specialty/proxy/[...segments]/route.ts").matchAll(/fail\("([a-z0-9_]+)"/g))codes.add(m[1]);
 for(const file of ["lib/specialty/client.ts","components/specialty/useSpecialtyCommand.ts"])
  for(const m of read(root+file).matchAll(/error:"([a-z0-9_]+)"/g))codes.add(m[1]);
 assert.ok(codes.has("module_not_authorized")&&codes.has("offline")&&codes.has("command_outcome_unknown"));
 for(const c of codes){
  assert.ok(Object.hasOwn(REFUSAL_LABELS,c),"no text for "+c);
  const en=refusalText(c,"en"),fr=refusalText(c,"fr");
  assert.ok(en.length>8&&fr.length>8&&en!==fr&&!en.includes("_")&&!fr.includes("_"),c);
 }
 const sql=read("services/specialty-core/db/migration/V100__m17_specialty_episode_core.sql")+read("services/specialty-core/db/migration/V101__m17_specialty_configuration_followups_links.sql");
 const states=new Set([...sql.matchAll(/status IN\(([^)]*)\)/g)].flatMap(m=>[...m[1].matchAll(/'([A-Z_]+)'/g)].map(x=>x[1])));
 assert.equal(states.size,13,[...states].join(","));
 for(const s of states){assert.ok(Object.hasOwn(STATUS_LABELS,s),s);assert.ok(statusLabel(s,"en")!==s&&statusLabel(s,"fr")!==s&&statusLabel(s,"en")!==statusLabel(s,"fr"),s);}
 assert.deepEqual(Object.keys(STATUS_LABELS).sort(),[...states].sort());
 // Unknown codes stay visible; nothing is passed through as markup.
 assert.equal(statusLabel("NEW_STATE","fr"),"NEW_STATE");assert.equal(statusLabel(null,"en"),"—");
 assert.equal(refusalText("some_new_code","en"),"Request refused (code: some_new_code)");
 assert.equal(refusalText("<b>x</b>","fr"),"Demande refusée (code : unknown)");
 assert.equal(refusalText("constructor","en"),"Request refused (code: constructor)");
 for(const name of ["SpecialtyWorkbench.tsx","SpecialtyPackageScreen.tsx"]){
  const ui=read(root+"components/specialty/"+name);
  assert.ok(ui.includes("refusalText(")&&ui.includes("statusLabel(")&&!ui.includes('replaceAll("_"," ")'),name);
 }
 const pkg=read(root+"components/specialty/SpecialtyPackageScreen.tsx");
 assert.equal(pkg.split('offline:"').length-1,2,"offline state text in EN and FR");
 assert.ok(pkg.includes('state==="offline"'));
});

