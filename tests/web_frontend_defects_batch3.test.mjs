// Frontend defects, batch 3: each checked on the source that ships. Not browser evidence.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {formReference,screens} from "../apps/web/lib/app-shell/workforce-routes.mjs";

const read=path=>readFileSync("apps/web/"+path,"utf8");

test("the verification QR box never prints an internal form code",()=>{
 const qr=read("components/print-marks/DocumentQrCode.tsx");
 assert.match(qr,/import \{formReference\} from "\.\.\/\.\.\/lib\/app-shell\/workforce-routes\.mjs";/);
 assert.ok(!qr.includes("<code>{templateId}</code>"),"the raw template id is not shown");
 assert.match(qr,/const shownCode = formReference\(templateId\);/);
 assert.match(qr,/\{shownCode \? \(/,"the code line is left out when the id is internal");
 assert.equal(formReference("DOC-M08-01"),"");
 assert.equal(formReference("P04"),"");
 assert.equal(formReference("REP-DAILY"),"REP-DAILY");
});

test("the prototype catalogue counts its screens from the catalogue, in the reader's language",()=>{
 const listing=read("app/ui/catalog/page.tsx"),details=read("app/ui/catalog/[screenId]/page.tsx"),gallery=read("app/ui/catalog/components/page.tsx");
 assert.ok(screens.length>=272);
 for(const [name,source] of Object.entries({listing,details,gallery})){
  assert.ok(!/\b261\b/.test(source),name+" still carries a fixed screen count");
  assert.ok(source.includes("catalogueScreens.length"),name+" reads the count from the catalogue");
 }
 assert.ok(!details.includes("implementedRoutes"),"no fixed short list of implemented routes");
 for(const [name,source] of Object.entries({listing,details})){
  assert.match(source,/const TEXT=\{\s*en:\{/,name);
  assert.match(source,/\n fr:\{/,name);
  assert.match(source,/await requestLanguage\(\)/,name);
  assert.ok(!/>[A-Z][a-z]+ [a-z][^<{}]*</.test(source.slice(source.indexOf("export default"))),name+" has English text written straight into the page");
  assert.deepEqual(source.slice(source.indexOf("export default")).match(/aria-label="[^"]*"/g)??[],[],name);
 }
 const keys=block=>[...block.matchAll(/\n  ([A-Za-z0-9]+):/g)].map(m=>m[1]).sort();
 for(const source of [listing,details]){
  const en=source.slice(source.indexOf(" en:{"),source.indexOf("\n fr:{")),fr=source.slice(source.indexOf("\n fr:{"),source.indexOf("} as const"));
  assert.ok(keys(en).length>5);
  assert.deepEqual(keys(fr),keys(en),"every English string has a French one");
 }
});

test("the catalogue is still closed in production by the one rule in its layout",()=>{
 assert.match(read("app/ui/catalog/layout.tsx"),/if\(!prototypeCatalogEnabled\(process\.env\)\)\{?\s*notFound\(\)/);
});

test("guards for defects repaired earlier: triage row actions, nurse search names, diagnosis suggestions",()=>{
 const triage=read("app/workforce/clinical/TriageQueueWorkspace.tsx");
 // Drawn row (3-nurse.html): one button per row; the links to reassess, the chart and the bed board are in the patient's next-steps panel.
 const actions=triage.slice(triage.indexOf('<section id="m03-focused"'),triage.indexOf("<ListTools"));
 for(const target of ['screenPath("M03-S04")','screenPath("M05-S01")','screenPath("M04-S04")'])assert.ok(actions.includes("<Link className=\"button-secondary\" href={")&&actions.includes(target),target);
 assert.ok(triage.includes('<td data-label={t.actions}>{rowActions(r,"row")}</td>'));
 const nurse=read("components/dashboards/nurse/NurseDashboard.tsx");
 assert.deepEqual(nurse.match(/<label[^>]*aria-label=/g)??[],[],"no accessible name on a wrapping label");
 assert.ok((nurse.match(/<input type="search" aria-label=\{/g)??[]).length>=5);
 const drawers=read("components/consultation/ConsultationDrawers.tsx");
 assert.ok(!drawers.includes('role="listbox"'));
 assert.ok(!drawers.includes("ICD-10 presets"));
 assert.ok(drawers.includes('role="group" aria-label={fr?"Diagnostics CIM-10 proposés":"Suggested ICD-10 diagnoses"}'));
 // The printed document title sits in the universal letterhead title box, one level under the drawer heading.
 assert.ok(drawers.indexOf("<h2>")>0&&drawers.indexOf("<h2>")<drawers.indexOf("<PrintTitle level=\"h3\""),"the drawer heading comes before the document heading");
});
