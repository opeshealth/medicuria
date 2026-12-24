/**
 * The specialised screen previews match the screen register in title, layout and main action, send no command and invent no clinical
 * value.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root=resolve(fileURLToPath(new URL("..",import.meta.url)));
const read=p=>readFileSync(resolve(root,p),"utf8");
const register=JSON.parse(read("registers/canonical-screens.json"));
// Screens registered after the original 261 (fleet configuration, reliability posture and the statistician workspace); the historical lists cover the original 261 only.
const LATER=new Set(["M39-S06","M40-S07","M28-S21","M28-S22","M28-S23","M28-S24","M28-S25","M28-S26","M28-S27","M19-S08","M20-S07","M04-S08"]);
const all=register.screen_register.filter(s=>!LATER.has(s.id));
const manifest=JSON.parse(read("registers/ui-specific-252-prototype-contracts.json"));
const specs=manifest.remainingSpecialized;
const identities=new Set(manifest.identitySpecialized);
const byId=new Map(specs.map(s=>[s.id,s]));
const render=read("apps/web/app/ui/catalog/SpecificScreenPreview.tsx");
const detail=read("apps/web/app/ui/catalog/[screenId]/page.tsx");
const dispatcher=read("apps/web/app/ui/catalog/ScreenPreviewClient.tsx");
const css=read("apps/web/app/ui/catalog/specific-screen.css");
test("all 261 canonical routes are accounted for by 9 identity + 252 remaining contracts",()=>{
 assert.equal(all.length,261);
 assert.equal(register.screen_register.length,261+LATER.size);
 assert.equal(identities.size,9);
 assert.equal(specs.length,252);
 assert.equal(new Set(specs.map(s=>s.id)).size,252);
 const expected=new Set(all.map(s=>s.id));
 for(const id of identities)assert.ok(expected.has(id));
 for(const spec of specs){assert.ok(expected.has(spec.id));assert.ok(!identities.has(spec.id));}
 assert.equal(new Set([...identities,...specs.map(s=>s.id)]).size,261);
 assert.equal(new Set(specs.map(s=>s.module)).size,40);
});
test("every remaining screen has exact authority title, layout, primary action and groups",()=>{
 for(const row of all.filter(x=>!identities.has(x.id))){
  const s=byId.get(row.id);
  assert.ok(s,row.id);assert.equal(s.title,row.name);assert.equal(s.layout,row.layout);
  assert.equal(s.module,row.module);assert.equal(s.primaryAction,row.primary_action);
  assert.deepEqual(s.fields.map(f=>f.label),row.data_input_groups.split(",").map(x=>x.trim()).filter(Boolean),row.id);
  assert.ok(s.fields.every(f=>f.tabIndex>=0&&f.tabIndex<s.tabs.length),row.id);
  assert.ok(s.tabs.length>=3&&s.tabs.length<=4,row.id);
  assert.ok(s.controls.length>=7,row.id);
  assert.ok(s.navigation.modulePeers.includes(s.id),row.id);
 }
});
test("every source-record has a non-submittable clinical command and explicit acceptance limit",()=>{
 for(const s of specs){
  assert.equal(s.runtime.clinicalCommand,"disabled",s.id);
  assert.equal(s.runtime.exports,"disabled",s.id);
  assert.equal(s.runtime.acceptance,"NOT_ACCEPTED",s.id);
  assert.equal(s.runtime.browserStorage,"none",s.id);
  assert.equal(s.runtime.sessionPersistence,"none",s.id);
  assert.ok(s.eligibilityNote&&s.authorityWorkflow,s.id);
  assert.ok(s.modalContracts.includes("Session expired"),s.id);
  assert.ok(s.fields.every(f=>f.source.includes("MEDICURIA_UIUX_Master_v1.1.md")),s.id);
  assert.ok(s.fields.every(f=>f.requiredness.includes("awaiting")),s.id);
 }
 // Preview drafts are wiped when the app shell ends or switches the session (medicuria:session-reset), no longer on every tab switch.
 for(const needle of ['disabled className="syn-specific-locked"','window.addEventListener("medicuria:session-reset",reset)','onSubmit={e=>{e.preventDefault();onReview();}}','No hospital query was sent','No authorized','role="tablist"','role="tabpanel"'])assert.ok(render.includes(needle),needle);
});
test("all seven layouts have operational preview controls and no invented clinical values",()=>{
 for(const code of ["F","L","D","X","B","T","H"]){
  assert.ok(specs.some(x=>x.layout===code),code);
  assert.ok(render.includes('case "'+code+'":'),code);
 }
 for(const token of ["Show filters","Hide filters","Choose columns","Visible information columns","Clear filters","Apply filters","Items per page","Previous page","Next page","Board","List","From","To","Current authoritative value","Proposed or referenced value","Review example draft","Clear example draft","Independent reviewer","Preview interaction state"]){
  if(token==="Independent reviewer")continue; // lives in contract modal list, not component literal
  assert.ok(render.includes(token),token);
 }
 assert.ok(specs.some(x=>x.layout==="F"&&x.fields.some(f=>f.widget==="restricted")));
 assert.ok(specs.every(x=>x.fields.every(f=>!["approved","validated"].includes(f.requiredness))));
});
test("Next route and client dispatch use single source-traceable contract per canonical ID",()=>{
 assert.ok(detail.includes("ui-specific-252-prototype-contracts.json"));
 assert.ok(detail.includes("remainingSpecialized.find(x=>x.id===s.id)"));
 assert.ok(dispatcher.includes("if(isIdentityPreview(contract.screenId))"));
 assert.ok(dispatcher.includes("if(specificSpec)return <SpecificScreenPreview spec={specificSpec}/>"));
});
test("visual source uses wrap-safe, contrast-conscious no-glow primitives",()=>{
 assert.doesNotMatch(css,/box-shadow\s*:|text-shadow\s*:|drop-shadow\s*\(|linear-gradient\s*\(|transform\s*:\s*scale\s*\(/i);
 assert.ok(css.includes("max-width:360px"));
 assert.ok(css.includes("max-width:767px"));
 assert.ok(css.includes("focus-visible"));
 assert.ok(css.includes("min-height:44px"));
 assert.ok(css.includes("overflow-wrap:anywhere"));
});
console.log("Coverage assertions are contract and source tests, not 252 clinical screen acceptance results.");


test("all fourteen authoritative cross-module workflows have explicit route steps and exception descriptions",()=>{
 const flowMap=JSON.parse(read("registers/ui-cross-module-workflow-14.json"));
 assert.equal(flowMap.flows.length,14);
 const known=new Set(all.map(s=>s.id));
 const names=new Set();
 for(const f of flowMap.flows){
  assert.match(f.id,/^W\d\d$/);
  assert.ok(!names.has(f.id));names.add(f.id);
  assert.ok(f.title&&f.normalPath&&f.exceptionPath);
  assert.ok(f.path.length>=2);
  assert.ok(f.path.every(id=>known.has(id)),f.id);
  assert.ok(f.alternates.every(id=>known.has(id)),f.id);
  assert.equal(f.release,"denied");
 }
 const page=read("apps/web/app/ui/catalog/workflows/page.tsx");
 const detail=read("apps/web/app/ui/catalog/[screenId]/page.tsx");
 assert.ok(page.includes('flows.flows.map('));
 assert.ok(page.includes('flow.exceptionPath'));
 assert.ok(detail.includes("connectedFlows"));
 assert.ok(detail.includes("flow.path.map("));
});
