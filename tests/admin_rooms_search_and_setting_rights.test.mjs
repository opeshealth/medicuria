// Rooms put into use, search words kept out of addresses, the billing officer's set-up page, access review wording, and who may change a setting.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";
import {SETTING_RIGHTS,settingRight,whoChanges} from "../apps/web/lib/facility-configuration/setting-rights.mjs";
import {forgetSearchWords,keepSearchWords,searchAddress,searchWords} from "../apps/web/lib/app-shell/search-words.ts";
import {actsFor,savedWords} from "../apps/web/lib/identity-and-access/admin-it/model.ts";
import {SPEC} from "../apps/web/lib/identity-and-access/admin-it/spec.ts";
import {MODULE_ROWS,shownValue,storedValue} from "../apps/web/lib/identity-and-access/admin-it/module-rows.mjs";

const read=f=>fs.readFileSync(new URL("../"+f,import.meta.url),"utf8");
const json=f=>JSON.parse(read(f));
const ok=permissions=>({ok:true,permissions});
const rooms=SPEC.screens.locations;

test("a saved choice is shown in the reader's language only; typed text is never cut",()=>{
 const saved={code:"A|B",name:"Salle 1 | étage",parent:"Medicine|Médecine",type:"Ward|Salle",from:"2026-12-23"};
 assert.deepEqual(savedWords(rooms.f,saved,"en"),{...saved,parent:"Medicine",type:"Ward"});
 assert.deepEqual(savedWords(rooms.f,saved,"fr"),{...saved,parent:"Médecine",type:"Salle"});
 const bindings=read("apps/web/lib/identity-and-access/admin-it/bindings/with-steps.ts");
 assert.match(bindings,/savedWords\(sc\?\.f\?\?\[\],st\.values,ctx\.lang\)/);
});

test("putting a room into use changes its state in the list and says what it does not do",()=>{
 const use=rooms.acts.find(a=>a.id==="use");
 assert.deepEqual([use.from,use.to],[["DRAFT"],"ACTIVE"]);
 const catalogue=json("services/operations-core/src/main/resources/admin-register-catalogue.json");
 assert.equal((catalogue.locations??catalogue.registers.locations).steps.use.to,"ACTIVE","the service records the same state");
 const bindings=read("apps/web/lib/identity-and-access/admin-it/bindings/with-steps.ts");
 const real=bindings.match(/const RECORD_IS_THE_STEP=new Set\(\[([^\]]*)\]\)/)[1];
 for(const step of ["use","retire","back"]){assert.ok(real.includes('"locations.'+step+'"'),step);assert.ok(bindings.includes('"locations.'+step+'":['),step+" is explained");}
 assert.match(bindings,/does not create a reception counter, a ward or a bed/);
 // A place of the hospital structure is put into use by its publication (two people), never by this button.
 const row={key:"x",st:"DRAFT",v:{},log:[],files:[]};
 assert.equal(actsFor(rooms,row,"admin").length,1);
 assert.equal(actsFor(rooms,{...row,fixed:true},"admin").length,0);
});

test("the words of a search are held in memory: the address carries a number that means nothing",()=>{
 const to=searchAddress("/workforce?desk=patients"," Marie Ngo +237 699 ");
 // The number is chosen by chance and may hold any digits, so its shape is checked: nothing but that number is in the address.
 assert.match(to,/^\/workforce\?desk=patients&search=[0-9a-f]{12}$/);
 assert.notEqual(searchAddress("/workforce?desk=patients"," Marie Ngo +237 699 "),to,"the number does not come from the words");
 const id=new URL(to,"https://x.invalid").searchParams.get("search");
 assert.equal(searchWords(id),"Marie Ngo +237 699");
 assert.equal(searchWords(id),"Marie Ngo +237 699","going back finds the same words");
 assert.equal(searchAddress("/workforce?desk=patients","  "),"/workforce?desk=patients");
 assert.equal(searchWords("unknown"),"","after a reload the page opens unfiltered");
 assert.equal(searchWords(null),"");
 const first=keepSearchWords("first");for(let i=0;i<40;i++)keepSearchWords("w"+i);
 assert.equal(searchWords(first),"","only the latest searches are held");
 const last=keepSearchWords("last");forgetSearchWords();assert.equal(searchWords(last),"","nothing is left for the next person");
});

