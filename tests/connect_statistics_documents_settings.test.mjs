// Pages and services of statistics, documents, signing, medicine safety content and the records office follow the control panel instead of a value of their own.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {SPEC_21} from "../apps/web/components/records/spec-21.ts";
import {load} from "../apps/web/lib/print-bound/bindings.ts";
import {summaryNotes,summaryTemplateTitle} from "../apps/web/lib/print-bound/summary-titles.ts";
import {censusMethod,DEFAULT_CENSUS_METHOD} from "../apps/web/lib/statistics/census-method.mjs";
import {paperWardCodes} from "../apps/web/lib/statistics/paper.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const java=(service,p)=>read("services/"+service+"/src/main/java/org/medicuria/"+p);

test("discharge summary titles come with the letterhead, which every member of staff may read",async()=>{
 const R="0f6b2c3e-1a2b-4c3d-8e4f-5a6b7c8d9e01",P="0f6b2c3e-1a2b-4c3d-8e4f-5a6b7c8d9e02",N="0f6b2c3e-1a2b-4c3d-8e4f-5a6b7c8d9e03";
 // Everything but the signing settings page answers; the hospital calls its summary "Lettre de sortie".
 const run=async titles=>{
  const seen=[];
  const r=await load("P08",R,async url=>{
   seen.push(url);
   if(url.endsWith("/print-branding"))return {status:200,body:{branding:{},...(titles?{dischargeSummaryTitles:titles}:{})}};
   if(url.includes("signing-settings"))return {status:403,body:{error:"forbidden"}};
   if(url.includes("/note-index"))return {status:200,body:{data:{notes:[{id:N,status:"SIGNED",title:"Lettre de sortie",confidential:false,parent:null}],nextId:null}}};
   if(url.includes("/api/beds/proxy/outcome/"))return {status:200,body:{encounterId:R,patientId:P,outcome:"DISCHARGE",status:"CONFIRMED",confirmedAt:"2026-12-01T11:00:00Z"}};
   if(url.endsWith("/summary"))return {status:200,body:{data:{encounterId:R,revision:9,stage:"DISCHARGED",notes:1}}};
   return {status:404,body:{error:"not_found"}};
  });
  return {seen,reason:r.reason};
 };
 const own=await run(["Lettre de sortie"]),shipped=await run(null);
 assert.ok(own.seen.some(u=>u.endsWith("/M31/print-branding")));
 assert.ok(!own.seen.some(u=>u.includes("signing-settings")));
 assert.notEqual(own.reason,"noSummary");
 assert.equal(shipped.reason,"noSummary");
 assert.match(java("operations-core","operations/NativeSigningService.java"),/"branding",store\.printSettings\(a,null\)\.branding\(\),"dischargeSummaryTitles",store\.signingSettings\(a\)\.summaryTitles\(\)/);
});
test("the discharge template writes a title the print finds, and notes signed under its former titles stay printable",()=>{
 for(const answer of [null,{},{dischargeSummaryTitles:["Lettre de sortie"]},{dischargeSummaryTitles:["Going home","Retour à domicile"]}])
  for(const lang of ["en","fr"])assert.equal(summaryNotes([{title:summaryTemplateTitle(answer,lang)}],answer).length,1);
 assert.equal(summaryTemplateTitle(null,"fr"),"Résumé de sortie");
 assert.equal(summaryTemplateTitle({dischargeSummaryTitles:["Going home","Retour à domicile"]},"fr"),"Retour à domicile");
 const former={title:"Compte-rendu d’hospitalisation / Sortie"},own={title:"Résumé de sortie"};
 assert.deepEqual(summaryNotes([former],null),[former]);
 assert.deepEqual(summaryNotes([former,own],null),[own]);// never two summaries where one was printed before
 assert.match(read("apps/web/components/notes/NoteWorkbench.tsx"),/summaryTemplateTitle\(answer,lang\)/);
});
test("pages name the second person only as far as the hospital asks for one",()=>{
 const stat=read("apps/web/components/statistics/i18n.ts"),links=read("apps/web/components/devices-and-gateways/M36Workbench.tsx"),rl=read("apps/web/lib/reliability/i18n.ts");
 for(const key of ["paper.enterConfirm","paper.independent"]){const lines=stat.split("\n").filter(l=>l.includes('"'+key+'":'));assert.equal(lines.length,2);assert.match(lines[0],/unless the hospital settings/);assert.match(lines[1],/sauf si les paramètres de l'hôpital/);}
 const lead=links.split("\n").find(l=>l.includes('"M36-S03":['));assert.match(lead,/unless the hospital settings/);assert.match(lead,/sauf si les paramètres de l’hôpital/);
 const hints=[...rl.matchAll(/"po\.createHint": "([^"]*)"/g)].map(m=>m[1]);assert.equal(hints.length,2);assert.match(hints[0],/unless the hospital settings/);assert.match(hints[1],/sauf si les paramètres de l’hôpital/);
});
test("the disk state of the server panel and the words of a decided conflict follow the settings",()=>{
 const panel=read("apps/web/components/reliability/ServerPanel.tsx");
 assert.match(panel,/useFacilityNumber\("\/api\/reliability\/proxy\/facility-settings","disk_warn_free_pct"\)\?\?20/);assert.match(panel,/diskLow\?"DEGRADED"/);
 assert.match(read("apps/web/components/offline/Conflicts.tsx"),/\{reasonWord\(c\.reasonCode\)\}/);
});
test("the consent form reads the age itself when the page does not give it",()=>{
 const s=read("apps/web/components/privacy/CareConsentNotice.tsx");
 assert.match(s,/"registry","GET","read\/"\+patientId/);assert.match(s,/who=\{ageYears:age,/);assert.match(s,/t\.ageUnknown/);
});
test("the signing key form offers the hospital's own longest validity",()=>{
 assert.match(java("operations-core","operations/NativeSigningService.java"),/"keyDaysMax",store\.signingSettings\(a\)\.keyDaysMax\(\)/);
 const s=read("apps/web/components/signing/Signatures.tsx");
 assert.match(s,/most=data\.keyDaysMax\?\?365/);assert.match(s,/max=\{most\}/);assert.ok(!/max=\{365\}|useState\("365"\)/.test(s));
});
test("a signed document carries the name and address of the hospital profile, as every other print",()=>{
 const s=java("operations-core","operations/DocumentPrintService.java");
 assert.match(s,/facility_profile_versions "\+\n\s*"WHERE cell_id=\? AND facility_id=\? AND changed_at<=\? ORDER BY version DESC LIMIT 1/);
 assert.match(s,/letterhead\(actor,\(java\.sql\.Timestamp\)r\.get\("printed_at"\)\)/);
 assert.ok(!s.includes('r.get("printed_at")).branding()'));
});
test("a rule package approval is never valid longer than the hospital allows",()=>{
 assert.match(java("clinical-content-core","content/PackageService.java"),/Math\.min\(365,GovernanceService\.approvalMaxDays\(db\)\)/);
 assert.match(java("clinical-content-core","content/GovernanceService.java"),/static int approvalMaxDays\(Db db\)\{\n\s*var r=db\.rows\("SELECT approval_max_days /);
});
test("the surveillance focal person is shown on the report and on its print, in English and French",()=>{
 for(const f of ["ReportView","StatPrint"])assert.match(read("apps/web/components/statistics/"+f+".tsx"),/facil\.focal[^\n]*identity\?\.surveillanceFocalPerson/,f);
 assert.equal(read("apps/web/components/statistics/i18n-reports.ts").match(/"facil\.focal":/g).length,2);
});
test("the records office does not promise a second person the hospital switched off",()=>{
 const rows=SPEC_21.settings.flatMap(s=>s.rows);
 assert.equal(rows.find(r=>r.k==="two").type,"toggle");
 const c=read("apps/web/components/records/connections-21.ts");
 assert.match(c,/two:\{[\s\S]{0,600}readOnly:true,\n\s*read:async\(signal\)=>\{const r=await http<[^\n]*"\/api\/hospital-settings\/proxy\/workflow-rules"/);
 for(const k of ["merges","allergyfix","obsfix"])assert.match(c,new RegExp("const "+k+":Conn=\\{\\n secondBySetting:\\[\"a0\"\\]"),k);
 assert.ok(!/A second person decides in|waiting for a second person\."/.test(c));
 const words=read("apps/web/components/support-clinics/register/words.ts");
 assert.equal(words.match(/secondMaybe:"/g).length,2);
});
test("no hospital name is written into the administration texts",()=>assert.ok(!/PADRE PIO/i.test(read("apps/web/lib/identity-and-access/admin-it/text.ts"))));

// ---- second round (27 December 2026)
const sql=(service,v)=>{const dir=new URL("../services/"+service+"/db/",import.meta.url);
 return ["migration","undo"].map(d=>readdirSync(new URL(d+"/",dir)).filter(f=>f.startsWith((d==="undo"?"U":"V")+v+"__")).map(f=>readFileSync(new URL(d+"/"+f,dir),"utf8").replaceAll("\r\n","\n")).join(""));};
const register=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
const setting=key=>(register.settings??register).find(s=>s.key===key);
test("the way patients are counted is read from the analytics service and never guessed silently",async()=>{
 const seen=[],bearer=async()=>({ok:true,token:"t"}),origin="http://analytics:8080";
 const answer=body=>async url=>{seen.push(url);return {ok:true,json:async()=>body};};
 assert.equal(await censusMethod({bearer,origin,fetcher:answer({censusMethod:"MIDNIGHT"})}),"MIDNIGHT");
 assert.equal(seen[0],origin+"/api/v1/analytics/facility-settings/counting");
 assert.equal(await censusMethod({bearer,origin,fetcher:answer({censusMethod:"OTHER"})}),DEFAULT_CENSUS_METHOD);
 assert.equal(await censusMethod({bearer,origin,fetcher:async()=>{throw new Error("down");}}),DEFAULT_CENSUS_METHOD);
 for(const f of ["apps/web/app/api/statistics/[area]/route.ts","apps/web/lib/mobile-gateway.mjs"])assert.match(read(f),/censusMethod\(/,f);
});
test("wards on a paper register are read by everyone who sees the figures, and an unread list is said",()=>{
 assert.deepEqual(paperWardCodes({censusMethod:"EXACT_TIME",paperWards:["MAT",{code:"PED"}]}),["MAT","PED"]);
 const s=read("apps/web/lib/statistics/reports.ts");
 assert.match(s,/call<unknown>\("GET","facility-settings\/counting",opts\);\n return r\.ok\?/);
 assert.match(read("apps/web/lib/analytics/proxy-policy.ts"),/"facility-settings\/counting"/);
});
test("one reader decides the consent check for every start of the clinical service",()=>{
 for(const f of ["production/ProductionCompositionRoot","testdeployment/SyntheticTestCompositionRoot"])assert.match(java("clinical-core",f+".java"),/ClinicalConsentCheck\./,f);
});
test("a second person is a setting that ships on, stamped on the row and read by the database",()=>{
 const of={analytics:["metric_needs_second_person","export_needs_second_person","stat_report_needs_second_person"],
  M31:["template_needs_second_person","retention_needs_second_person","signing_settings_need_second_person"],M36:["device_enrolment_needs_second_person"]};
 for(const [where,keys] of Object.entries(of)){
  const [up,down]=where==="analytics"?sql("analytics-core","016"):sql("operations-core",where==="M31"?"1671":"1672");
  assert.match(up,/single_person_allowed boolean NOT NULL DEFAULT false/,where);assert.match(up,/ OR single_person_allowed/,where);
  assert.match(down,/SET LOCAL row_security=off/,where);assert.match(down,/RAISE EXCEPTION/,where);
  for(const k of keys){const s=setting(k);assert.equal(s?.default,1,k);assert.ok(s.helpEn&&s.helpFr,k);assert.ok(up.includes(k),k);}
 }
});
test("the link of a device to a patient, a held reading and a blocked device follow their settings; gateway keys never do",()=>{
 const s=java("operations-core","operations/devices/M36Service.java");
 assert.match(s,/boolean enrolment=type\.equals\("MODEL"\)\|\|type\.equals\("MAPPING"\);/);
 assert.equal(s.match(/onePersonEnrols\(a\)/g).length,2);
 for(const k of ["device_patient_link","device_reading","device_release"])assert.match(s,new RegExp('!oneMay\\(a,"'+k+'_needs_second_person"\\)'),k);
 assert.match(s,/!enrolment|enrolment&&/);
});
test("the registration form keeps consent with the patient and has no tick that is kept nowhere",()=>{
 const s=read("apps/web/components/registry/RegistrationForm.tsx");
 assert.ok(!s.includes("rg-consent"));assert.match(s,/\{done&&<CareConsentNotice patientId=\{done\.id\} lang=\{lang\}\/>\}/);
});
test("the hospital name of the print settings says it serves only while the profile is empty",()=>{
 for(const k of ["nameEn","nameFr","address","contact"]){const s=setting("m31.branding."+k);assert.match(s.helpEn,/only while the hospital profile has none/,k);assert.match(s.helpFr,/seulement tant que le profil/,k);}
});
test("steps that only send a message follow the switch of the messages module",()=>{
 for(const f of ["dashboards/doctor/drawn/DoctorTasks","nursing/NurseTaskPanel","nursing/NurseMedicationRound","dashboards/office/ReceptionDesk"])assert.match(read("apps/web/components/"+f+".tsx"),/messages=useModuleOn\("M37"\)/,f);
});
test("the audit says when one person did both steps, and putting devices in service alone is itself decided by two",()=>{
 const words=read("apps/web/lib/audit/activity-words.ts");
 for(const c of ["DOCUMENT_TEMPLATE","KEEPING_PERIOD","SIGNING_SETTINGS","DEVICE","METRIC","EXPORT","STAT_REPORT"])assert.ok(words.includes(c+"_DECIDED_WITHOUT_SECOND_PERSON|"),c);
 assert.match(java("operations-core","operations/OperationsStore.java"),/_DECIDED_WITHOUT_SECOND_PERSON"/);
 assert.equal(java("operations-core","operations/devices/M36Service.java").match(/\)auditAlone\(/g).length,4);
 assert.match(java("operations-core","operations/FacilitySettings.java"),/TWO_PERSON_KEYS=[^;]*"M29\/device_enrolment_needs_second_person"/);
 assert.equal(setting("device_enrolment_needs_second_person").approval,"two-person");
 assert.match(read("apps/web/app/api/operations/proxy/[...segments]/route.ts"),/\^M29\/facility-settings\/proposals\//);
});
test("second persons of privacy, statistics, messages and devices are settings that two people switch off",()=>{
 const all=readdirSync(new URL("../registers/facility-settings.d/",import.meta.url)).filter(f=>f.endsWith(".json")).flatMap(f=>JSON.parse(read("registers/facility-settings.d/"+f)));
 const files={
  privacy:[read("services/privacy-core/db/migration/V013__m32_second_person_checks_are_settings.sql"),["case_closing_needs_second_person","hold_release_needs_second_person","consent_steps_need_second_person","evidence_issue_needs_second_person","evidence_settings_need_second_person"]],
  statistics:[read("services/analytics-core/db/migration/V017__m28_the_last_second_person_checks_are_settings.sql"),["source_needs_second_person","report_definition_needs_second_person","suppression_policy_needs_second_person","paper_total_needs_second_person"]],
  messages:[read("services/operations-core/db/migration/V1674__m37_messages_by_one_person_are_settings.sql"),["message_routes_need_second_person","message_texts_need_second_person"]],
  devices:[read("services/operations-core/db/migration/V1675__m36_links_readings_and_release_by_one_person_are_settings.sql"),["device_patient_link_needs_second_person","device_reading_needs_second_person","device_release_needs_second_person"]]};
 for(const [sql,keys] of Object.values(files))for(const k of keys){
  const s=all.find(x=>x.key===k);
  assert.ok(s,k);assert.equal(s.default,1,k);assert.equal(s.approval,"two-person",k);assert.match(s.helpEn,/The risk:/,k);assert.match(s.helpFr,/Le risque :/,k);assert.ok(sql.includes(k),k+" in SQL");
 }
 const sql=files.privacy[0];
 assert.match(sql,/single_person_allowed AND category NOT IN \('COMPLAINT','INCIDENT'\)/);assert.match(sql,/closed_by<>subject_ref/);assert.match(sql,/m32_rule_off_by_two/);
 assert.match(read("services/privacy-core/db/runtime-authority/R004__m32_issuer_reads_person_rules.sql"),/GRANT SELECT ON medicuria_privacy\.person_rule_changes TO medicuria_privacy_evidence_issuer/);
 assert.match(read("apps/web/components/facility-configuration/AwaitingApproval.tsx"),/GOVERNED=\[[^\]]*STATISTICS_SETTINGS,PRIVACY_SETTINGS/);
});
test("the privacy proxy lets the rules be read, changed and decided, and nothing beside them",async()=>{
 const {isAllowed,safeSegments}=await import("../apps/web/lib/privacy/proxy-policy.ts"),k="case_closing_needs_second_person";
 assert.ok(isAllowed("GET","facility-settings"));assert.ok(isAllowed("POST","facility-settings/"+k));assert.ok(isAllowed("POST","facility-settings/"+k+"/decision"));
 assert.ok(safeSegments(["facility-settings",k,"decision"]));
 assert.ok(!isAllowed("POST","facility-settings"));assert.ok(!isAllowed("GET","facility-settings/"+k));assert.ok(!isAllowed("POST","facility-settings/"+k+"/other"));
});
