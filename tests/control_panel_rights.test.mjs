// The hospital administrator, the hospital director and the IT administrator see and act on every hospital setting (owner, 26 December 2026), and nobody else's work
// comes with it: no care, no payment, no patient record. Every setting of the register is tried with the rights the installed jobs really hold.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {SETTING_RIGHTS,settingRight} from "../apps/web/lib/facility-configuration/setting-rights.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n"),INIT="deploy/synthetic/init/";
const lines=p=>read(INIT+p).split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
const all=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),settings=Array.isArray(all)?all:all.settings;

/** The rights of every persona, from the four lists an installation reads, without the ones taken back later. */
const held=(()=>{
 const seed=read(INIT+"secrets.sh"),names={},out=new Map(),give=(k,l)=>out.set(k,new Set([...(out.get(k)??[]),...l.filter(Boolean)]));
 for(const [,k,n] of seed.matchAll(/^([a-z0-9]+)\|[^|\n]*\|\$([A-Z0-9_]+)\|/gm))names[n]=k;
 for(const [,n,k] of seed.matchAll(/^\s*([A-Z][A-Z0-9_]*)=\$\(grep '\^([a-z0-9]+)\|'/gm))names[n]??=k;
 for(const [,k,e] of seed.matchAll(/^([a-z0-9]+)\|[^|\n]*\|[^|\n]*\|\$TENANT\|\$FACILITY\|\$CELL\|(.*)$/gm))give(k,e.split(";").flatMap(x=>(x.split("=")[1]??"").split(",")));
 for(const [,n,l] of seed.matchAll(/^grant\.\d+\.actor=\$([A-Z0-9_]+)\n(?:grant\.\d+\.(?:tenant|facility)=.*\n)*grant\.\d+\.capabilities=(.*)$/gm))give(names[n]??n,l.split(","));
 for(const [,k,,a,p] of lines("personas.catalog"))if(a!=="existing")give(k,(p??"").split(","));
 for(const [k,,,p] of lines("pilot-roles.catalog"))give(k,p.split(","));
 for(const [k,,p] of lines("retired-grants.catalog"))out.get(k)?.delete(p);
 return out;
})();
const members=new Map(lines("job-accounts.catalog").map(([j,,m])=>[j,m.split(";")[0].split(",")]));
const job=j=>new Set(members.get(j).flatMap(m=>[...(held.get(m)??[])]));
// The hospital administrator has no staff job of its own: the account holds the persona orgeditor, which is also part of the IT administrator's job.
/** The rights made for the settings alone. */
const SPLIT=["imaging:settings_propose","imaging:settings_approve","consultation:settings_manage","bed:settings_manage","m24:settings_manage","m32:settings_manage","m33:settings_manage","m31:settings_approve","m36:settings_decide","m37:settings_manage"];
const THREE={administrator:held.get("orgeditor"),director:job("jobhospitaldirector"),it:job("jobitadministrator")};

/** Not a right of a job: decided by a row in the staff sign-in database, or by who installs the server. */
const NOT_A_RIGHT=/^(deployment \(|emergency access reviewer$|grant administrator with approval authority$)/;

test("every setting of the hospital can be changed by each of the three",()=>{
 assert.ok(settings.length>700);
 const missing=[];
 for(const s of settings){
  if(NOT_A_RIGHT.test(s.permission))continue;
  assert.ok(settingRight(s.permission),s.key+": the page does not know the right "+s.permission);
  // Where a second person decides, each of the three proposes and decides, so that any two of them are enough.
  const steps=["propose:"+s.permission,"decide:"+s.permission].filter(settingRight);
  for(const step of steps.length?steps:[s.permission]){
   const anyOf=SETTING_RIGHTS[step][3]??[step];
   for(const [who,rights] of Object.entries(THREE))if(!anyOf.some(r=>rights.has(r)))missing.push(who+" "+s.key+" "+step);
  }
 }
 assert.deepEqual(missing,[]);
});
test("where a right opened more than settings, the three jobs hold the one for the settings alone",()=>{
 for(const [who,rights] of Object.entries({...THREE,acting:held.get("actingdirector")})){
  for(const r of SPLIT)assert.ok(rights.has(r),who+" "+r);
  // The settings pages read with the settings rights: the lists of stock, buying, equipment and appointments did not come with them. The director read them before.
  if(who==="administrator"||who==="it")for(const r of ["m02:read","m02:read_patient","m21:read","m22:read","m23:read","m31:approve","m36:policy_decide"])assert.ok(!rights.has(r),who+" "+r);
  // consultation:manage and bed:manage stay with the administrator, who held them before.
  for(const r of ["imaging:config-draft","imaging:config-approve","imaging:read","m32:case_review","m24:roster_manage","m33:staff_account_approve",...(who==="director"||who==="acting"?["consultation:manage","bed:manage","m33:account_onboard"]:[])])
   assert.ok(!rights.has(r),who+" "+r);
 }
});
/** A route that opens with a right for the settings alone, and the ones beside it that must not. */
test("each of these rights opens the settings routes of its service and nothing beside them",()=>{
 const java=p=>read("services/"+p),C="clinical-core/src/main/java/org/medicuria/";
 const imaging=java(C+"imaging/ImagingJdbc.java");
 const body=(src,name)=>{const at=src.search(new RegExp(" public [^\\n;]*\\b"+name+"\\("));assert.ok(at>=0,name);return src.slice(at,at+700);};
 for(const m of ["draftConfig","approveConfig","retireConfig","listConfig","imagingSettingsView","changeImagingSettings"])assert.match(body(imaging,m),/SETTINGS_(?:PROPOSE|APPROVE)/,m);
 for(const m of ["proposePatientIdentifier","list","patientList","detail"])assert.doesNotMatch(body(imaging,m).split("\n").slice(0,3).join("\n"),/SETTINGS_/,m);
 assert.equal(imaging.match(/SETTINGS_(?:PROPOSE|APPROVE)\b/g).length,2+1+1+1+2+2+1,"no other imaging route opens with them");
 const count=(p,re)=>(java(p).match(re)??[]).length;
 assert.equal(count(C+"triage/ConsultationHttpHandler.java",/\bSETTINGS\b/g),1+2);
 assert.equal(count(C+"triage/ConsultationArrivalHttpHandler.java",/ConsultationHttpHandler\.SETTINGS\b/g),2);
 assert.match(java(C+"triage/QueueCallHttpHandler.java"),/if\(settings\)need\(a,ConsultationHttpHandler\.MANAGE,ConsultationHttpHandler\.SETTINGS\);else need\(a,ConsultationHttpHandler\.MANAGE\);/);
 const rules=java("privacy-core/src/main/java/org/medicuria/privacy/Rules.java");
 assert.doesNotMatch(rules.match(/OFFICE=Set\.of\(([^;]*);/)[1],/SETTINGS|settings_manage/,"the office's lists name patients");
 const signin=java("staff-signin/src/main/java/org/medicuria/signin/StaffAdminController.java");
 assert.equal((signin.match(/\bSETTINGS_RIGHT\b/g)??[]).length,2,"only the settings page asks for it");
});
/** The two rights m31:approve and m37:approve also decide about people: their signing keys, and whether they want messages. */
/** The administrator and IT read and change settings; the daily work behind the full rights stays with the director and the department (security review, 27 December 2026). */
test("the administrator and IT change the settings of theatre, purchasing, stores and maintenance, and none of their work",()=>{
 const four=["m14","m21","m22","m23"].map(m=>m+":settings_manage"),work=["m14:configure","m21:configure","m22:configure","m22:reorder","m23:configure","m23:pm_propose","m23:pm_approve","m31:publish","m37:activate"];
 for(const who of ["administrator","it"]){for(const r of four)assert.ok(THREE[who].has(r),who+" "+r);for(const r of work)assert.ok(!THREE[who].has(r),who+" "+r);}
 assert.ok(!THREE.administrator.has("m37:redrive"));
 // The director loses nothing.
 for(const has of [THREE.director,held.get("actingdirector")])for(const r of [...work,"m37:redrive"])assert.ok(has.has(r),r);
 const O="services/operations-core/src/main/java/org/medicuria/operations/",uses=(f,r)=>(read(O+f+".java").match(new RegExp('"'+r+'"',"g"))??[]).length;
 assert.deepEqual([uses("ProcurementCodeService",four[1]),uses("ProcurementGovernanceService",four[1]),uses("StockControlService",four[2]),uses("MaintenanceService",four[3]),uses("M14Service",four[0])],[3,3,2,3,2]);
 for(const f of ["ProcurementOfficeService","ProcurementFormsService","StockOfficeService","StockOfficeFormsService","StockOfficeCommandsService","StockRequestService","StockLifecycleService","M14CssdService"])
  assert.doesNotMatch(read(O+f+".java"),/:settings_manage"/,f+": budgets, contracts, stock items and requests are not settings");
 assert.match(read(O+"MaintenanceService.java"),/proposePlan\([^{]*\{\s*a\.require\("m23:pm_propose"\)/);
});
test("signing keys, personal message choices, follow-ups and device keys stay with the earlier rights",()=>{
 const java=p=>read("services/"+p),O="operations-core/src/main/java/org/medicuria/operations/";
 const after=(src,sig,n=700)=>{const at=src.indexOf(sig);assert.ok(at>=0,sig);return src.slice(at,at+n);};
 const sign=java(O+"NativeSigningService.java");
 for(const m of ["saveSettings(","decideSettings(","savePrintSettings("])assert.match(after(sign,"Map<String,Object> "+m),/a\.requireAny\("m31:approve",SETTINGS_APPROVE\)/,m);
 assert.equal(sign.match(/SETTINGS_APPROVE\b/g).length,1+1+3,"no key and no signature opens with it");
 const notify=java(O+"NotificationDeliveryService.java");
 assert.match(after(notify,"public void setPreference("),/a\.require\("m37:approve"\)/);
 for(const m of ["putDoctorOnDutyRole(","registerTemplate(","listTemplates("])assert.match(after(notify,m),/requireAny\("m37:approve",SETTINGS\)/,m);
 const devices=java(O+"devices/M36Service.java");
 assert.match(devices,/decide\(a,"m36:policy_decide","m36_gateway_keys"/);
 assert.match(java("scheduling-core/src/main/java/org/medicuria/scheduling/FollowUpStore.java"),/m02:read/);
 assert.doesNotMatch(java("scheduling-core/src/main/java/org/medicuria/scheduling/FollowUpStore.java"),/m02:facility_settings/,"names and phones are not a setting");
 const plan=java("scheduling-core/src/main/java/org/medicuria/scheduling/SchedulingStore.java");
 assert.equal(plan.match(/settingsReader\(a\);/g).length,4);
 for(const m of ["facility","receptionPublish","doctorAppointments","staffResources"])assert.match(plan,new RegExp(" "+m+"\\(Actor a\\)\\{\\r?\\n  settingsReader\\(a\\);"),m);
});
test("nobody of the three counts as the laboratory manager, who may approve a proposal of their own",()=>{
 const rule=read("services/clinical-core/src/main/java/org/medicuria/laboratory/LabSettingsService.java").match(/static boolean isManager\([\s\S]*?\n \}/)[0];
 const [,,...bench]=[...rule.matchAll(/"(lab:[a-z_]+)"/g)].map(m=>m[1]),seed=read(INIT+"secrets.sh"),manager=members.get("joblaboratorymanager");
 assert.deepEqual(bench,["lab:result_enter","lab:verify"]);
 for(const [who,rights] of Object.entries({...THREE,acting:held.get("actingdirector")}))for(const r of bench)assert.ok(!rights.has(r),who+" "+r);
 // The laboratory manager's job contains both bench jobs, whose rights the first installation writes under their variable names.
 assert.ok(manager.includes("labtech")&&manager.includes("labverifier"));
 assert.match(seed,/^\$LABTECH\|.*\blab:result_enter\b/m);assert.match(seed,/^\$LABVERIFIER\|.*\blab:verify\b/m);
});
test("the approving half is held too, in the services the register does not name",()=>{
 for(const [who,rights] of Object.entries(THREE))for(const r of ["m14:configure_approve","m15:policy_approve","m19:config_approve","m18:portal_settings_approve","m20:payer_activate","bed:round_frequency:approve"])assert.ok(rights.has(r),who+" "+r);
});
test("the server, backups and links pages open for the three; approving a restore is given to no administrator",()=>{
 for(const [who,rights] of Object.entries(THREE))for(const r of ["m40:server_health_read","m40:health_read","m40:telemetry_read","m40:backup_read","m40:backup_create","m40:backup_destination_manage","m40:policy_manage",
  "clinical:hand_offs","pharmacy.admin_request.handle","m37:deliver","programmes:outbox:read","programmes:exceptions:read","programmes:connection:read","m28:report_read","m35:read"])assert.ok(rights.has(r),who+" "+r);
 for(const who of ["administrator","it"])assert.ok(!THREE[who].has("m40:restore_approve"),who);
});
test("the acting director holds the same setting rights as the director",()=>{
 // Human Resources settings: one of several rights is enough there, and hr_settings_who_changes.test.mjs tries both directors.
 const own=held.get("hospitaldirector"),acting=held.get("actingdirector");
 const rights=Object.values(SETTING_RIGHTS).flatMap((r,i)=>r[3]??[Object.keys(SETTING_RIGHTS)[i]]);
 assert.deepEqual([...new Set(rights)].filter(r=>own.has(r)&&!acting.has(r)&&!r.startsWith("m24:")),[]);
});

// ---- the rights this decision added ----
const sql=read("services/identity/db/job_roles_added_rights_v4.sql"),undo=read("services/identity/undo/U_job_roles_added_rights_v4_2026-12-26.sql");
const rowsOf=text=>Object.fromEntries([...text.matchAll(/\('(JOB_[A-Z_]+)',ARRAY\[([^\]]*)\]/g)].map(m=>[m[1],[...m[2].matchAll(/'([^']+)'/g)].map(x=>x[1])]));
test("a hospital that is already installed receives the same rights once, and the undo names the same ones",()=>{
 const rows=rowsOf(sql);
 assert.deepEqual(Object.keys(rows).sort(),["JOB_FINANCE_MANAGER","JOB_HOSPITAL_DIRECTOR","JOB_IT_ADMINISTRATOR"]);
 // The finance manager issues a draft somebody else prepared, and prepares none.
 const finance=job("jobfinancemanager");
 assert.deepEqual(rows.JOB_FINANCE_MANAGER,["m19:issue"]);assert.ok(finance.has("m19:issue")&&!finance.has("m19:invoice"));
 assert.deepEqual(rowsOf(undo),rows);
 for(const r of rows.JOB_HOSPITAL_DIRECTOR)assert.ok(THREE.director.has(r),r);
 for(const r of rows.JOB_IT_ADMINISTRATOR)assert.ok(THREE.it.has(r),r);
 assert.match(sql,/NOT EXISTS\(SELECT 1 FROM medicuria_identity\.role_profile_versions/,"a right the administrator took away is not given back");
});
test("the undo takes back only what the step itself gave: a right held in the version just before stays",()=>{
 for(const v of ["v3","v4"]){
  const text=read("services/identity/undo/U_job_roles_added_rights_"+v+"_2026-12-26.sql");
  assert.match(text,/v\.version<s\.version ORDER BY v\.version DESC LIMIT 1\) before/,v);
  assert.match(text,/f\.since=s\.version/,v);
  assert.doesNotMatch(text,/first_version|min\(version\)/,v);
 }
});
test("the added rights open no care, no payment and no patient record",()=>{
 const barred=/^(?:patient:(?:read|view|search|register|names)|encounter|consultation:|note|prescri|medication:(?:administer|read|give|witness)|lab:(?:read|verify|result|release)|imaging|allergy|m02:(?:read_patient|book)|m19:(?:pay|refund|collect|cash|price_approve|billing)|m24:(?!settings_manage)|m32:(?:read|case_review|erasure)|m36:(?:read|associate)|m40:(?:restore_approve|recovery_authorize)|m1[4567]:read$|m2[123]:read$|m31:approve$|m37:approve$|m36:policy_decide$|m02:read$|pharmacy\.(?:read|dispense|verify))/;
 const rows=rowsOf(sql);
 for(const r of [...rows.JOB_HOSPITAL_DIRECTOR,...rows.JOB_IT_ADMINISTRATOR])if(!SPLIT.includes(r))assert.doesNotMatch(r,barred);
 for(const r of THREE.administrator)assert.doesNotMatch(r,/^(?:patient:(?:read|view|search|register)|lab:(?:verify|read)|medication:(?:administer|read)|m02:read_patient|m19:(?:pay|refund|collect)|m40:restore_approve|imaging:(?!settings_))/);
});
test("the file is applied at every start, checked in GitHub and restored in its place",()=>{
 assert.match(read(INIT+"identity-init.sh"),/ job_roles_added_rights_v3 job_roles_added_rights_v4 /);
 assert.match(read(".github/workflows/staff-signin-ci.yml"),/ job_roles_added_rights_v3 job_roles_added_rights_v4 /);
 const order=read("services/identity/db/restore-order.txt").split("\n");
 assert.equal(order.indexOf("job_roles_added_rights_v4.sql"),order.indexOf("job_roles_added_rights_v3.sql")+1);
 assert.ok(existsSync(new URL("../services/identity/undo/U_job_roles_added_rights_v4_2026-12-26.sql",import.meta.url)));
});
