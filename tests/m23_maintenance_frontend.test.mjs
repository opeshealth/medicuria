// M23 preventive maintenance - web integration guards (Issue #68, package 26). Static + behavioural checks of the proxy allow-list,
// the read-only panel and the mounting on the EXISTING canonical screens (no new route, no regenerated screen).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync,readdirSync} from "node:fs";
import {langText} from "./helpers/ops_lang_text.mjs";
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
const panel=read("apps/web/components/maintenance/MaintenancePanel.tsx");
const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
const regex=name=>{const m=proxy.match(new RegExp("const "+name+"=/(.*)/;"));assert.ok(m,name);return new RegExp(m[1]);};

test("proxy exposes only the five M23 maintenance READ paths and, for writes, only the M23-S03 policy proposal and its second-person decision",()=>{
 const reads=regex("m23Reads");
 for(const ok of ["M23/maintenance/policies","M23/maintenance/plans","M23/maintenance/calendar","M23/maintenance/planner/health","M23/maintenance/inspections/pending"])
  assert.ok(reads.test(ok),ok);
 for(const bad of ["M23/maintenance/planner/generate","M23/maintenance/planner/escalate","M23/maintenance/plans/1","M23/maintenance/occurrences/x/completion",
  "M23/maintenance/assets/00000000-0000-4000-8000-000000000000/calibrations","M23/maintenance/work-orders/x/costs",
  "M21/maintenance/calendar","M23/maintenance/calendar/extra","M23/maintenance/../catalog","m23/maintenance/calendar"])
  assert.ok(!reads.test(bad),bad);
 const allowLine=proxy.split("\n").find(l=>l.includes('if(method==="GET")return'));
 assert.ok(allowLine.includes("m23Reads.test(path)"));
 const postLine=proxy.split("\n").find(l=>l.trim().startsWith("return listing.test(path)||transitions.test(path)"));
 const writes=regex("m23PolicyWrites");
 assert.ok(postLine&&postLine.includes("m23PolicyWrites.test(path)")&&!postLine.includes("m23Reads"),"only the policy settings are writable through the browser proxy");
 for(const ok of ["M23/maintenance/policies","M23/maintenance/policies/HIGH/versions/1/decision","M23/maintenance/policies/CRITICAL/versions/12/decision"])assert.ok(writes.test(ok),ok);
 for(const bad of ["M23/maintenance/plans","M23/maintenance/planner/generate","M23/maintenance/policies/high/versions/1/decision","M23/maintenance/policies/HIGH/versions/x/decision","M23/maintenance/policies/HIGH"])assert.ok(!writes.test(bad),bad);
});
test("PA-05/PA-12: plan proposals, versions, the second-person decision and the planner runs are proxied, nothing wider",()=>{
 const line=proxy.split("\n").find(l=>l.includes('extraPost.push(new RegExp(m23Maint+"(?:plans|'));
 assert.ok(line,"plan writes are an explicit allow-list entry");
 const m23Maint="^M23/maintenance/",uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
 const writes=new RegExp(m23Maint+"(?:plans|plans/"+uuid+"/versions|plans/"+uuid+"/versions/[1-9][0-9]{0,5}/decision|planner/(?:generate|escalate))$");
 assert.ok(line.includes('"(?:plans|plans/"+uuid+"/versions|plans/"+uuid+"/versions/[1-9][0-9]{0,5}/decision|planner/(?:generate|escalate))$"'));
 const id="00000000-0000-4000-8000-000000000000";
 for(const ok of ["M23/maintenance/plans","M23/maintenance/plans/"+id+"/versions","M23/maintenance/plans/"+id+"/versions/2/decision","M23/maintenance/planner/generate","M23/maintenance/planner/escalate"])assert.ok(writes.test(ok),ok);
 for(const bad of ["M23/maintenance/plans/x/versions","M23/maintenance/plans/"+id+"/versions/0/decision","M23/maintenance/planner/health","M23/maintenance/plans/"+id+"/retire"])assert.ok(!writes.test(bad),bad);
});
test("calendar range and thresholds are validated before they reach the service",()=>{
 const iso=regex("isoInstant");
 assert.ok(iso.test("2026-11-07T12:00:00Z")&&iso.test("2026-11-07T12:00:00.123Z"));
 for(const bad of ["2026-11-07","2026-11-07T12:00:00+01:00","' OR 1=1","2026-11-07T12:00:00Zx"])assert.ok(!iso.test(bad),bad);
 assert.ok(proxy.includes('return send("invalid_range",400)')&&proxy.includes('return send("invalid_threshold",400)'));
 assert.ok(/k!=="limit"&&!extra\.includes\(k\)/.test(proxy),"unknown query keys are still rejected");
 assert.ok(proxy.includes('url.searchParams.set("from",from)')&&!/searchParams\.set\("(?!limit|from|to|staleAfterMinutes|state|afterAt|afterId|beforeAt|beforeId|itemId)/.test(proxy.split("M23/maintenance/calendar")[2]||""));
});
test("the panel is read-only, escapes by construction and states loading, denied and unavailable",()=>{
 assert.ok(!/method\s*:\s*["']POST|["']PUT["']|["']PATCH["']|["']DELETE["']/.test(panel),"no mutating fetch");
 assert.ok(!panel.includes("dangerouslySetInnerHTML")&&!panel.includes("innerHTML"));
 assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(panel),"no client-side storage of maintenance data");
 for(const s of ["loading","denied","unavailable"])assert.ok(panel.includes('"'+s+'"'));
 assert.ok(panel.includes('credentials:"same-origin"')&&panel.includes('cache:"no-store"'));
 assert.ok(panel.includes("/api/operations/proxy/M23/maintenance/"));
 for(const needle of ["Servicing calendar · Calendrier","Planner health · État","Awaiting independent verification · En attente","Overdue · En retard","Blocked · Bloqué"])
  for(const part of needle.split(" · "))assert.ok(langText.includes(part),"EN/FR label: "+part);
 assert.ok(langText.includes("UNKNOWN is never shown as healthy"));
 assert.ok(panel.includes('role="alert"')&&panel.includes('role="status"')&&panel.includes('scope="col"'),"accessible states and table headers");
 assert.ok(!/glow|box-shadow/.test(panel),"no decorative effects");
});
test("the panel is mounted only for the existing M23 screens and no screen route is added",()=>{
 assert.ok(page.includes("MaintenancePanel")&&/operationsModule\.id==="M23"/.test(page));
 const body=panel.slice(panel.indexOf("export function MaintenancePanel"));
 assert.deepEqual([...body.matchAll(/"(M\d\d-S\d\d)"/g)].map(m=>m[1]).sort(),["M23-S01","M23-S03","M23-S05"]);
 const canonical=JSON.parse(read("registers/canonical-screens.json")).screen_register.filter(s=>s.module==="M23");
 assert.deepEqual(canonical.map(s=>s.id),["M23-S01","M23-S02","M23-S03","M23-S04","M23-S05"],"the five canonical M23 screens are unchanged");
 const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
 assert.deepEqual(Object.keys(flows).filter(k=>k.startsWith("M23")),["M23-S01","M23-S02","M23-S03","M23-S04","M23-S05"]);
 const created=readdirSync(new URL("apps/web/components/maintenance/",root));
 // hospital-choices.ts (27 December 2026) is no screen: it reads the hospital's own settings for these panels.
 assert.deepEqual(created.sort(),["AssetDetailScreens.tsx","MaintenancePanel.tsx","MaintenancePlans.tsx","MaintenancePolicyForm.tsx","hospital-choices.ts"],"four components (S01/S03/S05 read panel, S02/S04/S05 detail, S03 interval settings form, S03 plans and planner), no duplicate screens");
 // No parallel module URL: under /workforce/maintenance there are only drawing 18's equipment-group screens ([screen], with the work orders list and
 // the one-record work order page). Drawing 18 added these on purpose; the five canonical M23 screens above are still the only M23 screens.
 const maintenanceDir=new URL("apps/web/app/workforce/maintenance/",root);
 assert.ok(!existsSync(maintenanceDir)||JSON.stringify(readdirSync(maintenanceDir).sort())==='["[screen]","work-orders"]'&&JSON.stringify(readdirSync(new URL("work-orders/",maintenanceDir)).sort())==='["[workOrderId]","page.tsx"]',"no parallel module URL");
});
test("the technician field now states it is a workforce member, matching the server-side shift check",()=>{
 assert.ok(read("apps/web/components/OperationsWorkbench.tsx").includes("Assigned technician (workforce member ID on shift)"));
});
test("M23-S03 carries the bilingual maintenance interval form with a second-person decision",()=>{
 const form=read("apps/web/components/maintenance/MaintenancePolicyForm.tsx");
 assert.ok(read("apps/web/components/maintenance/MaintenancePanel.tsx").includes("<Policy/><MaintenancePolicyForm/>"));
 for(const s of ["Change maintenance intervals","Modifier les intervalles de maintenance","/versions/","/decision","commandId","sendSave(","r.pending"])assert.ok(form.includes(s),s);
 // The shared save sends the form token and the command id.
 for(const s of ["x-synq-ops-csrf","Idempotency-Key"])assert.ok(read("apps/web/lib/answer-lost.ts").includes(s),s);
 assert.ok(!form.includes("dangerouslySetInnerHTML")&&!/localStorage|sessionStorage/.test(form));
});
