// Owner order (13 and 14 December 2026): every undrawn screen is deleted; jobs without a drawing see only the "not drawn yet" page.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {isDrawnProfile,isKeptScreen,isRemovedRoute} from "../apps/web/lib/app-shell/drawn-scope.mjs";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("drawn jobs keep their screens, by designed menu and by hospital job", ()=>{
 for(const profile of ["R01","R06","R08","R11","R15","R25","R29","R19","JOB-DOCTOR","JOB-NURSE","JOB-RECEPTIONIST","JOB-PHARMACIST","JOB-LABORATORYSCIENTIST","JOB-CASHIER","JOB-STOREKEEPER","JOB-RADIOLOGIST"])
  assert.equal(isDrawnProfile(profile),true,profile);
});

test("undrawn and unknown jobs are not drawn", ()=>{
 for(const profile of ["R20","R23","R31","R36","R38","R39","R47","JOB-SURGEON","JOB-HROFFICER","JOB-MORTUARYATTENDANT","JOB-ITADMINISTRATOR",null,undefined,"","R99"])
  assert.equal(isDrawnProfile(profile),false,String(profile));
});

test("deleted screens answer not found at their address and below it", ()=>{
 assert.equal(isKeptScreen("M14-S01"),false);
 assert.equal(isRemovedRoute("/workforce/surgery/theatre-schedule"),true);
 assert.equal(isRemovedRoute("/workforce/surgery/theatre-schedule/"),true);
 assert.equal(isRemovedRoute("/workforce/fleet/configuration"),true);
});

test("drawn screens, patient safety screens, the portal and offline status stay", ()=>{
 for(const id of ["G-S01","G-S11","M01-S01","M13-S01","M11-S05","M19-S04","M07-S05","M17-P03-S02","M18-S01","M38-S01"])assert.equal(isKeptScreen(id),true,id);
 for(const route of ["/workforce","/workforce/laboratory/results","/portal/patient/patient-home","/workforce/allergies/allergy-status-correction"])assert.equal(isRemovedRoute(route),false,route);
});

test("the shell has no All work areas list and no platform switch; undrawn page folders are gone", ()=>{
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.doesNotMatch(shell,/data-shell-all-areas|allAreasToggle|setAllAreasOpen/);
 assert.doesNotMatch(shell,/<Link href="\/platform"/);
 assert.match(read("apps/web/app/workforce/layout.tsx"),/isDrawnProfile\(state\.roleProfile\)/);
 for(const folder of ["apps/web/app/platform","apps/web/app/ui/catalog","apps/web/app/workforce/integrations","apps/web/app/workforce/fleet","apps/web/app/workforce/reliability","apps/web/app/workforce/nutrition"])
  assert.equal(existsSync(new URL("../"+folder,import.meta.url)),false,folder);
});
