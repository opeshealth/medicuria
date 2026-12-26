/**
 * Possible duplicates, merges, the waiting list and doctor and room availability: the drawn page stands alone, and the earlier working screen, which
 * carries steps the drawn page has not, opens on its own with ?view=detailed. Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DRAWN_OVER,detailedPath} from "../apps/web/lib/app-shell/detailed-view.mjs";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const web=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
const page=web("app/workforce/clinical/[screenId]/page.tsx");

test("a drawn page never holds the earlier screen under it; that screen opens on its own at the same address",()=>{
 assert.deepEqual(DRAWN_OVER,{duplicates:"M01-S05",merges:"M01-S06",waitlist:"M02-S04",availability:"M02-S05"});
 for(const [drawn,id] of Object.entries(DRAWN_OVER)){
  assert.equal(detailedPath(id),screenPath(id)+"?view=detailed");
  assert.ok(page.includes('"'+id+'":"'+drawn+'"'),id+" is drawn on its catalogue address");
 }
 assert.doesNotMatch(page,/DrawnWithClassic/);
 assert.match(page,/asked\.view==="detailed"\|\|asked\.patientId\)return <DrawnWithDetailed backHref=\{home\}>\{old\}</);
 assert.match(page,/<DrawnWithDetailed detailedHref=\{detailedPath\(screenId\)\}><RecordsScreen screen=\{drawnRecords\}\/>/);
 assert.match(page,/<SchedulingWorkbench screen=\{screenId as SchedulingScreen\}\/>:<RegistryWorkbench screen=\{screenId as RegistryScreen\}\/>/);
});
test("the drawn pages at their own addresses lead to the earlier screen too",()=>{
 for(const p of ["records","scheduling"])assert.match(web("app/workforce/"+p+"/[screen]/page.tsx"),/<DrawnWithDetailed detailedHref=\{old\?detailedPath\(old\):undefined\}><RecordsScreen screen=\{screen\}\/>/,p);
});
test("a link that needs a step of the earlier screen opens that screen, not the drawn list",()=>{
 // The undo of a merge, the review of a patient handed over, the link of an emergency record, an offered slot, the time zone.
 const records=web("components/records/connections-21.ts");
 assert.doesNotMatch(records,/link\("M0(?:1-S0[56]|2-S0[45])"\)/);
 assert.match(records,/undoLink=\(\(\)=>\{const href=detailed\("M01-S06"\)/);
 assert.match(web("components/registry/PatientIdentityPanel.tsx"),/href=\{detailedPath\("M01-S05"\)\}/);
 assert.match(web("components/dashboards/triage/emergency/EdCase.tsx"),/href=\{detailedPath\("M01-S05"\)\}/);
 assert.match(web("components/dashboards/office/OfficeDashboard.tsx"),/push\("M02-S04"[^\n]*\{view:"detailed"\}\)/);
 assert.match(web("components/identity-and-access/admin-it/shared-settings.ts"),/href:detailedPath\(SHARED_ROWS\.tz\.screen\)/);
 // Inside the earlier screens the tabs and links stay among the earlier screens.
 for(const p of ["components/registry/RegistryWorkbench.tsx","components/scheduling/SchedulingWorkbench.tsx"])assert.doesNotMatch(web(p),/href=\{screenPath\((?:s\.id|x\.id|"M02-S0[45]"|"M01-S0[56]")\)\}/,p);
});
