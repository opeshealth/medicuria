/**
 * The owner's order of 28 December 2026 after the desk audit: "Make them configurable in control panel." Each decision is a registered setting with a
 * default, changed in the control panel, and the service and the database obey it. Source-text checks: the Java and SQL here are not run by this file.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {formBody} from "../apps/web/lib/identity-and-access/workforce-proxy.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r","");
const settings=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
const of=key=>{const s=(Array.isArray(settings)?settings:settings.settings).find(x=>x.key===key);assert.ok(s,key+" is registered");return s;};
const SIGNIN="services/staff-signin/src/main/java/org/medicuria/signin/",PROG="services/programmes-core/src/main/java/org/medicuria/programmes/";
const LEADERS=["JOB_HOSPITAL_DIRECTOR","JOB_IT_ADMINISTRATOR","JOB_MEDICAL_DIRECTOR","JOB_PRIVACY_AUDIT_OFFICER","JOB_WARD_MANAGER"];

test("reception sees the Health ID: a setting that is on, read with the desk's own narrow right, never with programmes:identity:read",()=>{
 const s=of("programmes.reception_reads_health_id");
 assert.equal(s.default,1);assert.equal([].concat(s.topic)[0],"Health coverage and Health ID");
 assert.match(s.labelEn,/^Reception sees the patient's Health ID/);assert.match(s.labelFr,/^La réception voit l’identifiant santé du patient/);
 assert.equal(s.web.module.key,"reception_reads_health_id","the control panel changes it through the programmes settings");
 assert.match(read(PROG+"FacilitySettings.java"),/new Spec\(RECEPTION_READS_HEALTH_ID,"Reception sees the patient's Health ID","La réception voit l'identifiant santé du patient",1,0,1\)/);
 const domain=read(PROG+"Domain.java");
 assert.match(domain,/HEALTH_ID_READ="programmes:healthid:read"/);assert.match(domain,/STATISTICS_READ,HEALTH_ID_READ\);/);
 const hid=read(PROG+"HealthIds.java"),at=hid.indexOf("public Map<String,Object> issuedLinks("),body=hid.slice(at,hid.indexOf("static List<UUID> refs(",at));
 assert.match(body,/boolean full=a\.has\(Perm\.IDENTITY_READ\);\n\s*if\(!full\)a\.require\(Perm\.HEALTH_ID_READ\);/,"a person with neither right is refused");
 assert.match(body,/!full&&FacilitySettings\.current\(db\)\.get\(FacilitySettings\.RECEPTION_READS_HEALTH_ID\)!=1\?m\("items",List\.of\(\),"shown",false\)/,"off: an empty answer that says so, read inside the scoped transaction");
 // The narrow right opens this one read only.
 assert.equal((hid.match(/HEALTH_ID_READ/g)??[]).length,1);
 for(const f of ["Api.java","Care.java","Coverage.java","Governance.java"])assert.doesNotMatch(read(PROG+f),/HEALTH_ID_READ/);
 assert.match(read("deploy/synthetic/init/pilot-roles.catalog"),/^registrar\|programmes\|\|programmes:healthid:read$/m);
 assert.doesNotMatch(read("deploy/synthetic/init/pilot-roles.catalog"),/^registrar\|programmes\|\|.*programmes:identity:read/m);
 const contract=read("contracts/openapi/medicuria-programmes-v1.yaml"),op=contract.slice(contract.indexOf("  /identity/health-id-links:"));
 assert.match(op.slice(0,1500),/- programmes:identity:read\n\s+- programmes:healthid:read/);assert.match(op.slice(0,3000),/- items\n\s+- shown/);
});
test("the reception pages ask with either right, and a switched-off answer is a dash, never 'Not linked'",()=>{
 assert.match(read("apps/web/lib/app-shell/module-status.mjs"),/"read\.healthIds":\["programmes",\["programmes:identity:read","programmes:healthid:read"\]\]/);
 const src=read("apps/web/components/dashboards/office/ReceptionPages.tsx");
 assert.match(src,/if\(state\.phase!=="ready"\|\|state\.data\.shown===false\)return "";/);
 assert.match(src,/const read=r\.ok&&Array\.isArray\(r\.data\?\.items\)&&r\.data\?\.shown!==false;/);
 assert.doesNotMatch(src,/health-id-links[^\n]*POST/,"read only: the desk never creates or links a Health ID");
});
test("the identity second person at registration is a setting in the control panel, obeyed by the service and the database",()=>{
 const s=of("workflowRules.registration.identity_second_person");
 assert.equal(s.default,true);assert.ok(s.web.write,"changed in the control panel");assert.ok(s.labelEn&&s.labelFr&&s.helpEn&&s.helpFr);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/registration/PatientIdentityJdbc.java"),/if\(alone&&WorkflowRules\.on\(c,a,WorkflowRule\.REGISTRATION_IDENTITY_SECOND_PERSON\)\)throw new Refused\("maker_checker_same_person"\);/);
 assert.match(read("services/clinical-core/db/migration/V1543__m01_identity_by_one_person_is_a_setting.sql"),/IF clinical_workflow_rule_on\(NEW\.tenant_id, NEW\.facility_id, 'registration\.identity_second_person'\) THEN/);
});
test("Verify identity starts with the document typed at registration: the clerk confirms and does not retype",async()=>{
 const src=read("apps/web/components/dashboards/office/ReceptionWorkflows.tsx"),at=src.indexOf("export function VerifyForm("),form=src.slice(at,src.indexOf("type Cand=",at));
 assert.match(form,/bff<\{items:AttributeItem\[\]\}>\("registry","GET","attributes\/"\+patientId\)/);
 assert.match(form,/if\(!live\|\|touched\.current\|\|/,"what the clerk already typed is never overwritten");
 assert.match(form,/setEv\(evidenceOfDocument\(doc\.code\?\?""\)\);setNo\(number\);setFromRecord\(true\);/);
 assert.match(form,/data-reception-verify-from-record/);assert.match(form,/Repris de l’enregistrement/);assert.match(form,/Taken from the registration/);
 // The hospital's own document codes are matched by what they name; an unknown one leaves the choice to the clerk.
 const fn=/export function evidenceOfDocument\(code:string\):string\{([\s\S]*?)\n\}/.exec(src)[1].replace(/const c=code\.toUpperCase\(\);/,"const c=code.toUpperCase();");
 const CODES=/const EVIDENCE_CODES=(\[[^\]]+\]);/.exec(src)[1],evidenceOfDocument=new Function("code","const EVIDENCE_CODES="+CODES+";"+fn);
 assert.equal(evidenceOfDocument("NATIONAL_ID"),"NATIONAL_ID");assert.equal(evidenceOfDocument("cni"),"NATIONAL_ID");assert.equal(evidenceOfDocument("ID_CNI"),"NATIONAL_ID");
 assert.equal(evidenceOfDocument("PASSEPORT"),"PASSPORT");assert.equal(evidenceOfDocument("ACTE_NAISSANCE"),"BIRTH_CERTIFICATE");assert.equal(evidenceOfDocument("PERMIS_CONDUIRE"),"DRIVING_LICENCE");
 assert.equal(evidenceOfDocument("CARTE_SEJOUR"),"RESIDENCE_PERMIT");assert.equal(evidenceOfDocument("CLINIC_CARD"),"","unknown: the clerk picks");
 // The fields another change added to Correct details stay.
 for(const id of ["correct-id-number"])assert.ok(src.includes('id="'+id+'"'),id);
});
test("who reviews emergency access is a pick among leader jobs, on from the first day, changed by two people",()=>{
 const s=of("m33.emergencyAccess.reviewJobs");
 assert.equal(s.labelEn,"Who reviews emergency access");assert.equal(s.labelFr,"Qui examine les accès d’urgence");
 assert.equal(s.default,"JOB_HOSPITAL_DIRECTOR,JOB_PRIVACY_AUDIT_OFFICER");assert.equal(s.approval,"two-person");assert.equal([].concat(s.topic)[0],"Emergency access");
 const field=s.web.write.fields.find(f=>f.name==="values.erjobs");
 assert.deepEqual(field.tick,LEADERS);assert.equal(field.tickOpen,undefined,"only leaders can be picked");assert.equal(s.web.write.secondPerson,true);
 for(const code of LEADERS){assert.equal(field.optionLabels[code].length,2);assert.match(read("deploy/synthetic/init/job-access.catalog"),new RegExp("\\|"+code+"\\|"),code+" is a job of the catalogue");}
 const drv=of("m33.emergencyAccess.directorReviews");assert.equal(drv.default,true);assert.equal(drv.approval,"two-person");
 const store=read(SIGNIN+"AdminSettingsStore.java");
 assert.match(store,/REVIEW_LEADERS = Set\.of\("JOB_HOSPITAL_DIRECTOR", "JOB_MEDICAL_DIRECTOR", "JOB_PRIVACY_AUDIT_OFFICER", "JOB_WARD_MANAGER", "JOB_IT_ADMINISTRATOR"\)/);
 assert.match(store,/case "erjobs" -> \{[\s\S]{0,260}if \(jobs\.isEmpty\(\) \|\| !REVIEW_LEADERS\.containsAll\(jobs\)\) throw new Refused\("invalid_value", 422\);/,"never empty, leaders only");
 assert.match(store,/boolean single = !Boolean\.parseBoolean\(now\.get\("_secondPerson"\)\) && !"false"\.equals\(changed\.get\("drv"\)\) && !changed\.containsKey\("erjobs"\);/,"the reviewers, and switching the director off, always wait for a second person");
 assert.match(store,/KEYS = List\.of\([^)]*"erjobs"\)/);
 const controller=read(SIGNIN+"AdminSettingsController.java");
 assert.equal((controller.match(/makesOwnReviewer\(facility, actor, /g)??[]).length,2,"nobody proposes or approves a job of their own as reviewer");
 assert.match(read(SIGNIN+"AdministrationSettingsSync.java"),/SELECT medicuria_identity\.set_emergency_review_jobs\(\?,\?\)::text/);
 const v447=read("services/staff-signin/db/migration/V447__director_reviews_emergency_access_by_default.sql");
 assert.match(v447,/ALTER COLUMN director_reviews_emergency SET DEFAULT true;/);assert.match(v447,/ADD COLUMN emergency_review_jobs text CHECK\(/);
 assert.match(v447,/AND NOT EXISTS\(SELECT 1 FROM medicuria_signin\.settings_proposals p WHERE p\.cell_id=s\.cell_id AND p\.changes \? 'drv'\);/,"a hospital that decided keeps its choice");
 assert.ok(existsSync(new URL("../services/staff-signin/db/undo/U447__director_reviews_emergency_access_by_default.sql",import.meta.url)));
 // The web door carries the new key and nothing longer than the table takes.
 const identity={adminId:"11111111-1111-4111-8111-111111111111",facility:"22222222-2222-4222-8222-222222222222"},body=v=>formBody("/internal/workforce/settings/proposals",{commandId:"33333333-3333-4333-8333-333333333333",reason:"Chosen by the board",values:v},identity);
 assert.equal(body({erjobs:"JOB_HOSPITAL_DIRECTOR,JOB_MEDICAL_DIRECTOR"}).form?.get("erjobs")??body({erjobs:"JOB_HOSPITAL_DIRECTOR,JOB_MEDICAL_DIRECTOR"}).get?.("erjobs"),"JOB_HOSPITAL_DIRECTOR,JOB_MEDICAL_DIRECTOR");
 assert.equal(body({erjobs:"J".repeat(401)}).error,"invalid_request");
});
test("the identity database mirrors the pick: a chosen job reviews, the list is never empty, and nobody reviews their own access",()=>{
 const sql=read("services/identity/db/emergency_access_reviewers_v1.sql");
 assert.match(sql,/ADD COLUMN IF NOT EXISTS may_review_emergency_access boolean;/);
 assert.match(sql,/COALESCE\(p_chosen,p_code='JOB_PRIVACY_AUDIT_OFFICER' OR \(p_code='JOB_HOSPITAL_DIRECTOR'\n\s+AND COALESCE\(\(SELECT s\.director_reviews_emergency [^)]*\),true\)\)\)/,"until chosen: the privacy officer, and the director while the earlier switch is on");
 assert.match(sql,/CREATE OR REPLACE FUNCTION medicuria_identity\.bg_director_reviews\(p_cell uuid,p_fac uuid,p_who uuid\)[\s\S]{0,120}SELECT medicuria_identity\.bg_reviews_by_job\(p_cell,p_fac,p_who\)\n\s+OR \(NOT medicuria_identity\.bg_review_jobs_chosen\(p_cell\)/,"the one question bg_assert_authority asks; the chosen list wins over the earlier switch");
 assert.match(sql,/IF NOT EXISTS\(SELECT 1 FROM medicuria_identity\.job_access WHERE cell_id=p_cell AND active AND profile_code=ANY\(v_jobs\)\) THEN RETURN false; END IF;/,"a list without a job of this hospital changes nothing: the review cannot be switched off");
 // Never a setting, and unchanged: the reviewer is another person, and every review step asks bg_assert_authority, which asks bg_director_reviews.
 assert.match(read("services/identity/db/break_glass_v1.sql"),/IF p_reviewer=g\.actor_id THEN RAISE EXCEPTION 'SELF_REVIEW_FORBIDDEN' USING ERRCODE='42501'; END IF;/);
 assert.match(read("services/identity/db/access_decisions_v1.sql"),/IF p_cap='REVIEW' AND medicuria_identity\.bg_director_reviews\(p_cell,p_fac,p_who\) THEN RETURN; END IF;/);
 assert.doesNotMatch(sql,/review_break_glass\(p_grant|CREATE OR REPLACE FUNCTION medicuria_identity\.review_break_glass/,"the review step itself is not touched");
 // Installed everywhere the identity files are: order, checksum (LF), demo start, CI, release list; its undo exists.
 const order=read("services/identity/db/restore-order.txt").split("\n");
 assert.equal(order.indexOf("emergency_access_reviewers_v1.sql"),order.indexOf("emergency_access_settings_v1.sql")+1);
 assert.ok(order.indexOf("access_decisions_v1.sql")<order.indexOf("emergency_access_reviewers_v1.sql"),"it replaces a function of access_decisions_v1.sql, so it comes after it");
 const sha=createHash("sha256").update(sql).digest("hex");
 assert.ok(read("services/identity/db/MANIFEST.sha256").includes(sha+" identity owner emergency_access_reviewers_v1.sql\n"));
 for(const f of ["deploy/synthetic/init/identity-init.sh",".github/workflows/staff-signin-ci.yml"])assert.match(read(f),/emergency_access_settings_v1 emergency_access_reviewers_v1[ ;]/,f);
 const release=read("registers/release-files.txt");
 for(const f of ["services/identity/db/emergency_access_reviewers_v1.sql","services/staff-signin/db/migration/V447__director_reviews_emergency_access_by_default.sql","services/staff-signin/db/undo/U447__director_reviews_emergency_access_by_default.sql"])assert.ok(release.includes(f+"\n"),f);
 assert.ok(existsSync(new URL("../services/identity/undo/U_emergency_access_reviewers_v1.sql",import.meta.url)));
});
test("insurance cover at reception is a setting that starts off: the desk's own narrow right, the service and the database obey it",async()=>{
 const INS="services/insurance-core/",store=read(INS+"src/main/java/org/medicuria/insurance/InsuranceStore.java"),reg=read(INS+"src/main/java/org/medicuria/insurance/InsuranceRegisterStore.java");
 const s=of("reception_records_cover");
 assert.equal(s.default,false);assert.equal(s.approval,"two-person");assert.equal(s.module,"M20");assert.notEqual(s.state,"gap","the control works");
 const forms=read("registers/facility-settings-forms.json");
 assert.match(forms,/"path": "\/api\/insurance\/proxy\/register-setting-propose",\n\s+"secondPerson": true,\n\s+"fixed": \{\n\s+"key": "reception_records_cover"/);
 // The service: the narrow right, never m20:cover_read, and only while the setting is on; the key is one of the register settings two people decide.
 assert.match(store,/boolean desk=!a\.permissions\(\)\.contains\("m20:coverage"\);\n\s*if\(!a\.permissions\(\)\.contains\("m20:coverage"\)\)a\.require\("m20:cover_record_desk"\);/);
 assert.match(store,/if\(desk&&!deskRecordsCover\(a\)\)throw new Problem\("reception_cover_off"\);/);
 assert.match(store,/recorded_at_desk\) VALUES\(\?,\?,\?,\?,\?,\?,\?,\?,\?,\?,\?,\?,\?\)",\n\s*id,a\.cell\(\),a\.facility\(\),patient,payer,policy,member,holder,from,to,a\.id\(\),cardRef,desk\);/);
 assert.match(store,/public Map<String,Object> deskInsurers\(Actor a\)\{\n\s*a\.require\("m20:cover_record_desk"\);/);
 assert.doesNotMatch(store,/require\("m20:cover_read"\);[^\n]*\n[^\n]*INSERT INTO medicuria_insurance\.coverages/);
 assert.match(reg,/static final String DESK_KEY="reception_records_cover";/);assert.match(reg,/all\.add\(Map\.of\("key",DESK_KEY,"value",store\.deskRecordsCover\(a\)\)\);/);
 assert.match(read(INS+"src/main/java/org/medicuria/insurance/InsuranceApplication.java"),/"m20:cover_record_desk",/);
 // The database: the key is accepted as a yes/no, off until approved, and a cover marked as the desk's is refused while it is off.
 const sql=read(INS+"db/migration/V1303__m20_reception_records_cover.sql");
 assert.equal((sql.match(/'reception_records_cover'/g)||[]).length>=3,true);
 assert.match(sql,/setting_key='reception_records_cover' AND c\.status='APPROVED' ORDER BY c\.decided_at DESC LIMIT 1\),false\)/);
 assert.match(sql,/IF NEW\.recorded_at_desk AND NOT medicuria_insurance\.reception_records_cover\(NEW\.cell_id,NEW\.facility_id\) THEN\n\s*RAISE EXCEPTION/);
 assert.match(sql,/BEFORE INSERT ON medicuria_insurance\.coverages/);
 assert.ok(existsSync(new URL("../"+INS+"db/undo/U1303__m20_reception_records_cover.sql",import.meta.url)));
 for(const f of ["migration/V1303","undo/U1303"])assert.match(read("registers/release-files.txt"),new RegExp("services/insurance-core/db/"+f+"__m20_reception_records_cover\\.sql"));
 assert.match(read(INS+"src/test/java/org/medicuria/insurance/InsurancePgIntegrationTest.java"),/theDeskRecordsACoverOnlyWhileTheHospitalSaysSo/);
 // The contract came first: the desk's read and the two rights of the write.
 const api=JSON.parse(read("contracts/openapi/medicuria-m20-insurance-v1.json")).paths;
 assert.equal(api["/api/v1/insurance/coverages/desk"].get["x-required-permission"],"m20:cover_record_desk");
 assert.deepEqual(api["/api/v1/insurance/coverages"].post["x-required-permission-any"],["m20:cover_record_desk","m20:coverage"]);
 // The job: the receptionist holds the narrow right, and still not m20:coverage or m20:read.
 const line=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").find(l=>l.startsWith("registrar|insurance|"));
 assert.equal(line,"registrar|insurance||m20:cover_read,m20:cover_record_desk");
 // The web: the route is on the fixed list, the page asks only with the right, and shows the fields only when the service says the desk records.
 const {policy,upstreamRoute}=await import("../apps/web/lib/insurance/proxy-policy.ts").catch(()=>({}));
 if(policy){assert.equal(policy("GET","coverage-desk"),true);assert.equal(upstreamRoute("coverage-desk"),"/api/v1/insurance/coverages/desk");}
 else assert.match(read("apps/web/lib/insurance/proxy-policy.ts"),/if\(route==="coverage-desk"\)return base\+"\/coverages\/desk";/);
 const {featureStatuses}=await import("../apps/web/lib/app-shell/module-status.mjs");
 assert.equal(featureStatuses({insurance:{ok:true,permissions:["m20:cover_read","m20:cover_record_desk"]}})["read.coverDesk"],"available");
 assert.notEqual(featureStatuses({insurance:{ok:true,permissions:["m20:cover_read"]}})["read.coverDesk"],"available");
 const page=read("apps/web/components/dashboards/office/ReceptionPages.tsx");
 assert.match(page,/may=useMayRead\("coverDesk"\)/);assert.match(page,/useRead<[^\n]*>\(may\?"\/api\/insurance\/proxy\/coverage-desk":null\)/);
 assert.match(page,/const on=!stopped&&desk\.phase==="ready"&&desk\.data\.recording===true/);
 assert.match(page,/data-reception-insurance-desk/,"with the switch off the desk still sends the patient to the insurance desk");
 for(const w of ["Numéro de police","Numéro d’adhérent","Valable jusqu’au","Assureur"])assert.ok(page.includes(w),w);
});
test("the desk's narrow right opens no count and no page of the programmes service",async()=>{
 const {featureStatuses}=await import("../apps/web/lib/app-shell/module-status.mjs");
 const desk=featureStatuses({programmes:{ok:true,permissions:["programmes:healthid:read"]}});
 assert.equal(desk["read.healthIds"],"available");assert.equal(desk["read.healthIdCounts"],"role","the chart of linked records is not asked with the narrow right");
 for(const k of ["programmes.surveillance","programmes.coverage","programmes.finance","programmes.exchange","programmes.feedback","read.programmeFollowUp","read.programmeCoverage","read.programmeFinance"])assert.notEqual(desk[k],"available",k);
 assert.match(read("apps/web/components/dashboards/office/ReceptionPages.tsx"),/const mayCount=useMayRead\("healthIdCounts"\),canOhn=ohnModule&&mayCount;/);
});
test("the records officer reads the Health ID too, the phone's job list knows both rights, and the chosen reviewers are told when a review waits",()=>{
 const roles=read("deploy/synthetic/init/pilot-roles.catalog").split("\n");
 assert.ok(roles.includes("identityadmin|programmes||programmes:healthid:read"));
 const phone=JSON.parse(read("apps/workforce-mobile/src/medicuria/jobRights.generated.json"));
 for(const job of ["jobreceptionist","jobmedicalrecordsofficer"]){
  assert.ok(phone[job].rights.includes("programmes:healthid:read"),job);assert.ok(!phone[job].rights.includes("programmes:identity:read"),job);
  assert.deepEqual(phone[job].rights,[...phone[job].rights].sort(),job+" stays sorted as the tool writes it");
 }
 assert.ok(phone.jobreceptionist.rights.includes("m20:cover_record_desk"));assert.ok(!phone.jobmedicalrecordsofficer.rights.includes("m20:cover_record_desk"));
 // A job that reviews and is never told would leave the access unreviewed: the message goes to the chosen jobs too, never to the person of the access.
 const sql=read("services/identity/db/emergency_access_reviewers_v1.sql");
 const fn=sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION medicuria_identity.emergency_review_notices"));
 assert.match(fn,/UNION\n\s+SELECT a\.actor_id FROM medicuria_identity\.staff_assignments a JOIN medicuria_identity\.job_access j USING\(cell_id,facility_id,profile_code\)/);
 assert.match(fn,/medicuria_identity\.bg_job_reviews\(p_cell,j\.profile_code,j\.may_review_emergency_access\)\) r ON r\.actor_id<>w\.actor_id/);
 assert.match(read("services/identity/undo/U_emergency_access_reviewers_v1.sql"),/JOIN medicuria_identity\.bg_authorities r ON r\.cell_id=p_cell AND r\.facility_id=w\.facility_id AND r\.can_review/);
});
