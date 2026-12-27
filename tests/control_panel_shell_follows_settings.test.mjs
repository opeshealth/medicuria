// The app shell and the staff phone follow the settings of the control panel: language, hospital profile, screen lock.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {formBody} from "../apps/web/lib/identity-and-access/workforce-proxy.mjs";
import {createMobileScreenLock} from "../apps/web/lib/mobile-screen-lock.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const TOKEN="a".repeat(40),ask=(token=TOKEN)=>new Request("https://h.test/api/mobile/v1/screen-lock",{headers:token?{Authorization:"Bearer "+token}:{}});
const lock=(o={})=>createMobileScreenLock({verify:async()=>({sub:"u1"}),channel:()=>({url:"http://signin",secret:"s"}),fetcher:async()=>Response.json({unlockTries:3,idleMinutes:4,other:1}),...o});

test("the phone gets the hospital's lock settings and nothing else, only with a good token",async()=>{
 const ok=await lock()(ask());
 assert.equal(ok.status,200);assert.deepEqual(await ok.json(),{idleMinutes:4,unlockTries:3});
 assert.equal((await lock()(ask(null))).status,401);
 let asked=0;const fetcher=async()=>{asked++;return Response.json({idleMinutes:4});};
 assert.equal((await lock({verify:async()=>null,fetcher})(ask())).status,401);
 assert.equal((await lock({verify:async()=>{throw new Error("keys");},fetcher})(ask())).status,503,"a fault never signs the phone out");
 assert.equal(asked,0);
});
test("without a usable answer the phone is told so, never a made-up time",async()=>{
 for(const o of [{channel:()=>null},{fetcher:async()=>{throw new Error("down");}},{fetcher:async()=>new Response("",{status:500})},{fetcher:async()=>Response.json({idleMinutes:"4"})}])
  assert.equal((await lock(o)(ask())).status,503);
});
test("the phone cuts the person's choice to the hospital's time",()=>{
 const prefs=read("apps/workforce-mobile/src/profile/prefs.ts"),idle=read("apps/workforce-mobile/src/shell/IdleLock.tsx");
 assert.match(prefs,/Math\.min\(own \?\? DEFAULT_LOCK_MINUTES, hospital \?\? Infinity\)/);
 assert.match(idle,/followHospitalLock\(\)/);
 assert.match(read("apps/workforce-mobile/src/security/pin.ts"),/readKey\(HOSPITAL_TRIES_KEY\)\) \?\? '', 10\) \|\| MAX_PIN_ATTEMPTS/);
});
test("the server uses the hospital's language before the browser's, after the person's own choice",()=>{
 const server=read("apps/web/lib/app-shell/request-language.ts");
 const at=w=>server.lastIndexOf(w);
 assert.ok(at("LANGUAGE_PREFERENCE)")<at("HOSPITAL_LANGUAGE)")&&at("HOSPITAL_LANGUAGE)")<at("browserLanguage("));
 assert.match(read("apps/web/lib/app-shell/lang-sync.ts"),/document\.cookie = HOSPITAL_LANGUAGE/);
});
test("the sign-in page opens in the hospital's language when the person chose none",()=>{
 const own=read("apps/web/lib/app-shell/sign-in-language.ts"),at=w=>own.lastIndexOf(w);
 assert.ok(at("LANGUAGE_PREFERENCE)")<at("identity.defaultLanguage")&&at("identity.defaultLanguage")<at("requestLanguage()"));
 assert.match(read("apps/web/app/login/page.tsx"),/locale=await signInLanguage\(params\.lang\)/);
 assert.match(read("services/staff-signin/src/main/java/org/medicuria/signin/SignInServer.java"),/lang\(asked, HospitalIdentity\.current\(\)\.language\(\), accept\)/);
});
test("the form of the sign-in settings offers no value the service or the database refuses",()=>{
 const forms=JSON.parse(read("registers/facility-settings-forms.json")).forms,field=n=>forms.flatMap(f=>f.write.fields).find(x=>x.name==="values."+n);
 const store=read("services/staff-signin/src/main/java/org/medicuria/signin/AdminSettingsStore.java");
 assert.deepEqual([field("tpm").min,field("tpm").max],[20,300]);
 assert.deepEqual([field("try").min,field("try").max],[1,20]);
 assert.doesNotMatch(store,/_adminLockAfter/);assert.match(store,/admin_lock_after=GREATEST\(admin_lock_after,\?\+1\)/);
});
test("a page that stays open reads the lock time and the hospital profile again",()=>{
 assert.match(read("apps/web/components/app-shell/AppShell.tsx"),/\.finally\(retry\)/);
 assert.match(read("apps/web/components/app-shell/FacilitySeedProvider.tsx"),/refreshFacilityProfile\(\)/);
 assert.match(read("apps/web/components/facility-configuration/ProfileSection.tsx"),/void refreshFacilityProfile\(\);return "saved"/);
});
test("every value of the administration settings page is in the control panel",()=>{
 const forms=read("registers/facility-settings-forms.json");
 const keys=[...read("services/staff-signin/src/main/java/org/medicuria/signin/AdminSettingsStore.java").match(/KEYS = List\.of\(([^)]*)\)/)[1].matchAll(/"(\w+)"/g)].map(x=>x[1]);
 assert.ok(keys.length>15);
 assert.deepEqual(keys.filter(k=>!forms.includes('"values.'+k+'"')),[]);
});
test("a value moved to the control panel can be changed there, and is no longer called a value of the installation",()=>{
 const forms=JSON.parse(read("registers/facility-settings-forms.json")),all=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
 for(const key of ["m33.signin.triesPerMinutePerAddress","m33.emergencyAccess.requestJobs","m33.emergencyAccess.reviewHours","m34.audit.departmentMaxAgeHours","privacy.noticeText","privacy.noticeTextFr"]){
  const s=all.find(x=>x.key===key);
  assert.ok(s,key);assert.ok(!(key in forms.installation),key);assert.ok(["working","form_here"].includes(s.state),key);assert.ok(s.web.write||s.web.module,key);
 }
});
test("the hospital cannot be shut out by the sign-in tries, and the review of an emergency access stays",()=>{
 const sql=read("services/staff-signin/db/migration/V445__sign_in_tries_and_emergency_access.sql");
 assert.match(sql,/sign_in_tries_per_minute BETWEEN 20 AND 300/);assert.match(sql,/emergency_review_hours BETWEEN 1 AND 720/);
 const store=read("services/staff-signin/src/main/java/org/medicuria/signin/AdminSettingsStore.java");
 assert.match(store,/LEAST_TRIES = 20, MOST_TRIES = 300/);assert.match(store,/case "tpm" -> range\(v, LEAST_TRIES, MOST_TRIES\)/);
 const setting=JSON.parse(read("registers/facility-settings.d/sign-in-tries.json"))[0];assert.deepEqual([setting.min,setting.max],[20,300]);assert.match(store,/case "erh" -> range\(v, 1, 720\)/);
 assert.match(read("services/staff-signin/src/main/java/org/medicuria/signin/AdminSettingsController.java"),/opensOwnEmergencyAccess\(facility, actor, values\.get\("ejobs"\)\)\) return ownAccess/);
});
test("a list of jobs passes the web door, a longer text for another value does not",()=>{
 const id="00000000-0000-4000-8000-000000000001",jobs=Array(9).fill("JOB_SPECIALIST_DOCTOR").join(",");
 const sent=values=>formBody("/internal/workforce/settings/proposals",{commandId:id,reason:"A good reason",values},{adminId:id,facility:id});
 assert.equal(sent({ejobs:jobs}).form.get("ejobs"),jobs);
 assert.equal(sent({lock:"1".repeat(65)}).error,"invalid_request");
});
test("a setting of the patient portal given on the server reaches the service",()=>{
 const names=[...read("services/portal-core/src/main/resources/application.yml").matchAll(/MEDICURIA_PORTAL_SETTING_\w+/g)].map(x=>x[0]),compose=read("deploy/synthetic/compose.yaml");
 assert.deepEqual([...new Set(names)].filter(n=>!compose.includes(n+": ")),[]);
});