test("no screen puts searched words in the page address",()=>{
 const shell=read("apps/web/components/app-shell/AppShell.tsx"),modal=read("apps/web/components/app-shell/GlobalSearchModal.tsx");
 for(const source of [shell,modal])assert.doesNotMatch(source,/q="?\s*\+\s*encodeURIComponent|q=\$\{encodeURIComponent/);
 assert.match(shell,/searchAddress\("\/workforce\?desk=patients",words\)/);
 assert.match(modal,/searchAddress\(patientsDesk \?\? patientSearchHref, query\)/);
 assert.match(shell,/forgetSearchWords\(\)/);
 // Sent before the page is ready, the browser would write a named field into the address itself.
 const form=shell.match(/<form className=\{styles\.search\}[\s\S]*?<\/form>/)[0];
 assert.doesNotMatch(form,/ name="/);
 assert.match(read("apps/web/components/dashboards/office/ReceptionPages.tsx"),/asked=searchWords\(ctx\.params\.get\("search"\)\)/);
 assert.match(read("apps/web/components/dashboards/office/ReceptionDesk.tsx"),/params\?\.get\("search"\)/);
});

test("the billing officer, who proposes prices and set-up, has a way to the page",()=>{
 const drawn=json("apps/web/lib/app-shell/role-nav.json").drawn;
 for(const job of ["JOB-BILLINGANDINSURANCEOFFICER","JOB-FINANCEMANAGER"]){
  const items=drawn[job].sections.flatMap(s=>s.items).filter(i=>i.ids?.includes("M19-S08"));
  assert.equal(items.length,1,job);assert.equal(items[0].en,"Billing setup");assert.equal(items[0].fr,"Paramètres de facturation");assert.ok(items[0].icon);
 }
});

test("a reviewer of access reads the steps of the access reviews, and other registers say who reads theirs",()=>{
 assert.equal(featureStatuses({operations:ok(["m33:read"])})["read.accessReviewSteps"],"available");
 assert.equal(featureStatuses({operations:ok(["m33:read"])})["read.adminSteps"],"role");
 assert.equal(featureStatuses({operations:ok(["m37:inbox"])})["read.accessReviewSteps"],"role");
 const store=read("services/operations-core/src/main/java/org/medicuria/operations/AdminStepStore.java");
 assert.match(store,/if\(!\("reviews"\.equals\(register\)&&a\.permissions\(\)\.contains\("m33:read"\)\)\)a\.require\("m31:read"\);/);
 assert.match(store,/AdminRecordStore\.requireKeeper\(a\)/,"recording a step is for those who keep the registers");
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/AdminRecordStore.java"),/a\.require\("m31:amend"\);\s*if\(Collections\.disjoint\(a\.permissions\(\),KEEPERS\)\)/);
 assert.match(read("apps/web/lib/identity-and-access/admin-it/bindings/with-steps.ts"),/mayRead\(register==="reviews"\?"accessReviewSteps":"adminSteps"\)/);
 const page=read("apps/web/components/identity-and-access/admin-it/Register.tsx");
 assert.doesNotMatch(page,/are not shown to your job/);
 assert.match(page,/IT administrator/);assert.match(page,/administrateur informatique/);
});

test("every setting with a form knows its right, the service that checks it and who holds it",()=>{
 const settings=json("apps/web/lib/facility-configuration/facility-settings.json").filter(s=>s.web.write&&!s.web.write.mayPath);
 assert.ok(settings.length>50);
 for(const s of settings){
  const right=settingRight(s.permission);assert.ok(right,s.key+" "+s.permission);
  assert.ok(whoChanges(s.permission,"en")&&whoChanges(s.permission,"fr"),s.key);
  assert.notEqual(whoChanges(s.permission,"en"),whoChanges(s.permission,"fr"));
 }
 assert.equal(whoChanges("unknown:right","en"),null);
});

test("a form is withheld only when the service said the right is missing, and never on a right with a longer name",()=>{
 const of=(service,permissions)=>featureStatuses({[service]:ok(permissions)});
 assert.equal(of("operations",["m19:config_read","m19:config_approve"])["set.m19:config"],"role");
 assert.equal(of("operations",["m19:config"])["set.m19:config"],"available");
 assert.equal(of("clinical",["patient:read"])["set.clinical:workflow_rules"],"role");
 assert.equal(featureStatuses({clinical:{ok:false,status:403}})["set.clinical:workflow_rules"],"role");
 for(const x of [{},{clinical:ok(null)},{clinical:{ok:false,status:503}}])assert.equal(featureStatuses(x)["set.clinical:workflow_rules"],"check");
 for(const right of Object.keys(SETTING_RIGHTS))assert.ok("set."+right in featureStatuses({}),right);
 const card=read("apps/web/components/facility-configuration/SettingsRegister.tsx");
 assert.match(card,/useMayChange\(settingRight\(s\.permission\)\)/);assert.match(card,/whoChanges\(s\.permission,locale\)/);
});

test("every drawn row of the settings page has one real value: in staff sign-in, or in the service it rules",()=>{
 const rows=SPEC.settings.flatMap(x=>x.rows.map(r=>r.k));
 for(const k of ["ema","rev","bk","keep","off"])assert.ok(rows.includes(k),k+" is drawn");
 const list=text=>[...text.matchAll(/"([a-z]+)"/g)].map(m=>m[1]).join();
 const page=list(read("apps/web/components/identity-and-access/admin-it/Pages.tsx").match(/const SETTING_KEYS=(\[.*?\])/)[1]);
 assert.equal(page,list(read("apps/web/lib/identity-and-access/workforce-proxy.mjs").match(/const SETTING_KEYS = (\[.*?\])/)[1]));
 assert.equal(page,list(read("services/staff-signin/src/main/java/org/medicuria/signin/AdminSettingsStore.java").match(/KEYS = List\.of\((.*?)\);/)[1]));
 for(const k of ["ema","rev"])assert.ok(page.split(",").includes(k),k);
 for(const [k,x] of Object.entries(MODULE_ROWS)){
  assert.ok(!page.split(",").includes(k),k+" has one source only");
  const service=x.base.includes("reliability")?"services/reliability-core/src/main/java/org/medicuria/reliability/FacilitySettings.java":"services/offline-sync-core/src/main/java/org/medicuria/offline/FacilitySettings.java";
  assert.ok(read(service).includes('"'+x.key+'"'),x.key);
 }
 assert.equal(featureStatuses({reliability:ok(["m40:support_request"])})["read.backupSettings"],"role");
 for(const [k,typed,stored] of [["bk","02:00",120],["bk","23:59",1439],["keep","30",30],["off","8",480],["off","1.5",90]]){
  assert.equal(storedValue(k,typed),stored);assert.equal(shownValue(k,stored),typed);
 }
 for(const [k,typed] of [["bk","24:00"],["bk",""],["keep","-1"],["keep","2.5"],["off","abc"]])assert.equal(storedValue(k,typed),null,k+" "+typed);
});
