// One control panel (owner, 26 December 2026; drawing 23): the director, the deputy, the hospital administrator and the IT administrator open the same address.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canOpen,pageFor,roleForProfile} from "../apps/web/lib/identity-and-access/admin-it/model.ts";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json")),DIR="apps/web/components/analytics/director/";
const PANEL="/workforce/facility/facility-hierarchy?view=settings";
const items=key=>nav.drawn[key].sections.flatMap(s=>s.items);

test("the four jobs have one line to the control panel, with the same words, icon and address",()=>{
 for(const key of ["R38","R38D","R39","JOB-ITADMINISTRATOR"]){
  assert.deepEqual(items(key).filter(i=>i.href===PANEL||i.en==="Control panel"),[{en:"Control panel",fr:"Panneau de contrôle",icon:"Settings",href:PANEL,area:"M29",match:"exact"}],key);
  assert.equal(items(key).filter(i=>/director\?view=settings/.test(i.href??"")).length,0,key);
 }
 assert.equal(items("R38A").some(i=>i.href===PANEL),false,"the acting director has no settings line, as drawn");
});
test("the page gives the director the administrators' panel, and only the registers beside it",()=>{
 assert.equal(roleForProfile("R38","settings"),"director");assert.equal(pageFor("M29-S01","settings"),"settings");assert.ok(canOpen("director","settings"));
 assert.match(read("apps/web/app/workforce/clinical/[screenId]/page.tsx"),/\(isRegister\(page\)\|\|page==="settings"\)&&canOpen\("director",page\)/);
});
test("no page of the director links to the old settings page, and the old address leads to the panel",()=>{
 const shared=read(DIR+"shared.tsx"),old=read(DIR+"HospitalSettings.tsx");
 assert.match(shared,/CONTROL_PANEL=screenPath\("M29-S01"\)\+"\?view=settings"/);assert.match(shared,/CONTROL_PANEL\+"&section=approvals"/);
 assert.match(old,/router\.replace\(to\)/);assert.doesNotMatch(old,/SetupPage|Read only here/);
});
test("what the director did on the old page exists in the panel",()=>{
 const extras=read("apps/web/components/facility-configuration/control-panel/DirectorExtras.tsx");
 for(const x of ["PROFILE+\"/changes\"","\"/decision\"","governance/approvals-policy","director-fees"])assert.ok(extras.includes(x),x);
 const settings=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),work=settings.find(s=>s.key==="authority.workByJobAllowed");
 assert.equal(work.web.write.path,"/api/diagnoses/proxy/settings/work-by-job");assert.equal(work.web.write.mayPath,"mayChange");
 assert.ok(settings.some(s=>s.key==="two_signatures_above_minor"&&s.web.module));
});
