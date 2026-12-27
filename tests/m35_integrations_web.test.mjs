/**
 * The screens for connections to other systems: protected routes, dangerous steps confirmed, no made-up records.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ids=["M35-S01","M35-S02","M35-S03","M35-S04","M35-S05","M35-S06"];
test("M35 all canonical screens route to distinct bilingual workstations",()=>{
 const route=read(root+"app/workforce/integrations/[screen]/page.tsx");
 const ui=read(root+"components/integrations/IntegrationWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json"));
 assert.deepEqual(canon.screen_register.filter(r=>r.module==="M35").map(r=>r.id).sort(),ids);
 for(const id of ids){assert.ok(route.includes(id));assert.ok(ui.includes(id));}
 assert.ok(ui.includes("Français"));
 // UI rules 1.1 and 1.5: the sidebar is the only menu and the title is the sidebar label.
 assert.ok(!ui.includes("<nav"),"no in-page menu repeating the sidebar");assert.ok(ui.includes("<h1 id=\"m35-heading\">{screenLabel(screen,lang)}</h1>"));
 assert.ok(ui.includes("aria-live"));assert.ok(ui.includes("role=\"status\""));
});
test("M35 browser BFF is authenticated, CSRF protected, and origin pinned",()=>{
 const proxy=read(root+"app/api/integrations/proxy/[...segments]/route.ts");
 const policy=read(root+"lib/integrations/proxy-policy.ts");
 for(const required of ["opsConfig","opsCheckCsrf","opsCheckOrigin","Idempotency-Key",
   "Cache-Control",'redirect:"error"',"MEDICURIA_INTEGRATION_MANAGEMENT_API_ORIGIN"]){
  assert.ok(proxy.includes(required),required);
 }
 assert.ok(policy.includes("allowed")||policy.includes("policy"));
 assert.ok(!proxy.includes("localStorage"));
 assert.ok(!proxy.includes("MEDICURIA_PRIVACY_DB_PASSWORD"));
});
test("M35 registry/dead-letter panel uses only the M35 proxy policy and confirms dangerous actions",()=>{
 const panel=read(root+"components/integrations/RegistryPanel.tsx");
 for(const p of ["event_types","deliveries/schedule","deliveries/dispatch","deliveries/run-due","dead_letters/","useConfirmDialog","fr:{",'kind="error"',"<FormError","aria-live"])assert.ok(panel.includes(p),p);
 assert.ok(!panel.includes("window.confirm"),"confirmation uses the kit dialog");
 for(const p of ["confirmDiscard","confirmRun","confirmOn("])assert.ok(panel.includes(p),p);
 const pol=read(root+"lib/integrations/proxy-policy.ts");
 for(const p of ["event_types","delivery_attempts","dead_letters","delivery_schedules","deliveries/run-due","activate","resolve"])assert.ok(pol.includes(p),p);
 assert.ok(read(root+"components/integrations/IntegrationWorkbench.tsx").includes("<RegistryPanel"));
});
test("the message monitor shows the number of attempts in force, never a number written in the page",()=>{
 const panel=read(root+"components/integrations/RegistryPanel.tsx");
 assert.match(panel,/x\.key==="delivery_max_attempts"/);
 assert.match(panel,/t\.noAdapter\.replace\("\{tries\}",tries\)/);
 for(const line of panel.split("\n").filter(x=>x.includes("noAdapter:")))assert.doesNotMatch(line,/\d/);
});
test("M35 client consumes live APIs and cannot synthesize operational records",()=>{
 const ui=read(root+"components/integrations/IntegrationWorkbench.tsx");
 const client=read(root+"lib/integrations/client.ts");
 assert.ok(ui.includes('api<Row[]>("GET"')||ui.includes('api<History[]>("GET"'));
 assert.ok(ui.includes('"POST"'));
 assert.ok(client.includes('credentials:"same-origin"'));
 assert.ok(!ui.includes("mockData"));assert.ok(!ui.includes("fakePatient"));
});

test("M35: the loading label is localized, one language at a time",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("../apps/web/components/integrations/IntegrationWorkbench.tsx",import.meta.url),"utf8");
 for(const glued of ["Loading / Chargement"])assert.ok(!src.includes(glued),"no hard-coded bilingual label: "+glued);
 assert.match(src,/<StateMessage kind="loading" message=\{t\.loading\}\/>/,"the loading state uses the dictionary");
 for(const key of ["loading"]){
  assert.match(src,new RegExp(' en:\\{language:"Language",refresh:"Refresh",[^\\n]*\\b'+key+':"'),"English defines "+key);
  assert.match(src,new RegExp(' fr:\\{language:"Langue",refresh:"Actualiser",[^\\n]*\\b'+key+':"'),"French defines "+key);
 }
});
