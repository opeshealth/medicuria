// Control panel, office modules (M24 to M40): what a control sends is what the owning service accepts. Each test names the Java check it follows.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {presentInput,proposal,valueAt} from "../apps/web/lib/facility-configuration/facility-settings.ts";
import {formInOwnTab,backupGoalsBody,deviceLimitsBody,mayEnter,mayHold,mayPutInUse,messageGroups,messageTextBody,rightName,roleProfileBody,shiftTemplateBody,WIDEST_SHIFT} from "../apps/web/lib/facility-configuration/office-forms.ts";
import {choicesFrom,codeFromWords} from "../apps/web/lib/signing/codes.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const all=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
const setting=key=>all.find(s=>s.key===key);
const OPS="services/operations-core/src/main/java/org/medicuria/operations/";
const MODULES=["M24","M28","M29","M30","M31","M32","M33","M36","M37","M40"];
const FORMS="apps/web/components/facility-configuration/control-panel/forms/";

test("every setting of these modules has a control, a dialog or the tab that owns its form",()=>{
 const index=read(FORMS+"index.ts"),without=[];
 for(const s of all.filter(x=>MODULES.includes(x.module)&&x.state!=="installation"))
  if(!s.web.module&&!s.web.write&&!index.includes('"'+s.key+'"')&&!formInOwnTab(s))without.push(s.key);
 assert.deepEqual(without,[]);
 for(const [,file] of index.matchAll(/from "\.\/([A-Za-z]+)"/g))assert.ok(existsSync(new URL("../"+FORMS+file+".tsx",import.meta.url)),file);
});
// SigningSettings.checked() refuses a document with a missing value; NativeSigningService.saveSettings takes {expectedVersion, settings, commandId}.
test("one signing value changes alone: the lists saved with it go back as read, and the answer on screen is not touched",()=>{
 const java=read(OPS+"SigningSettings.java");
 assert.match(java,/keyDaysMax<1\|\|keyDaysMax>365/);
 assert.match(read(OPS+"NativeSigningService.java"),/record SettingsRequest\(Long expectedVersion,SigningSettings settings,UUID commandId\)/);
 const now={version:4,canEdit:true,settings:{nativeProvider:true,externalProvider:true,keyDaysMax:365,operativePrivileges:["surgery"],
  documentRules:[{templateRef:null,authorPrivileges:["doctor"],countersignPrivileges:[],countersignatures:0}],keyRevocationReasons:null,signatureRevocationReasons:["WRONG_PERSON"],dischargeSummaryTitles:null}};
 for(const [key,name,typed,sent] of [["m31.nativeProvider","nativeProvider",false,false],["m31.externalProvider","externalProvider",false,false],["m31.keyDaysMax","keyDaysMax","90",90]]){
  const web=setting(key).web,before=structuredClone(now);
  const made=proposal(web.write,{...presentInput(web,now),["settings."+name]:typed},"c",now);
  assert.deepEqual(made.body,{commandId:"c",expectedVersion:4,settings:{...before.settings,[name]:sent}},key);
  assert.deepEqual(now,before,key);
  assert.equal(valueAt(now,web.valuePath),now.settings[name],key);
  assert.equal(web.write.secondPerson,true,key);
 }
 const days=setting("m31.keyDaysMax").web;
 for(const bad of ["0","366"])assert.deepEqual(proposal(days.write,{...presentInput(days,now),"settings.keyDaysMax":bad},"c",now),{bad:"settings.keyDaysMax"});
});
// TimeService.createTemplate: a short code, a time of day, and the hospital's shortest and longest shift (settings since 27 December 2026, 30 and 960 minutes by default).
test("a shift template is a name, a start and a length the roster takes",()=>{
 assert.match(read("services/hr-payroll-core/src/main/java/org/medicuria/hr/TimeService.java"),/r\.durationMinutes\(\)<HrLimits\.number\(db,"shift_min_minutes"\)\|\|r\.durationMinutes\(\)>HrLimits\.number\(db,"shift_max_minutes"\)/);
 const usual={min:30,max:960};for(const [key,def,min,max] of [["shift_min_minutes",30,WIDEST_SHIFT.min,240],["shift_max_minutes",960,240,WIDEST_SHIFT.max]]){const s=setting(key);assert.deepEqual([s.default,s.min,s.max],[def,min,max],key);}
 assert.deepEqual(shiftTemplateBody({name:" night ",start:"19:00",hours:"12",minutes:"0"}),{code:"NIGHT",startTime:"19:00",durationMinutes:720});
 assert.equal(shiftTemplateBody({name:"NIGHT",start:"19:00",hours:"16",minutes:"30"},usual),null);
 assert.equal(shiftTemplateBody({name:"NIGHT",start:"19:00",hours:"16",minutes:"30"},{min:30,max:1440}).durationMinutes,990,"a hospital that allows longer shifts is not stopped by the form");
 assert.equal(shiftTemplateBody({name:"NIGHT",start:"19:00",hours:"0",minutes:"20"},usual),null);
 assert.equal(shiftTemplateBody({name:"NIGHT",start:"25:00",hours:"8",minutes:"0"}),null);
 assert.equal(shiftTemplateBody({name:"",start:"19:00",hours:"8",minutes:"0"}),null);
});
// M36Service.proposePolicy: 1 to 86400 and 1 to 604800 seconds.
test("the device limits stay inside what the device service takes",()=>{
 assert.match(read(OPS+"devices/M36Service.java"),/maxClockSkewSeconds\(\)>86400\|\|r\.heartbeatStaleSeconds\(\)<1\|\|r\.heartbeatStaleSeconds\(\)>604800/);
 assert.deepEqual(deviceLimitsBody("30","300"),{maxClockSkewSeconds:30,heartbeatStaleSeconds:300});
 for(const [a,b] of [["0","300"],["86401","300"],["30","604801"],["","300"],["1.5","300"]])assert.equal(deviceLimitsBody(a,b),null);
});
// NotificationDeliveryService.registerTemplate and NotificationTemplates.validateTemplateBody: 480 characters, four known fields, no markup.
test("a message text uses only the fields the notification service fills in",()=>{
 assert.match(read(OPS+"NotificationTemplates.java"),/VARIABLES=Set\.of\("reference","dueAt","severity","facility"\)/);
 assert.deepEqual(messageTextBody({name:" late-review ",locale:"en",text:"Review {{reference}} before {{dueAt}}"}),{templateRef:"late-review",locale:"en",body:"Review {{reference}} before {{dueAt}}"});
 for(const text of ["","x".repeat(481),"Hello {{patientName}}","<b>Now</b>","Open {{ here"])assert.equal(messageTextBody({name:"a",locale:"en",text}),null,text.slice(0,20));
 assert.equal(messageTextBody({name:"a",locale:"de",text:"x"}),null);
});
// PolicyService.create: a basis of 3 to 160 characters and four positive numbers of seconds.
test("backup goals are typed in minutes, hours and days, and sent in seconds",()=>{
 assert.match(read("services/reliability-core/src/main/java/org/medicuria/reliability/PolicyService.java"),/p\.basisRef\(\)\.length\(\)>160\|\|p\.basisRef\(\)\.strip\(\)\.length\(\)<3/);
 assert.deepEqual(backupGoalsBody({basis:" Decision 12 ",loss:"15",down:"4",age:"26",drill:"90"}),
  {basisRef:"Decision 12",rpoObjectiveSeconds:900,rtoObjectiveSeconds:14400,maxVerifiedBackupAgeSeconds:93600,drillIntervalSeconds:7776000});
 assert.equal(backupGoalsBody({basis:"ab",loss:"15",down:"4",age:"26",drill:"90"}),null);
 assert.equal(backupGoalsBody({basis:"abc",loss:"0",down:"4",age:"26",drill:"90"}),null);
});
// parseProfile in grant-admin-http.mjs, the identity route behind the role profiles.
test("a role profile is accepted by the identity route as it is sent",async()=>{
 const {parseProfile}=await import("../apps/web/lib/identity-and-access/grant-admin-http.mjs");
 const body=roleProfileBody({code:"NIGHT_NURSE",expectedVersion:0,category:"CLINICAL",nameEn:"Night nurse",nameFr:"Infirmier de nuit",audiences:["clinical"],permissions:["patient:read"],active:true});
 assert.deepEqual(parseProfile(body),body);
 assert.equal(roleProfileBody({...body,permissions:[]}),null);assert.equal(roleProfileBody({...body,code:"x"}),null);
});
test("the hospital profile and the clinical review settings lead to the tab with their form",()=>{
 const place=key=>formInOwnTab(setting(key));
 assert.deepEqual(place("m29.facilityProfile.hospitalName"),{section:"profile",area:"areaProfile"});
 assert.deepEqual(place("m29.facilityProfile.defaultCurrency"),{section:"billing",area:"areaCurrency"});
 for(const k of ["sealWatermark","taxNumber","logoBase64","phone"])assert.deepEqual(place("m29.facilityProfile."+k),{section:"documents",area:"areaPrints"});
 for(const s of all.filter(x=>x.module==="M30"&&x.web.screen==="governance"))assert.deepEqual(formInOwnTab(s),{section:"clinical",area:"areaGovernance"});
 assert.equal(place("m31.keyDaysMax"),null);
 // The same three groups as the form itself, so a value never leads to a tab that does not show it.
 const words=read("apps/web/components/facility-configuration/text.ts"),groups=words.slice(words.indexOf("PROFILE_FIELDS"));
 for(const s of all.filter(x=>x.web.screen==="profile")){const p=formInOwnTab(s);assert.ok(new RegExp(p.section+":\\[[^\\]]*\""+s.key.split(".").pop()+"\"").test(groups),s.key);}
});
test("nobody types raw JSON in these dialogs",()=>{
 const index=read(FORMS+"index.ts");
 for(const [,file] of index.matchAll(/from "\.\/([A-Za-z]+)"/g))assert.doesNotMatch(read(FORMS+file+".tsx"),/JSON\.parse/,file);
 assert.match(read(FORMS+"PayrollRates.tsx"),/<Deductions embedded formOnly /);
});
test("a right of a role profile is said in words in both languages, never as its code",()=>{
 assert.equal(rightName("m28:statistics_read","en"),"Statistics, read");
 assert.equal(rightName("m28:statistics_read","fr"),"Statistiques, lire");
 assert.equal(rightName("m22:new_thing","en"),"New, thing");
});
// administration_has_no_clinical_access (hospital_role_profiles_v1.sql) and statistics_separation_of_duty (v2).
test("a role profile is offered no right the identity database would refuse",()=>{
 assert.match(read("services/identity/db/hospital_role_profiles_v1.sql"),/\^m\(33\|34\|35\|38\|40\):\[a-z_\]\+/);
 assert.equal(mayHold("ADMINISTRATION",[],"lab:amend"),false);assert.equal(mayHold("ADMINISTRATION",[],"m34:read"),true);assert.equal(mayHold("CLINICAL",[],"lab:amend"),true);
 assert.equal(mayHold("OPERATIONS",["m28:stat_prepare"],"m28:stat_approve"),false);assert.equal(mayHold("OPERATIONS",["m28:stat_approve"],"m28:stat_submit"),false);
 assert.equal(mayHold("OPERATIONS",["m28:stat_prepare"],"m28:stat_correction"),true);
 assert.equal(mayEnter("ADMINISTRATION","clinical"),false);assert.equal(mayEnter("ADMINISTRATION","audit"),true);
 assert.match(read("apps/web/lib/identity-and-access/grant-admin-service.mjs"),/permission_catalog WHERE cell_id=\$1 AND active/);
});
test("message texts are listed by name and language with the newest version first, and the browser may read them",()=>{
 const row=(templateRef,locale,version,state)=>({templateRef,locale,version,state,body:"x",createdBy:"p",mine:false,createdAt:""});
 const g=messageGroups([row("late","en",1,"EARLIER"),row("late","fr",1,"ACTIVE"),row("late","en",3,"WAITING"),row("late","en",2,"ACTIVE")]);
 assert.deepEqual(g.map(x=>[x.name,x.locale,x.rows.map(r=>r.version)]),[["late","en",[3,2,1]],["late","fr",[1]]]);
 assert.ok(read("apps/web/app/api/operations/proxy/[...segments]/route.ts").includes("extraGet.push(/^connectors\\/M37\\/templates$/);"));
});
test("the author puts a message text in use only where the hospital lets one person do both",()=>{
 assert.equal(mayPutInUse({mine:true,mayActivate:true}),true);assert.equal(mayPutInUse({mine:true,mayActivate:false}),false);assert.equal(mayPutInUse({mine:false,mayActivate:true}),true);
 assert.equal(mayPutInUse({mine:true}),false,"a service that does not say it keeps the author out");
 const page=read("apps/web/components/facility-configuration/control-panel/forms/MessageTemplates.tsx");
 assert.match(page,/!mayPutInUse\(r\)\?<p/);assert.doesNotMatch(page,/Saved as a new version\. Another person/);
});
// V046: privilege_code ~ '^[A-Z][A-Z0-9_]{2,63}$'; SigningSettings.reasons: [A-Z][A-Z0-9_]{2,39}.
test("a privilege or a reason written in words becomes a code the services accept",()=>{
 assert.equal(codeFromWords("Sign operative reports"),"SIGN_OPERATIVE_REPORTS");
 assert.equal(codeFromWords("Médecin référent"),"MEDECIN_REFERENT");
 assert.equal(codeFromWords("12"),"");assert.equal(codeFromWords("a,b"),"A_B");
 assert.match(codeFromWords("x".repeat(90),40),/^[A-Z][A-Z0-9_]{2,39}$/);
 assert.deepEqual(choicesFrom(c=>c,["B","A"],["A","C"]),["A","B","C"]);
 assert.doesNotMatch(read("apps/web/components/signing/SigningSettings.tsx"),/split\(","\)/);
});
test("every reused editor tells the settings page that something was saved",()=>{
 for(const f of ["SigningRules","DocumentTemplates","DocumentRetention","RecordRetention","SuppressionLimits","PayrollRates","RoleReceivers"])assert.match(read(FORMS+f+".tsx"),/onSaved=\{onSaved\}/,f);
});
