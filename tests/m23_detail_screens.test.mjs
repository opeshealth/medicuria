// M23-S02 / S04 / S05 dedicated detail screens: wiring, proxy coverage and honesty guards (static checks of the shipped source).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {langText} from "./helpers/ops_lang_text.mjs";
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
const src=read("apps/web/components/maintenance/AssetDetailScreens.tsx");
const wb=read("apps/web/components/OperationsWorkbench.tsx");
const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
const screens=JSON.parse(read("registers/canonical-screens.json")).screen_register;
const uuid="00000000-0000-4000-8000-000000000001";

test("mounted only inside the M23 import slot and the selected-record detail, for the three canonical screens", () => {
 const slot=wb.slice(wb.indexOf("// ===== import slot M23 begin"),wb.indexOf("// ===== import slot M23 end"));
 assert.ok(slot.includes('from "./maintenance/AssetDetailScreens"'));
 assert.equal(wb.split("M23DetailScreens").length-1,2,"one import, one mount");
 assert.ok(wb.includes('moduleId==="M23"&&<M23DetailScreens screenId={screenId} item={selected} steps={actions}'));
 for (const id of ["M23-S02","M23-S04","M23-S05"]) {
  assert.ok(src.includes('"'+id+'"'),id);
  assert.ok(screens.some(s=>s.id===id),"canonical "+id);
 }
 assert.ok(!src.includes('"M23-S01"')&&!src.includes('"M23-S03"'),"S01/S03 keep their existing panels");
});

test("every network call targets an endpoint the operations proxy already allows (or the item transition route)", () => {
 const m=proxy.match(/const m23ExtraRead=new RegExp\((.*)\);\r?\nconst m23ExtraWrite=new RegExp\((.*)\);/);
 assert.ok(m,"proxy slot M23 present");
 const uuidRe="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
 const compile=expr=>new RegExp(eval(expr.replaceAll("uuid",JSON.stringify(uuidRe)).replaceAll("m23Maint",JSON.stringify("^M23/maintenance/"))));
 const reads=compile(m[1]),writes=compile(m[2]);
 for (const p of ["holds","assets/"+uuid+"/history","work-orders/"+uuid+"/parts"]) assert.ok(reads.test("M23/maintenance/"+p),"GET "+p);
 for (const p of ["assets/"+uuid+"/holds","assets/"+uuid+"/calibrations","holds/"+uuid+"/release","work-orders/"+uuid+"/parts","work-orders/"+uuid+"/costs","work-orders/"+uuid+"/service-references"])
  assert.ok(writes.test("M23/maintenance/"+p),"POST "+p);
 // the component names exactly these route shapes and no others
 for (const frag of ['base+"holds?activeOnly=true&limit=100"','"assets/"+assetId+"/history?limit=20"','"work-orders/"+item.id+"/parts?limit=100"',
  '"assets/"+assetId+"/holds"','"holds/"+id+"/release"','"assets/"+assetRef+"/calibrations"','"/costs"'.slice(1,-1)]) assert.ok(src.includes(frag.replace(/^"\/costs"$/,"costs")),frag);
 assert.ok(src.includes('"work-orders/"+item.id+"/costs"')&&src.includes('"work-orders/"+item.id+"/service-references"'));
 assert.ok(src.includes('"M23/items/"+item.id+"/transitions"'));
 // no route outside the allowed set (planner/plan/policy writes stay unproxied)
 for (const bad of ["planner/","policies/","plans/","occurrences/"]) assert.ok(!src.includes(bad),"no "+bad);
});

test("every transition button maps to an action the screen flow permits and the server step list offers", () => {
 const used=[...src.matchAll(/action="([A-Z_]+)"/g)].map(x=>x[1]);
 assert.deepEqual([...new Set(used)].sort(),["ACTIVATE","COMMISSION","COMPLETE_WORK","RETIRE","RETURN_TO_SERVICE","VERIFY_WORK"]);
 const perScreen={"M23-S02":["COMMISSION","ACTIVATE"],"M23-S04":["COMPLETE_WORK"],"M23-S05":["RETURN_TO_SERVICE","RETIRE","VERIFY_WORK"]};
 for (const [s,a] of Object.entries(perScreen)) for (const x of a) assert.ok(flows[s].actions.includes(x),s+" "+x);
 assert.ok(src.includes("steps.find(s=>s.action===action)")&&src.includes("if(!step)return"),"absent step renders no submit control");
 assert.ok(src.includes("expectedVersion:item.version")&&src.includes("uuidV4()"),"optimistic version and idempotency key");
});

