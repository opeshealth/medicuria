// Whoever may change a hospital setting may also read its present value, so that no row of the settings page says "Not shown to your job"
// (owner, 26 December 2026). The read is tried with the rights the installed jobs really hold, and never opens a list about patients.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {SETTING_RIGHTS,settingRight} from "../apps/web/lib/facility-configuration/setting-rights.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n"),INIT="deploy/synthetic/init/";
const lines=p=>read(INIT+p).split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
const all=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),settings=(Array.isArray(all)?all:all.settings).filter(s=>s.web?.read);

/** The rights of every persona, from the four lists an installation reads, without the ones taken back later (as in control_panel_rights.test.mjs). */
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
const WHO={administrator:held.get("orgeditor"),director:job("jobhospitaldirector"),it:job("jobitadministrator"),acting:held.get("actingdirector")};

const C="clinical-core/src/main/java/org/medicuria/",O="operations-core/src/main/java/org/medicuria/operations/",RULES="clinical:workflow_rules",NONE=null;
const src=(service,pkg)=>service+"/src/main/java/org/medicuria/"+pkg+"/";
const HR=src("hr-payroll-core","hr"),PRIVACY=src("privacy-core","privacy"),RELIABLE=src("reliability-core","reliability");
/**
 * The web address of a read; the rights that open it, any one of them (NONE: every signed-in member of staff); the file of the check; the method
 * or route after which it stands ("" when the text is the only one of its kind); and the check itself. A changed check fails the test here first.
 */
