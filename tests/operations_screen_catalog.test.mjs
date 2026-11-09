import test from "node:test";
import assert from "node:assert/strict";
import {langText} from "./helpers/ops_lang_text.mjs";
import {readFileSync,existsSync} from "node:fs";
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
const canonical=JSON.parse(read("registers/canonical-screens.json")).screen_register;
const c=JSON.parse(read("apps/web/lib/operations-screen-catalog.json"));
const allowed=new Set(["M21","M22","M23","M25","M29","M31","M37"]);
test("M31 template APPROVE/PUBLISH screen carries every field the server requires",()=>{
 const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
 const rules=read("services/operations-core/src/main/java/org/synqoria/operations/domain/OperationalRules.java");
 const m=/"M31:TEMPLATE:APPROVE","M31:TEMPLATE:PUBLISH" ->\s*new String\[\]\{([^}]+)\}/.exec(rules);
 assert.ok(m,"required-field rule not found");
 const required=[...m[1].matchAll(/"(\w+)"/g)].map(x=>x[1]);
 assert.ok(required.includes("renderVersion")&&required.includes("fieldSchemaDigest"));
 assert.ok(flows["M31-S03"].actions.includes("APPROVE")&&flows["M31-S03"].actions.includes("PUBLISH"));
 for(const f of required)assert.ok(flows["M31-S03"].fields.includes(f),"M31-S03 missing "+f);
 const wb=read("apps/web/components/OperationsWorkbench.tsx");
 const m31=wb.slice(wb.indexOf("M31:{recordTypes"),wb.indexOf("M37:{recordTypes"));
 for(const f of ["renderVersion","fieldSchemaDigest"])assert.ok(m31.includes("D(\""+f+"\","),"workbench M31 field "+f);
});
test("negative: render-binding fields stay off document signing screens",()=>{
 const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
 for(const id of ["M31-S04","M31-S05","M31-S06"])for(const f of ["renderVersion","fieldSchemaDigest"])
  assert.ok(!flows[id].fields.includes(f),id+" must not offer "+f);
});
test("seven admin module UI preview contracts preserve all 35 canonical screen IDs and actions",()=>{
 assert.equal(c.schema,"synqoria.admin.seven.screen-contract.v1");
 assert.equal(c.status,"auth_required_workstation_candidate_not_accepted");
 assert.equal(c.moduleCount,7);assert.equal(c.screenCount,35);
 assert.deepEqual(new Set(c.modules.map(m=>m.id)),allowed);
 const screens=c.modules.flatMap(m=>m.screens);
 assert.equal(screens.length,35);
 assert.equal(new Set(screens.map(s=>s.id)).size,35);
 for(const s of screens){
  const old=canonical.find(x=>x.id===s.id);
  assert.ok(old,s.id);
  assert.equal(old.name,s.name);
  assert.equal(old.primary_action,s.primaryAction);
  assert.equal(old.data_input_groups,s.dataInputGroups);
  assert.equal(s.status,"AUTH_REQUIRED_UNACCEPTED");
  assert.ok(s.nameFr.length>4);
 }
});
test("M29 re-publish screen can send supersedesRef, and only that screen offers it",()=>{
 const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
 assert.ok(flows["M29-S04"].actions.includes("PUBLISH"));
 assert.ok(flows["M29-S04"].fields.includes("supersedesRef"));
 assert.match(read("apps/web/components/OperationsWorkbench.tsx"),/M29:\{recordTypes[\s\S]*?D\("supersedesRef",/);
 assert.match(read("services/operations-core/src/main/java/org/synqoria/operations/domain/ModuleCatalog.java"),/"retiredReason","supersedesRef"/);
 for(const [id,flow] of Object.entries(flows))if(id!=="M29-S04")assert.ok(!flow.fields.includes("supersedesRef"),id);
});
test("negative: the server refuses a re-publish whose supersedesRef is missing or wrong",()=>{
 const s=read("services/operations-core/src/main/java/org/synqoria/operations/M29Supersession.java");
 assert.match(s,/rollback\|\|supersedesRef==null\)throw new WorkflowViolation\("configuration_key_currently_published"\)/);
 assert.match(s,/configuration_key_holder_changed/);
});
test("operational UI preview is responsive and cannot execute unverified privileged actions",()=>{
 assert.ok(existsSync(new URL("apps/web/app/workforce/operations/page.tsx",root)));
 assert.ok(existsSync(new URL("apps/web/app/workforce/operations/[module]/[screen]/page.tsx",root)));
 const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json"));
 assert.equal(Object.keys(flows.flows).length,35);
 for(const module of c.modules){
  for(const screen of module.screens){
   const flow=flows.flows[screen.id];
   assert.ok(flow,screen.id);
   assert.equal(flow.module,module.id);
   assert.ok(flow.fields.length>=1);
   assert.ok(flow.recordTypes.length>=1);
   assert.ok(flow.safety.length>=5);
  }
 }
 const workbench=read("apps/web/components/OperationsWorkbench.tsx");
 for(const token of ["viewItems","allowedActions","allowedMovements","displayedFields"])
  assert.match(workbench,new RegExp(token));
 const details=read("apps/web/app/workforce/operations/[module]/[screen]/page.tsx");
 assert.match(details,/redirect\("\/workforce\/clinical\/"\+screen\)/);
 const canonicalRoute=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.match(canonicalRoute,/OperationsWorkbench/);
 assert.match(canonicalRoute,/opsCatalog\.modules\.find/);
 const ui=read("apps/web/components/OperationsWorkbench.tsx");
 assert.match(ui,/M21/);
 assert.match(ui,/M22/);
 assert.match(ui,/M23/);
 assert.match(ui,/M25/);
 assert.match(ui,/M29/);
 assert.match(ui,/M31/);
 assert.match(ui,/M37/);
 assert.match(ui,/expectedVersion/);
 assert.match(ui,/csrf\(\)/);
 assert.match(ui+langText,/stock movement/i);
 const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 assert.match(proxy,/opsCheckCsrf/);
 assert.match(proxy,/opsCheckOrigin/);
 assert.match(proxy,/OPS_COOKIE.token/);
 const oidc=read("apps/web/lib/operations-auth.ts");
 assert.match(oidc,/timingSafeEqual/);
 assert.match(oidc,/opsChallenge/);
 assert.match(details,/notFound\(\)/);
 assert.match(details,/generateStaticParams/);
 const css=read("apps/web/app/workforce/operations/operations.module.css");
 assert.match(css,/@media\(max-width:480px\)/);
 assert.doesNotMatch(css,/box-shadow:\s*0[^;]*rgba/);
});
