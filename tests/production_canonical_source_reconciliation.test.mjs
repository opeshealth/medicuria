/**
 * Screens, modules and addresses come from the registers: one address per screen, and other addresses only redirect.
 * Needs no database, browser or running service.
 */
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(path,"utf8");
// Screens registered after the original 261 (fleet configuration, reliability posture and the statistician workspace); the historical lists cover the original 261 only.
const LATER=new Set(["M39-S06","M40-S07","M28-S21","M28-S22","M28-S23","M28-S24","M28-S25","M28-S26","M28-S27","M19-S08","M20-S07","M04-S08"]);
const register=JSON.parse(read("registers/canonical-screens.json")).screen_register;
const canonical=register.filter(x=>!LATER.has(x.id));
const modules=JSON.parse(read("registers/canonical-modules.json")).module_register;
const routes=JSON.parse(read("registers/screen-routes.json")).screens;
const status=JSON.parse(read("registers/screen-status-matrix.json")).items;
const expected=["M02-S01","M02-S02","M02-S03","M02-S04","M02-S05","M16-S01","M16-S02","M16-S03","M16-S04","M16-S05","M35-S01","M35-S02","M35-S03","M35-S04","M35-S05","M35-S06"];
test("Canonical registry never creates extra screens or changes module assignments",()=>{
 assert.equal(canonical.length,261);assert.equal(register.length,261+LATER.size);assert.equal(modules.length,40);
 for(const x of register.filter(x=>LATER.has(x.id)))assert.ok(["M04","M19","M20","M28","M39","M40"].includes(x.module),x.id);
 assert.equal(new Set(canonical.map(x=>x.id)).size,261);
 assert.deepEqual(canonical.filter(x=>["M02","M16","M35"].includes(x.module)).map(x=>x.id).sort(),expected);
});
test("One authoritative application URL per integrated screen; alternative routes only redirect",()=>{
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 for(const id of ["M02","M16","M35"])assert.ok(page.includes('screen.module==="'+id+'"'));
 for(const [mod,slug] of [["M02","scheduling"],["M16","referrals"],["M35","integrations"]]){
  const alt=read("apps/web/app/workforce/"+slug+"/[screen]/page.tsx");
  assert.ok(alt.includes('redirect(screenPath(screen))'));
  assert.ok(!alt.includes("Workbench"));
  const ui=read("apps/web/components/"+slug+"/"+(mod==="M02"?"Scheduling":mod==="M16"?"Referral":"Integration")+"Workbench.tsx");
  // UI rules 1.1: the workbench has no menu of its own; the one sidebar links its screens from the catalogue.
  // Whatever the workbench still links to must be a canonical path, never the alternative route.
  assert.ok(!/["'`]\/workforce\//.test(ui),slug+" workbench links screens only through screenPath, never a literal route");
 }
 for(const id of expected){
  const route=routes.find(x=>x.screen_id===id);
  assert.equal(route.route,screenPath(id));
  assert.equal(route.implementation_status,"source_api_workflow_ci_verified_unaccepted");
  const st=status.find(x=>x.id===id);
  assert.equal(st.implemented,true);
  assert.equal(st.tested,true);
  assert.equal(st.accepted,false);
 }
});
test("Canonical display module labels are derived from authority register, not stale hard-coded module names",()=>{
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.ok(!page.includes('M16:"Maternal'));
 assert.ok(!page.includes('M35:"Quality'));
});

test("All preserved Claude, operations, privacy and audit sources render through canonical paths",()=>{
 const ids=["M24-S01","M24-S02","M24-S03","M24-S04","M24-S05","M24-S06","M26-S01","M26-S02","M26-S03","M26-S04","M28-S01","M28-S02","M28-S03","M28-S04","M28-S05","M30-S01","M30-S02","M30-S03","M30-S04","M30-S05","M32-S01","M32-S02","M32-S03","M32-S04","M32-S05","M34-S01","M34-S02","M34-S03","M34-S04","M34-S05","M21-S01","M21-S02","M21-S03","M21-S04","M21-S05","M21-S06","M22-S01","M22-S02","M22-S03","M22-S04","M22-S05","M23-S01","M23-S02","M23-S03","M23-S04","M23-S05","M25-S01","M25-S02","M25-S03","M25-S04","M25-S05","M29-S01","M29-S02","M29-S03","M29-S04","M31-S01","M31-S02","M31-S03","M31-S04","M31-S05","M31-S06","M37-S01","M37-S02","M37-S03","M37-S04","M27-S01","M27-S02","M27-S03","M27-S04","M27-S05"];
 assert.equal(ids.length,70);assert.equal(new Set(ids).size,70);
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 for(const x of ["M24-S01","M26-S01","M28-S02","M30-S05","M32","M34","M27"])
  assert.ok(page.includes(x)||page.includes('screen.module==="'+x+'"'),x);
 for(const id of ids){
  const route=routes.find(x=>x.screen_id===id);
  assert.equal(route.route,screenPath(id));
  assert.equal(status.find(x=>x.id===id).accepted,false);
 }
 const legacy=read("apps/web/app/workforce/operations/[module]/[screen]/page.tsx");
 assert.ok(legacy.includes('redirect(screenPath(screen))'));
});