const READS=[
 [/^analytics\/proxy\/facility-settings$/,["m28:report_read","m28:stat_read"],src("analytics-core","analytics")+"FacilitySettings.java","view(Actor a)","!a.has(Perm.REPORT_READ)&&!a.has(Perm.STAT_READ)"],
 [/^analytics\/proxy\/feed-settings$/,["m28:report_read"],src("analytics-core","analytics")+"IngestService.java","feedSettings(Actor a)","a.require(Perm.REPORT_READ)"],
 [/^analytics\/proxy\/suppression-policies$/,["m28:report_read"],src("analytics-core","analytics")+"MetricService.java","listPolicies(Actor a","Perm.REPORT_READ"],
 [/^audit\/proxy\/settings$/,["m34:activity_all"],src("audit-core","auditcore")+"ActivityStore.java","settings(Actor actor)","actor.require(ALL)"],
 [/^audit\/proxy\/review-settings$/,["m34:activity_all"],src("audit-core","auditcore")+"ReviewJobs.java","settings(Actor actor)","actor.require(WRITE)"],
 [/^pharmacy\/proxy\/second-person$/,["pharmacy.read","pharmacy.stock.propose","pharmacy.stock.approve","pharmacy.config.propose","pharmacy.config.review","pharmacy.exception.resolve","pharmacy.supplier.follow_up"],src("pharmacy-core","pharmacy")+"SecondPersonService.java"," read(Actor a)","Collections.disjoint(a.grants(),READERS)"],
 [/^beds\/proxy\/doctor-desk-settings$/,["medication:read",RULES],C+"longitudinal/DoctorDeskHttpHandler.java","","!reviews&&!a.capabilities().contains(DoctorDeskSettings.CHANGE)"],
 [/^beds\/proxy\/ward-list-settings$/,["bed:read",RULES],C+"wardlist/WardListSettings.java","","!a.capabilities().contains(READ)&&!a.capabilities().contains(CHANGE)"],
 [/^beds\/proxy\/ward-observation-settings$/,["bed:read",RULES],C+"wardlist/WardObservationSettings.java","","!a.capabilities().contains(READ)&&!a.capabilities().contains(CHANGE)"],
 [/^billing-and-cashier\/proxy\/config\//,["m19:config_read","m19:read"],O+"billing/BillingConfigService.java","",'if(!a.permissions().contains("m19:config_read"))a.require("m19:read")'],
 [/^billing-and-cashier\/proxy\/print\/templates$/,["m19:read"],O+"billing/BillingPrintService.java"," templates(",'a.require("m19:read")'],
 [/^billing-and-cashier\/proxy\/settings$/,["m19:read"],O+"FacilitySettings.java","view(OperationWorkflow.Actor a","a.require(readPermission(module))"],
 [/^blood-bank\/proxy\/facility-settings$/,["m15:read","m15:configure"],O+"FacilitySettings.java","view(OperationWorkflow.Actor a","if(!mayEdit(a.permissions(),module))a.require(readPermission(module))"],
 [/^blood-bank\/proxy\/polic/,["m15:read"],O+"blood/BloodStore.java","",'a.require("m15:read")'],
 [/^clinical\/observation-governance\//,["observation:settings_manage"],C+"observation/ObservationAlertJdbc.java"," readSettings(","FacilitySafetySettings.need(a)"],
 [/^clinical\/triage\/arrivals\/settings$/,["consultation:manage","consultation:settings_manage"],C+"triage/ConsultationArrivalHttpHandler.java","",'!arrivalStaff(a)&&!any(a,"note.write",ConsultationHttpHandler.SETTINGS)'],
 [/^clinical\/triage\/consultation\/queue\/home-settings$/,["triage:read","consultation:manage","consultation:settings_manage"],C+"triage/ConsultationHttpHandler.java","",'need(a,"triage:read",MANAGE,SETTINGS)'],
 [/^clinical\/triage\/queue-calls\/display-settings$/,["consultation:manage","consultation:settings_manage"],C+"triage/QueueCallHttpHandler.java","","if(settings)need(a,ConsultationHttpHandler.MANAGE,ConsultationHttpHandler.SETTINGS)"],
 [/^clinical\/triage\/emergency\/settings$/,["triage:read",RULES],C+"triage/EmergencyCaseEventHttpHandler.java","void needSettings(","if(!a.capabilities().contains(EmergencySettings.CHANGE))need(a,READ)"],
 [/^content\/proxy\/governance\/settings$/,["m30:governance_read","m30:governance_settings"],src("clinical-content-core","content")+"GovernanceService.java","settings(Actor a)","if(!a.grants().contains(Perm.GOV_READ))a.require(Perm.GOV_SETTINGS)"],
 [/^content\/proxy\/governance\/second-jobs$/,["m30:governance_settings"],src("clinical-content-core","content")+"SecondJobs.java","settings(Actor a)","a.require(Perm.GOV_SETTINGS)"],
 [/^offline\/proxy\/second-jobs$/,["m38:contract_manage"],src("offline-sync-core","offline")+"SecondJobs.java","settings(Actor a)","a.require(Perm.CONTRACT_MANAGE)"],
 [/^programmes\/proxy\/second-jobs$/,["programmes:settings:manage"],src("programmes-core","programmes")+"SecondJobs.java","settings(Actor a)","a.require(Perm.SETTINGS_MANAGE)"],
 [/^devices-and-gateways\/proxy\/policy$/,["m36:read","m36:policy_propose","m36:policy_decide","m36:settings_decide"],O+"devices/M36Service.java"," policies(","m36:policy_propose"],
 [/^diagnoses\/proxy\/settings\/work-by-job$/,["authority:read","authority:work_by_job"],C+"facility/PractitionerRegistryJdbc.java"," workByJob(",'if(!a.capabilities().contains(JOB_SETTING_RIGHT))need(a,"authority:read")'],
 [/^hospital-settings\/proxy\/workflow-rules$/,[RULES,"clinical:record_access_rule"],C+"workflowrules/WorkflowRules.java"," view(","!a.capabilities().contains(CHANGE)&&!a.capabilities().contains(RECORD_ACCESS)"],
 [/^hr\/proxy\/facility-settings$/,["m24:roster_read","m24:settings_manage"],HR+"FacilitySettings.java","view(Actor a)","if(!a.has(Perm.SETTINGS_MANAGE))a.require(Perm.ROSTER_READ)"],
 [/^hr\/proxy\/shift-templates$/,["m24:roster_read","m24:settings_manage"],HR+"TimeService.java","templates(Actor a)","!a.has(Perm.ROSTER_READ)&&!a.has(Perm.SETTINGS_MANAGE)"],
 [/^hr\/proxy\/rule-sets$/,["m24:payroll_read","m24:rules_manage","m24:rules_approve","m24:settings_manage"],HR+"PayrollService.java","listRuleSets(Actor a)","!a.has(Perm.SETTINGS_MANAGE)&&!a.has(Perm.RULES_MANAGE)&&!a.has(Perm.RULES_APPROVE)"],
 [/^identity-and-access\/workforce\/director-stand-ins$/,["m33:settings_manage"],"identity/db/director_stand_in_v1.sql","FUNCTION medicuria_identity.director_stand_in_page(","stand_in_leader_jobs(p_cell,p_fac,p_by)"],
 [/^identity-and-access\/workforce\/settings$/,["m33:settings_manage"],"staff-signin/src/main/java/org/medicuria/signin/AdminSettingsController.java","","authorizeSetter(auth, actor, facility"],
 [/^imaging\/proxy\/config\//,["imaging:read","imaging:settings_propose","imaging:settings_approve"],C+"imaging/ImagingJdbc.java","listConfig(",'needAny(a,"imaging:read",SETTINGS_PROPOSE,SETTINGS_APPROVE)'],
 [/^imaging\/proxy\/settings$/,["imaging:read","imaging:settings_propose","imaging:settings_approve"],C+"imaging/ImagingJdbc.java","imagingSettingsView(",'needAny(a,"imaging:read",SETTINGS_PROPOSE,SETTINGS_APPROVE)'],
 [/^incidents\/proxy\/settings$/,[RULES],C+"incidents/IncidentJdbc.java","",'!a.capabilities().contains("clinical:workflow_rules"))throw'],
 [/^insurance\/proxy\/register-settings$/,["m20:read"],"insurance-core/src/main/java/org/medicuria/insurance/InsuranceRegisterStore.java","",'a.require("m20:read")'],
 [/^integrations\/proxy\/facility-settings$/,["m35:read","m35:configure"],src("integration-management-core","integrationmanagement")+"IntegrationStore.java"," settings(Actor a)",'if(!a.permissions().contains("m35:configure"))a.require("m35:read")'],
 [/^lab\/proxy\/config\//,["lab:read","lab:config_propose","lab:config_review"],C+"laboratory/LabConfigService.java"," list(","guardSetup("],
 [/^lab\/proxy\/lab-settings$/,["lab:read","lab:config_propose","lab:config_review"],C+"laboratory/LabSettingsService.java"," view(","guardSetup("],
 [/^lab\/proxy\/order-flow-settings$/,["clinical:order_flow_settings"],C+"laboratory/LabHttpHandler.java","","guard(x.a(), org.medicuria.orderflow.OrderFlowSettings.CHANGE)"],
 [/^maternity\/proxy\/vaccine-calendar$/,["maternity:read",RULES],C+"nursing/ChildHealthJdbc.java"," calendar(","readRules(a)"],
 [/^maternity\/proxy\/settings$/,["maternity:read",RULES],C+"nursing/MaternityJdbc.java"," readSettings(","readRules(a)"],
 [/^maternity\/proxy\/pressure-settings$/,["maternity:read",RULES],C+"nursing/MaternityJdbc.java"," readPressureSettings(","readRules(a)"],
 [/^maternity\/proxy\/antenatal-test-settings$/,["maternity:read",RULES],C+"nursing/MaternityJdbc.java"," readAntenatalTestSettings(","readRules(a)"],
 [/^maternity\/proxy\/birth-alert-settings$/,["maternity:read",RULES],C+"nursing/MaternityJdbc.java"," readBirthAlertSettings(","readRules(a)"],
 [/^maternity\/proxy\/newborn-settings$/,["maternity:read",RULES],C+"nursing/MaternityJdbc.java"," readNewbornSettings(","readRules(a)"],
 [/^medication\/proxy\/reviewSettings$/,["medication:read",RULES],C+"medication/MedicationJdbc.java"," reviewSettings(",'contains("clinical:workflow_rules")'],
 [/^medication\/proxy\/roundTimes$/,["medication:read",RULES],C+"medication/MedicationRoundTimes.java","",'if(!a.capabilities().contains("clinical:workflow_rules"))need(a,"medication:read")'],
 [/^medication\/proxy\/witnessList$/,["medication:read",RULES],C+"medication/MedicationWitnessList.java","",'if(!a.capabilities().contains("clinical:workflow_rules"))need(a,"medication:read")'],
 [/^nursing\/proxy\/care-plan-settings$/,["nursing_plan:read",RULES],C+"nursing/CarePlanSettings.java","","!a.capabilities().contains(CHANGE)"],
 [/^nursing\/proxy\/doctor-own-report-settings$/,[RULES],C+"nursing/DoctorReportSettings.java","","NursingDb.need(a,CHANGE)"],
 [/^nursing\/proxy\/doctor-report-settings$/,[RULES],C+"nursing/NurseDoctorReportSettings.java","","&&!caps.contains(CHANGE))throw"],
 [/^nursing\/proxy\/handover-settings$/,["nursing_handover:read",RULES],C+"nursing/NursingHandoverJdbc.java"," settingsView(",'needAny(a,"nursing_handover:read","clinical:workflow_rules")'],
 [/^nursing\/proxy\/policies$/,["nursing_policy:read"],C+"nursing/NursingPolicyJdbc.java","",'NursingDb.need(a,"nursing_policy:read")'],
 [/^nursing\/proxy\/task-reminder-settings$/,[RULES],C+"nursing/NursingTaskReminders.java","","!a.capabilities().contains(CHANGE)"],
 [/^nursing\/proxy\/task-reopen-settings$/,[RULES],C+"nursing/NursingTaskReopenSettings.java","","&&!caps.contains(CHANGE))throw"],
 [/^nursing\/proxy\/ward-round-settings$/,[RULES],C+"nursing/WardRoundJdbc.java","settings(TrustedAccessContext a)","!a.capabilities().contains(READ)&&!a.capabilities().contains(SETTINGS)"],
 [/^fleet\/proxy\/facility-settings$/,["m39:fleet_read","m39:config_manage","m39:config_approve"],src("cell-lifecycle-core","fleet")+"FacilitySettings.java","view(Actor a)","if(!mayEdit(a))a.require(Perm.FLEET_READ)"],
 [/^nutrition\/proxy\/facility-settings$/,["m26:worklist_read","m26:settings_manage"],src("nutrition-core","nutrition")+"FacilitySettings.java","view(Actor a)","if(!a.grants().contains(Perm.SETTINGS_MANAGE))a.require(Perm.WORKLIST_READ)"],
 [/^offline\/proxy\/facility-settings$/,["m38:sync_read","m38:contract_manage"],src("offline-sync-core","offline")+"FacilitySettings.java","view(Actor a)","if(!a.has(Perm.CONTRACT_MANAGE))a.require(Perm.SYNC_READ)"],
 [/^operations\/proxy\/M14\/config$/,["m14:read","m14:configure","m14:settings_manage","m14:configure_approve"],O+"M14Service.java"," listConfig(","m14:configure_approve"],
 [/^operations\/proxy\/M(?:14|21|22|23|25|27|29|31)\/facility-settings$/,m=>[m+":read",m+":settings_manage",...(m==="m29"?[]:[m+":configure"])],O+"FacilitySettings.java","view(OperationWorkflow.Actor a","if(!mayEdit(a.permissions(),module))a.require(readPermission(module))"],
 [/^operations\/proxy\/M21\/procurement\/code-sets$/,["m21:read","m21:configure","m21:settings_manage"],O+"ProcurementCodeService.java","",'actor.requireAny("m21:read","m21:configure","m21:settings_manage")'],
 [/^operations\/proxy\/M21\/procurement\/policy$/,["m21:read","m21:configure","m21:settings_manage"],O+"ProcurementGovernanceService.java","",'actor.requireAny("m21:read","m21:configure","m21:settings_manage")'],
 [/^operations\/proxy\/M22\/stores\/reports\/reorder$/,["m22:read","m22:reorder","m22:settings_manage"],O+"StockControlService.java"," reorderReport(OperationWorkflow.Actor actor,ListPage",'actor.requireAny("m22:read","m22:reorder","m22:settings_manage")'],
 [/^operations\/proxy\/M23\/maintenance\/policies$/,["m23:read","m23:pm_propose","m23:pm_approve","m23:settings_manage"],O+"MaintenanceService.java"," policies(",'a.requireAny("m23:read","m23:pm_propose","m23:pm_approve","m23:settings_manage")'],
 [/^operations\/proxy\/M27\/authority-evidence\/settings$/,["m27:evidence_configure"],O+"AuthorityEvidenceIssuer.java","settings(Who who)",'who.permissions().contains(permission("configure"))'],
 [/^operations\/proxy\/M29\/facility-profile$/,["m29:read"],O+"FacilityProfileService.java","",'actor.require("m29:read")'],
 [/^operations\/proxy\/M31\/retention\/catalogue$/,["m31:read","m31:create","m31:approve","m31:settings_approve"],O+"DocumentRetentionService.java"," catalogue(",'!actor.permissions().contains("m31:create")&&!actor.permissions().contains("m31:approve")'],
 [/^operations\/proxy\/M31\/signing-settings$/,["m31:approve","m31:settings_approve"],O+"NativeSigningService.java"," settings(OperationWorkflow.Actor a)","settingsOfficer(a)"],
 [/^operations\/proxy\/connectors\/M37\/receipt-keys$/,["m37:approve","m37:settings_manage"],O+"NotificationDeliveryApi.java"," receiptKeys(",'a.requireAny("m37:approve",NotificationDeliveryService.SETTINGS)'],
 [/^operations\/proxy\/connectors\/M37\//,["m37:deliver"],O+"NotificationDeliveryService.java","",'a.require("m37:deliver")'],
 [/^patient-portal\/proxy\/admin\/settings$/,["m18:portal_settings"],src("portal-core","portal")+"PortalAdminStore.java","",'actor.require("m18:portal_settings")'],
 [/^patient-portal\/proxy\/config$/,["m18:admin_read","m18:config_manage"],src("portal-core","portal")+"PortalStore.java"," listing(","m18:config_manage"],
 [/^privacy\/proxy\/care-consents\/settings$/,["m32:care_consent_record","m32:directive_create","m32:read","m32:settings_manage"],PRIVACY+"CareConsents.java","","any(actor,SETTING_READERS)"],
 [/^privacy\/proxy\/consent-followups\/settings$/,["m32:read","m32:settings_manage"],PRIVACY+"ConsentFollowups.java"," setting(Actor actor)",'actor.requireSetting("m32:read")'],
 [/^privacy\/proxy\/facility-settings$/,["m32:read","m32:case_review","m32:settings_manage"],PRIVACY+"PersonRules.java"," settings(Actor a)",'if(!mayEdit(a))a.require("m32:read")'],
 [/^privacy\/proxy\/retention-policies$/,["m32:read","m32:settings_manage"],PRIVACY+"PrivacyStore.java"," listing(Actor actor,String table,int limit,int offset",'if("retention_policies".equals(table))actor.requireSetting("m32:read")'],
 [/^privacy\/proxy\/evidence\/settings$/,["m32:evidence_configure"],PRIVACY+"AuthorityEvidenceIssuer.java","settings(Who who)",'who.permissions().contains(permission("configure"))'],
 [/^programmes\/proxy\/facility-settings$/,["programmes:connection:read"],src("programmes-core","programmes")+"FacilitySettings.java","view(Actor a)","a.require(Perm.CONNECTION_READ)"],
 [/^referrals\/proxy\/evidence\/settings$/,["m16:evidence_configure"],src("referrals-core","referrals")+"AuthorityEvidenceIssuer.java","settings(Who who)",'who.permissions().contains(permission("configure"))'],
 [/^referrals\/proxy\/register-settings$/,["m16:read","m16:evidence_configure"],src("referrals-core","referrals")+"ReferralRegisterStore.java"," settings(",'if(!a.permissions().contains("m16:evidence_configure"))a.require("m16:read")'],
 [/^registry\/proxy\/identity-proof-settings$/,["patient:identity-settings"],C+"registration/IdentityProofSettings.java"," read(","if(!a.capabilities().contains(CHANGE))need(a,PatientIdentityProofService.ISSUE)"],
 [/^registry\/proxy\/reception-settings$/,NONE,C+"registration/ReceptionSettings.java","",""],
 [/^reliability\/proxy\/backup-policies$/,["m40:backup_read"],RELIABLE+"PolicyService.java","","a.require(Perm.BACKUP_READ)"],
 [/^reliability\/proxy\/facility-settings$/,["m40:health_read"],RELIABLE+"FacilitySettings.java","view(Actor a)","a.require(Perm.HEALTH_READ)"],
 [/^restricted-records\/proxy\/settings$/,["record:restrict",RULES],C+"persistence/RestrictedRecords.java"," settingsView(","if(!a.capabilities().contains(MARK))need(a,SETTINGS)"],
 [/^scheduling\/proxy\//,["m02:read","m02:facility_settings"],src("scheduling-core","scheduling")+"SchedulingStore.java"," staffResources(Actor a)","settingsReader(a)"],
 [/^specialty\/proxy\/config$/,["m17:read","m17:configure","m17:approve_config"],src("specialty-core","specialty")+"SpecialtyStore.java"," configuration(","m17:approve_config"],
];
/** Reads that stay closed for a job that may change the setting, with the reason. Empty: none is left. */
const EXCEPTIONS=[];
const rowOf=address=>{const p=address.replace(/^\/api\//,"").split("?")[0],row=READS.find(r=>r[0].test(p));return row&&{rights:typeof row[1]==="function"?row[1](p.match(/M\d+/)[0].toLowerCase()):row[1],row};};

test("the table knows the read of every setting, and names no address the register does not",()=>{
 const addresses=[...new Set(settings.map(s=>s.web.read))];
 assert.ok(addresses.length>100);
 assert.deepEqual(addresses.filter(a=>!rowOf(a)),[]);
 assert.deepEqual(READS.filter(r=>!addresses.some(a=>rowOf(a)?.row===r)).map(r=>String(r[0])),[]);
});
test("each of the jobs reads every setting it may change",()=>{
 const refused=[];
 for(const s of settings){
  const steps=["propose:"+s.permission,"decide:"+s.permission,s.permission].filter(settingRight),{rights}=rowOf(s.web.read);
  if(rights===NONE)continue;
  for(const [who,has] of Object.entries(WHO)){
   const changes=steps.some(step=>(SETTING_RIGHTS[step][3]??[step]).some(r=>has.has(r)));
   if(changes&&!rights.some(r=>has.has(r))&&!EXCEPTIONS.some(([w,a])=>w===who&&a===s.web.read))refused.push(who+" "+s.web.read);
  }
 }
 assert.deepEqual([...new Set(refused)],[]);
});
test("the services ask for the rights of the table",()=>{
 const wrong=[];
 for(const [address,,file,after,check] of READS){
  const text=existsSync(new URL("../services/"+file,import.meta.url))?read("services/"+file):"",at=after?text.indexOf(after):0;
  if(!text||at<0||!text.slice(at,after?at+900:undefined).includes(check))wrong.push(address+" "+file);
 }
 assert.deepEqual(wrong,[]);
});
/** The text of one method: from its name to the next line that closes at the level of the class. */
const method=(file,name)=>{const text=read("services/"+file),at=text.indexOf(name);assert.ok(at>=0,file+name);return text.slice(at,at+700).split("\n }")[0];};
test("the right to change a setting opens the settings alone, no list that names a patient",()=>{
 const count=(file,re)=>(read("services/"+file).match(re)??[]).length;
 assert.equal(count(C+"nursing/MaternityJdbc.java",/\breadRules\(/g),1+5,"the five maternity settings");
 assert.equal(count(C+"nursing/ChildHealthJdbc.java",/\breadRules\(/g),1,"the vaccine calendar");
 assert.equal(count(C+"triage/EmergencyCaseEventHttpHandler.java",/\bneedSettings\(/g),1+2,"the emergency settings and the changes that wait");
 const lab=["LabService","LabResultService","LabSettingsService","LabConfigService","LabHttpHandler"].filter(n=>existsSync(new URL("../services/"+C+"laboratory/"+n+".java",import.meta.url)));
 assert.deepEqual(lab.filter(n=>count(C+"laboratory/"+n+".java",/\bguardSetup\(/g)>0).sort(),["LabConfigService","LabSettingsService"]);
 assert.match(method(src("portal-core","portal")+"PortalStore.java"," listing("),/"config_values"/,"the patients' accounts keep their own right");
 for(const [file,name] of [[O+"M14Service.java"," listConfig("],[O+"devices/M36Service.java"," policies("],[src("specialty-core","specialty")+"SpecialtyStore.java"," configuration("],[HR+"PayrollService.java"," listRuleSets("]])
  assert.doesNotMatch(method(file,name).replace(/^\s*\/\/.*$/gm,""),/patient|salary|gross/i,name);
});
test("the web app lets the same rights through, for these reads and no other",async()=>{
 const med=(await import("../apps/web/lib/medication/medication-bff.mjs")).VERBS,dose=(await import("../apps/web/lib/dose-administration/dose-administration-bff.mjs")).VERBS;
 const wider=v=>Object.fromEntries(Object.entries(v).filter(([,s])=>s.or).map(([k,s])=>[k,s.or]));
 assert.deepEqual(wider(med),{reviewSettings:[RULES],roundTimes:[RULES],configList:["medication:config:propose","medication:config:approve"]});
 assert.deepEqual(wider(dose),{pickLists:["medication:policy:propose","medication:policy:approve"]});
 const emergency=read("apps/web/lib/emergency-case-events.mjs");
 assert.equal(emergency.match(/capability:\["triage:read","clinical:workflow_rules"\]/g).length,2);
 assert.match(emergency,/"\/board",write:false,capability:"triage:read"\}/,"the board names patients");
 const {admission}=await import("../apps/web/lib/clinical-cell.mjs");
 // No clinical service is configured here: a person who passes the check of rights is told so (503), one who does not gets 404 before that.
 const id="10000000-0000-4000-8000-000000000001",ask=async(capabilities,capability)=>(await admission(new Request("https://medicuria.test/x"),{env:{},capability,
  sessionResolver:async()=>({actorId:id,tenantId:id,facilityId:id,sessionExpiresAt:Date.now()+60000,bearer:"x".repeat(32),capabilities})})).error.status;
 assert.equal(await ask([RULES],["medication:read",RULES]),503);
 assert.equal(await ask([RULES],"medication:read"),404,"the order lists stay closed");
 assert.equal(await ask(["facility:view"],["medication:read",RULES]),404);
});
