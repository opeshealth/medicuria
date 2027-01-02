/** M12 drawn workflow rules (V870), drawn forms wired to real M12 routes: source-level checks of the web, Java and contract. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as im from "../apps/web/lib/imaging/proxy-policy.ts";
import {departmentDateTime,wordsLocale} from "../apps/web/lib/imaging/date-format.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const forms=read("apps/web/components/imaging-drawn/ImagingDrawnForms.tsx"),extras=read("apps/web/components/imaging-drawn/DrawnExtras.tsx"),
 pages=read("apps/web/components/imaging-drawn/ImagingDrawnPages.tsx"),jdbc=read("services/clinical-core/src/main/java/org/medicuria/imaging/ImagingJdbc.java"),
 http=read("services/clinical-core/src/main/java/org/medicuria/imaging/ImagingHttpHandler.java"),v870=read("services/clinical-core/db/migration/V870__m12_imaging_workflow_rules.sql"),
 contract=JSON.parse(read("contracts/openapi/medicuria-m12-imaging-v1.json")),register=JSON.parse(read("registers/facility-settings.d/imaging-workflow.json"));
const RULES=["riskyScreeningSecondPerson","onlyOrderingDoctorAcknowledges","paymentBeforeScan","sonographerPreliminaryReports"];

test("the four rules are facility settings with the same defaults in register, SQL and Java",()=>{
 const def=Object.fromEntries(register.map(r=>[r.key.replace("m12.workflow.",""),r.default]));
 assert.deepEqual(RULES.map(k=>def[k]),[false,false,true,true]);
 assert.match(read("services/clinical-core/db/migration/V1232__m12_screening_review_rule_stamped.sql"),/risky_screening_second_person SET DEFAULT false/); // V870 said true
 assert.match(v870,/only_ordering_doctor_acknowledges boolean NOT NULL DEFAULT false/);
 assert.match(read("services/clinical-core/db/migration/V1249__m11_m12_payment_before_the_service.sql"),/payment_before_scan SET DEFAULT true/); // V870 said false
 assert.match(v870,/sonographer_preliminary_reports boolean NOT NULL DEFAULT true/);
 assert.match(jdbc,/WorkflowRules DEFAULT=new WorkflowRules\(false,false,true,true,true,false,false,"",60,1,true\)/); // the fifth: a scan waits for the arrival (V1170)
 for(const r of register)assert.equal(r.writeApi,"POST /api/v1/imaging/settings");
});

test("contract first: POST /settings documents the four optional booleans and the handler allows exactly them",()=>{
 const props=contract.paths["/api/v1/imaging/settings"].post.requestBody.content["application/json"].schema.properties;
 for(const k of RULES){assert.equal(props[k].type,"boolean",k);assert.ok(http.includes('"'+k+'"'),k);}
 assert.ok(im.policy("POST","settings")&&im.policy("POST","config"));
});

test("only-the-ordering-doctor is enforced in Java and again by the database trigger",()=>{
 assert.match(jdbc,/onlyOrderingDoctorAcknowledges\(\)&&!a\.actorId\(\)\.equals\(uid\(al\.get\("recipientId"\)\)\)\)throw new ImagingRefusal\("not_recipient"\)/);
 assert.match(v870,/CREATE TRIGGER imaging_critical_ack_rule_guard BEFORE UPDATE ON imaging_critical_alerts/);
});

test("settings form saves the rules only when the service returned them (an older service is never reset)",()=>{
 // A service without the fifth rule (before V1170) still saves its four; only a rule the service itself returned is ever sent.
 assert.match(forms,/const shown=WORKFLOW_RULE_KEYS\.filter\(k=>typeof initial\[k\]==="boolean"\),hasRules=shown\.length>=4;/);
 assert.match(forms,/\.\.\.\(hasRules\?Object\.fromEntries\(shown\.map\(k=>\[k,rules\[k\]\]\)\):\{\}\)/);
 assert.match(extras,/<SettingsExtras|export function SettingsExtras\(\{lang,values\}/);
 assert.match(pages,/<SettingsExtras lang=\{lang\} values=\{settings\}\/>/);
});

test("drawn forms carry the drawn titles and post to real routes",()=>{
 assert.ok(pages.includes('"Find a patient or order"')&&pages.includes('"Name, patient number or order number"'));
 assert.ok(extras.includes('"Image system connection"')&&/post\("config",made\.body\)/.test(extras)&&/kind:"PACS_CONNECTION",key:"default",content/.test(read("apps/web/lib/facility-configuration/medicine-settings.ts")));
 assert.ok(!/Africa\/Douala/.test(extras),"time zone comes from the facility profile");
 assert.ok(pages.includes('"Draft a configuration version"'));
 assert.ok(read("apps/web/components/imaging-drawn/imaging-drawn-text.ts").includes('recordMovement:"Record use, wastage or count"'));
 assert.match(pages,/t\.qcCheck\+\(lang==="fr"\?" : ":": "\)\+picked\.title/);
});

test("V871: the other three rules are enforced in their steps (Java) and two of them again in the database",()=>{
 const v871=read("services/clinical-core/db/migration/V871__m12_workflow_rules_enforced.sql");
 assert.match(jdbc,/a\.actorId\(\)\.equals\(r\.requesterId\(\)\)&&settingsCurrent\(c\)\.rules\(\)\.riskyScreeningSecondPerson\(\)/);
 assert.match(v871,/NEW\.reviewer_id = r\.requester_id AND imaging_risky_screening_second_person/);
 assert.match(jdbc,/paymentBeforeScan\(\)/);assert.match(jdbc,/ServicePayment\.decide\(|servicePayment\.decide\(|\.decide\(/); // the full check: payment_before_service.test.mjs
 assert.match(v871,/NEW\.priority <> 'STAT' AND NEW\.payment_receipt_ref IS NULL/);
 assert.match(jdbc,/"US"\.equals\(r\.modality\(\)\)&&!a\.capabilities\(\)\.contains\("imaging:verify"\)&&!settingsCurrent\(c\)\.rules\(\)\.sonographerPreliminaryReports\(\)/);
 assert.match(http,/Set\.of\("paymentReceiptRef","paymentOverrideReason"\)/);
 assert.equal(contract.paths["/api/v1/imaging/requests/{requestId}/check-in"].post.requestBody.content["application/json"].schema.properties.paymentReceiptRef.type,"string");
 assert.match(forms,/paymentReceiptRef:rc/);
 assert.ok(read("apps/web/lib/imaging/messages.ts").includes("payment_required:"));
});

test("V1350: the machine rule and the date format are read by the service, the database and the screens; both are off by default",()=>{
 const by=Object.fromEntries(register.map(r=>[r.key,r])),v1350=read("services/clinical-core/db/migration/V1350__m12_machine_and_date_rules.sql"),
  props=contract.paths["/api/v1/imaging/settings"].post.requestBody.content["application/json"].schema.properties,
  bench=read("apps/web/components/imaging/ImagingWorkbench.tsx"),store=read("apps/web/lib/imaging/department-settings.ts");
 assert.equal(by["m12.acquisition.machineRequired"].default,false);assert.equal(by["m12.display.dateLocale"].default,"");
 assert.match(v1350,/machine_required boolean NOT NULL DEFAULT false/);assert.match(v1350,/date_locale text NOT NULL DEFAULT ''/);
 assert.match(v1350,/machine used is not named/);assert.match(v1350,/the machine is out of service/,"the older refusal of the same trigger stays");
 assert.match(jdbc,/machineId==null&&settingsCurrent\(c\)\.rules\(\)\.machineRequired\(\)\)throw new ImagingRefusal\("machine_required"\)/);
 assert.match(jdbc,/contains\("machine used is not named"\)\)return "machine_required"/);
 assert.equal(props.machineRequired.type,"boolean");
 for(const [tag,ok] of [["",true],["fr-FR",true],["en",true],["french",false],["fr_FR",false]])assert.equal(new RegExp(props.dateLocale.pattern).test(tag),ok,tag);
 for(const k of ["machineRequired","dateLocale"])assert.ok(http.includes('"'+k+'"'),k);
 assert.ok(read("apps/web/lib/imaging/messages.ts").includes("machine_required:"));
 assert.match(forms,/initial\.dateLocale!==undefined\?\{dateLocale\}:\{\}/,"an older service is never sent a format it does not know");
 assert.match(bench,/f\.machine\?\{machineId:f\.machine\}:\{\}/);assert.match(bench,/rules\.machineRequired&&!f\.machine/);assert.match(bench,/id="im-mc"/);
 assert.match(store,/departmentDateTime\(value,current\.dateLocale,facilityZone\(\)\)\?\?showTime\(value,style\)/);
 for(const f of ["imaging/ImagingWorkbench","imaging-drawn/ImagingDrawnPages","imaging-drawn/ImagingDrawnPrint","imaging-drawn/ReportKit"])assert.match(read("apps/web/components/"+f+".tsx"),/imagingTime as showTime/,f);
});
test("check-in follows the walk-in and vetting settings, and each refusal has its own words",()=>{
 const from=jdbc.indexOf("public Result checkIn("),checkIn=jdbc.slice(from,jdbc.indexOf("public Result noShow(",from));
 assert.match(checkIn,/imagingWalkIn\(\)\)throw new ImagingRefusal\("walk_in_not_allowed"\)/);
 assert.match(checkIn,/vettingRequired\(\)&&!"VETTED"\.equals\(r\.vettingState\(\)\)\)throw new ImagingRefusal\("vetting_required"\)/);
 assert.match(jdbc,/throw new ImagingRefusal\("sonographer_reports_off"\)/);
 assert.match(jdbc,/Set\.of\("SCREENING_PROTOCOL","REPORT_TEMPLATE"\)\.contains\(kind\)&&!MODALITY\.matcher\(key\)\.matches\(\)\)throw new ImagingRefusal\("modality_code_required"\)/);
 const words=read("apps/web/lib/imaging/messages.ts"),told=JSON.stringify(contract);
 for(const code of ["walk_in_not_allowed","sonographer_reports_off","modality_code_required"]){assert.ok(words.includes(" "+code+":p("),code);assert.ok(http.includes('"'+code+'"'),code);assert.ok(told.includes(code),code);}
});

test("questions and report templates are named by the type of examination, and the date format can be emptied",()=>{
 const reg=JSON.parse(read("registers/facility-settings.json")),list=Array.isArray(reg)?reg:reg.settings;
 const types=read("apps/web/components/imaging-drawn/imaging-drawn-text.ts").match(/EXAM_TYPES=(\[[^\]]+\])/)[1];
 for(const k of ["m12.config.SCREENING_PROTOCOL","m12.config.REPORT_TEMPLATE"]){
  const f=list.find(x=>x.key===k).web.write.fields.find(x=>x.name==="key");
  assert.equal(f.type,"select",k);assert.deepEqual(f.options,JSON.parse(types),k);
  for(const o of f.options){assert.match(o,/^[A-Z]{1,4}$/);assert.equal(f.optionLabels[o].length,2,o);}
 }
 const dated=JSON.parse(read("registers/facility-settings-forms.json")).forms.find(x=>x.settings["m12.display.dateLocale"]);
 assert.equal(dated.write.fields.find(x=>x.name==="dateLocale").sendEmpty,true);
});

test("the arrival queue checks in a patient without a booking, names the doctor and shows no time zone",()=>{
 assert.match(pages,/const walkIn=\(o:Ord\)=>page==="arrival-queue"&&\(o\.st==="To schedule"\|\|o\.st==="New"&&!vettingRequired\)/);
 assert.match(pages,/if\(walkIn\(o\)\)return <CheckInForm requestId=\{o\.id\} payment=\{o\}/);
 assert.match(pages,/<Fragment key=\{rowOf\(o\)\}>\{form\}<\/Fragment>/,"the identity ticks of one patient never stay for the next");
 assert.match(pages,/<dt>\{t\.orderedBy\}<\/dt><dd>\{o\.requesterName\|\|/);
 assert.match(pages,/const when=.*showTime\(v,\{noZone:true\}\)/);
 assert.match(jdbc,/Set\.of\("requests","screening","schedule","acquisition"\)\.contains\(name\)\)putRequesterNames\(out\)/);
 assert.match(contract.paths["/api/v1/imaging/worklists/{name}"].get.summary,/requesterName/);
 // The service: no booking needed once the safety questions are cleared, and the payment refusal comes after that.
 assert.match(jdbc,/"REQUESTED"\.equals\(r\.lifecycle\(\)\)&&Set\.of\("CLEARED","REVIEW_APPROVED"\)\.contains\(r\.screening\(\)\)\)\)throw new ImagingRefusal\("illegal_state"\);\s+\/\/[^\n]*\s+if\(ground\.refusal\(\)!=null\)throw/);
});

test("a chosen date format is written on the hospital's clock; none leaves the hospital's own",()=>{
 assert.equal(departmentDateTime("2026-12-23T23:30:00Z","","Africa/Douala"),null);
 assert.match(departmentDateTime("2026-12-23T23:30:00Z","fr-FR","Africa/Douala"),/^24\/12\/2026.00:30$/);
 assert.match(departmentDateTime("2026-12-23T10:05:00Z","en-US","Africa/Douala"),/^12\/23\/2026, 11:05.AM$/);
 assert.equal(departmentDateTime("not a date","fr-FR"),"—");
 assert.deepEqual([wordsLocale("","fr"),wordsLocale("","en"),wordsLocale("fr-CA","en")],["fr-FR","en-GB","fr-CA"]);
});

test("patient cards, payment value chart and QC words come from rows the service returned",()=>{
 assert.match(pages,/useImaging\(\["requests","dose"\]\)/);
 assert.match(pages,/const shownPatient=n&&shown\.length===1/);
 assert.ok(pages.includes('id="pay-value"')&&pages.includes('id="rep-qc"'));
 assert.ok(forms.includes('"Passed"')&&forms.includes('"Résultat"'));
});
test("the hospital chooses how many days back a scan without a report is told, and maintenance hears of a broken machine",()=>{
 const db="services/clinical-core/db/";
 assert.match(read(db+"migration/V1620__m12_days_a_scan_without_report_is_told.sql"),/unreported_look_back_days integer NOT NULL DEFAULT 1\n CONSTRAINT \w+ CHECK \(unreported_look_back_days BETWEEN 1 AND 30\)/);
 assert.match(jdbc,/due\.minusSeconds\(days\*24\*3600L\)/);assert.ok(http.includes('"unreportedLookBackDays"'));
 const posted=contract.paths["/api/v1/imaging/settings"].post.requestBody.content["application/json"].schema.properties.unreportedLookBackDays;
 assert.deepEqual([posted.type,posted.minimum,posted.maximum],["integer",1,30]);
 const setting=JSON.parse(read("registers/facility-settings.d/imaging-workflow.json")).find(s=>s.key==="m12.workflow.unreportedLookBackDays");assert.equal(setting.default,1);
 assert.match(read(db+"runtime-authority/R1620__m12_machine_fault_runtime_scope.sql"),/event_type='imaging\.machine_fault'/);
 const relay=read("services/clinical-core/src/main/java/org/medicuria/imaging/ImagingAlertRelay.java");assert.match(relay,/PRICE,UNREPORTED,MACHINE_FAULT[,)]/);assert.match(relay,/"role:MAINTENANCE_TEAM"/);
 assert.equal(jdbc.split("machineFault(c,a,ref").length-1,2,"a machine out of service and a fault that is reported");
});
test("images that nobody reported are told once to the doctor who asked, after the time the hospital chose",()=>{
 const sql=read("services/clinical-core/db/migration/V1535__m12_images_ready_not_reported.sql"),relay=read("services/clinical-core/src/main/java/org/medicuria/imaging/ImagingAlertRelay.java");
 assert.match(sql,/unreported_alert_minutes integer NOT NULL DEFAULT 60 CHECK \(unreported_alert_minutes BETWEEN 0 AND 1440\)/);
 // The event list may only grow: the ledger is append-only.
 const names=t=>new Set([...t.slice(t.indexOf("ADD CONSTRAINT imaging_events_event_type_check")).matchAll(/'([A-Z_]+)'/g)].map(x=>x[1]));
 const now=names(sql);for(const n of names(read("services/clinical-core/db/migration/V1187__m12_imaging_arrival_screening.sql")))assert.ok(now.has(n),n);assert.ok(now.has("UNREPORTED_TOLD"));
 assert.match(read("services/clinical-core/db/runtime-authority/R1535__m12_images_ready_not_reported_runtime_scope.sql"),/event_type='imaging\.images_unreported'/);
 assert.match(jdbc,/if\(minutes==0\)return null;/);assert.match(jdbc,/r\.lifecycle_state='ACQUIRED' AND r\.cancelled_at IS NULL/);
 assert.match(relay,/if\(unreported&&!stillUnreported\(sender,payload\)\)return;/);assert.match(relay,/Images ready, not reported \/ Images prêtes, sans compte rendu/);
 for(const f of ["production/ProductionCompositionRoot","testdeployment/SyntheticTestCompositionRoot"])assert.match(read("services/clinical-core/src/main/java/org/medicuria/"+f+".java"),/sweep\.escalateOverdue\([^;]+;sweep\.tellUnreported\(/,f);
 const posted=contract.paths["/api/v1/imaging/settings"].post.requestBody.content["application/json"].schema.properties.unreportedAlertMinutes;
 assert.deepEqual([posted.type,posted.minimum,posted.maximum],["integer",0,1440]);assert.ok(http.includes('"unreportedAlertMinutes"'));
 assert.match(forms,/initial\.unreportedAlertMinutes!==undefined\?\{unreportedAlertMinutes:wait\}:\{\}/,"an older service is never sent it");
});
test("the scan form takes the images, so a hospital without a radiologist keeps them too",()=>{
 const bench=read("apps/web/components/imaging/ImagingWorkbench.tsx");
 const scan=bench.slice(bench.indexOf("t.confirmAcquisition")-2500,bench.indexOf("t.confirmAcquisition"));
 assert.match(scan,/<AttachImages lang=\{lang\} requestId=\{chosen\.requestId\}\/>/);
});