test("honesty: absent data is declared, nothing is self-attested, no clinical or invented values, no scope or identity fields sent", () => {
 for (const w of ["Supplier, warranty and installation date","Non consigné","never self-attested|jamais auto-attestées".split("|")[1]]) assert.ok((src+langText).includes(w),w);
 assert.ok(src.includes("T.independent")&&langText.includes("Réviseur indépendant"));
 assert.ok(!/cellId|facilityId|tenant|actorId|createdBy|lastActor|patient/i.test(src),"no scope, identity or patient fields");
 assert.ok(!/dangerouslySetInnerHTML|innerHTML|localStorage|sessionStorage|document\.cookie|\beval\(/.test(src));
 assert.ok(!/onClick=\{\(\)=>\{\s*\}\}|TODO|coming soon|placeholder/i.test(src),"no placeholder controls");
 // disposal vocabulary is the server's closed set
 assert.ok(src.includes('["SCRAP","RECYCLE","DONATE","RETURN_TO_SUPPLIER","TRANSFER"]'));
 assert.ok(langText.includes("Aucun")&&langText.includes("Chargement"));
});

test("date stamps use no hooks (they are called inside lists), and the holds read stays within the proxy limit", () => {
 const body=src.slice(src.indexOf("export function stamp"),src.indexOf("export function failure"));
 assert.ok(!/\buse[A-Z]/.test(body),"no hooks in stamp()");
 for (const m of src.matchAll(/limit=(\d+)/g)) assert.ok(Number(m[1])<=100,"proxy rejects limit "+m[1]);
});

test("accessibility: labelled controls, live regions for results, table regions named, language-bilingual labels", () => {
 assert.ok(src.includes("<KitField label={label}"),"labels come from the shared form kit");
 assert.ok(src.includes('role="status" aria-live="polite"'));
 assert.ok(src.includes('role="region" aria-label='));
 assert.ok(src.includes('scope="col"'));
 assert.ok(src.includes('aria-labelledby="m23-s02-h"')&&src.includes('aria-labelledby="m23-s04-h"')&&src.includes('aria-labelledby="m23-s05-h"'));
 // every submit button is gated on required input or busy state
 for (const b of src.match(/<button type="submit"[^>]*>/g)||[]) assert.ok(/disabled=/.test(b),b);
});

test("Issue #338: supplier, installation, warranty (S02) and work-order severity (S03) are wired end to end with the server field whitelist", () => {
 const catalog=read("services/operations-core/src/main/java/org/medicuria/operations/domain/ModuleCatalog.java");
 const m23=catalog.slice(catalog.indexOf('new Module("M23"'),catalog.indexOf('new Module("M25"'));
 for (const k of ["supplierName","installedOn","warrantyExpiresOn","severity"]) {
  assert.ok(m23.includes('"'+k+'"'),"server whitelist "+k);
  assert.ok(wb.includes('D("'+k+'"'),"workbench field "+k);
 }
 for (const k of ["supplierName","installedOn","warrantyExpiresOn"]) assert.ok(flows["M23-S02"].fields.includes(k)&&flows["M23-S01"].fields.includes(k),"S01/S02 flow "+k);
 assert.ok(flows["M23-S03"].fields.includes("severity"));
 // the S02 commissioning form sends them as OPTIONAL fields (never required, never defaulted to invented values)
 for (const k of ["supplierName","installedOn","warrantyExpiresOn"]) assert.ok(new RegExp('key:"'+k+'"[^}]*optional:true').test(src),"optional "+k);
 assert.ok(src.includes("s.optional||val(s.key).trim()"));
});

test("the equipment register and the workbench choose from the hospital's own M23 lists",()=>{
 const text=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const reg=text("apps/web/components/support-clinics/connections-18.ts"),bench=text("apps/web/components/OperationsWorkbench.tsx");
 assert.match(reg,/hospitalChoice\("hold_reasons"/);assert.match(reg,/hospitalChoice\("disposal_methods"/);assert.doesNotMatch(reg,/words\((HOLD_REASONS|DISPOSAL)/);
 assert.match(bench,/"M23\.requestCategory":"facility_categories"/);
});
