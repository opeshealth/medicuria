/**
 * Navigation status for the app shell. Convenience only: the BFFs and services keep enforcing every gate, grant and policy.
 * Each status comes from a real signal (gate state, deployment configuration, the session and the issuer's answer to the
 * service-token exchange). When no signal can decide, the status stays "check", never "available".
 */
import {moduleAuthorized} from "../issue71-module-gate.mjs";
import {SETTING_RIGHTS} from "../facility-configuration/setting-rights.mjs";
import {workStatuses} from "./work-rights.mjs";

export const STATUS=Object.freeze({AVAILABLE:"available",OFF:"off",SETUP:"setup",ROLE:"role",UNREACHABLE:"unreachable",CHECK:"check",SIGNIN:"signin"});

/**
 * @param module catalog module {id,gated,originEnv,service,permissionPrefixes}
 * @param env deployment environment
 * @param session {signedIn:boolean,identityReady:boolean}
 * @param exchange map of service -> {ok:boolean,status?:number,permissions?:string[]|null}
 * @param switchedOff ids of the modules the hospital switched off (lib/modules-off.mjs)
 */
export function moduleStatus(module,env,session,exchange,switchedOff=[]){
 // First: the rights of a switched-off module are missing from every token, which would read as "not part of your role".
 if(switchedOff.includes(module.id))return STATUS.OFF;
 if(module.gated&&!moduleAuthorized(module.id,env))return STATUS.OFF;
 const answer=session.signedIn&&module.service?exchange?.[module.service]:null;
 // A role without the permission is told apart first, so an unconfigured module is not offered (or opened) by someone who could never use it.
 if(answer&&(answer.ok?Array.isArray(answer.permissions)&&!holds(answer.permissions,module.permissionPrefixes):answer.status===403))return STATUS.ROLE;
 if(!session.identityReady||!env?.[module.originEnv])return STATUS.SETUP;
 if(!session.signedIn)return STATUS.SIGNIN;
 if(!module.service)return STATUS.CHECK;
 const result=exchange?.[module.service];
 if(!result)return STATUS.CHECK;
 if(!result.ok){
  if(result.status===403)return STATUS.ROLE;
  if(result.status===401)return STATUS.SIGNIN;
  return result.error==="service_token_not_configured"?STATUS.SETUP:STATUS.UNREACHABLE;
 }
 if(!Array.isArray(result.permissions))return STATUS.CHECK;
 return holds(result.permissions,module.permissionPrefixes)?STATUS.AVAILABLE:STATUS.ROLE;
}
// Every staff member may hold their own workday grants (m24:self_*, for example self_gate_scan and self_workday_read). Those
// open the personal workday screens only, so they never count as access to the HR module unless a prefix names them itself.
// The right to read the activity log (m34:activity_*) opens that one page, for heads of department and IT too: it is not access to the audit module.
// Counting staff for the hospital's statistics (m24:statistics_read) opens no page of Human Resources either.
const SELF_SERVICE=/^m24:self_|^m24:statistics_read$|^m34:activity_/;
const holds=(permissions,prefixes)=>permissions.some(p=>prefixes.some(prefix=>p.startsWith(prefix)&&(!SELF_SERVICE.test(p)||SELF_SERVICE.test(prefix))));

/**
 * Parts of a module that need more than the module itself (one list, one quick action). Same rule, finer grain:
 * [service, permission prefixes, any of which is enough].
 */
const FEATURES=Object.freeze({
 "M21.approve":["operations",["m21:approve"]],
 "M21.order":["operations",["m21:order"]],
 "M21.match":["operations",["m21:match"]],
 "M23.return":["operations",["m23:return"]],
 "M24.attendance":["hr",["m24:attendance_review"]],
 "M24.pay":["hr",["m24:comp_read"]],
 "M26.delivery":["nutrition",["m26:delivery_read"]],
 "M26.prescribe":["nutrition",["m26:order_prescribe"]],
 "M27.intake":["operations",["m27:intake"]],
 "M27.review":["operations",["m27:review","m27:authorize"]],
 "M34.activity":["audit",["m34:activity_"]],
 "M34.activityAll":["audit",["m34:activity_all"]],
 "M34.exports":["audit",["m34:export_request","m34:export_review"]],
 "M34.holds":["audit",["m34:hold_read"]],
 "M34.retention":["audit",["m34:retention_request","m34:retention_review"]],
 // Menu lines added for a step a job must do elsewhere: shown to the people who hold the right, in a menu that other jobs share.
 "M03.emergency":["clinical",["triage:read"]],
 // The nurse's menu lines to maternity: only for nurses who record maternity care.
 "M10.maternity":["clinical",["maternity:write"]],
 "M06.limits":["clinical",["observation:policy_review"]],
 "M18.read":["portal",["m18:read"]],
 "M25.request":["operations",["m25:request","m25:read"]],
 // Asking the stores for goods from the billing menu: the page refuses a job without the right, so its line is not offered either.
 "M22.request":["operations",["m22:request"]],
 "M23.report":["operations",["m23:create"]],
 // The deputy confirms or refuses what the director recorded in the account: the rights the service asks for.
 "gov.confirmEntry":["operations",["gov:budget_manage","gov:account_confirm"]],
 // Requests the pharmacy sends to the administrator; a pharmacy right that is not access to the pharmacy itself.
 "pharmacy.adminRequests":["pharmacy",["pharmacy.admin_request.handle"]],
 programmes:["programmes",["programmes:"]],
});
/**
 * Reads that several screens make for more than one job, with the permission the service asks for. A screen does not send a read its viewer is
 * known not to hold ("role"). Unlike the features above, an unknown answer stays "check": the screen then asks, and the service decides.
 */
const READS=Object.freeze({
 // The steps of a statistical report: the page of a report shows a person only the steps their job takes.
 "read.statPrepare":["analytics",["m28:stat_prepare"]],
 "read.statApprove":["analytics",["m28:stat_approve"]],
 "read.statSubmit":["analytics",["m28:stat_submit"]],
 "read.statReopen":["analytics",["m28:stat_reopen"]],
 "read.staffNames":["clinical",["authority:read"]],
 "read.patients":["clinical",["patient:read"]],
 // Counts of the hospital's work by period (the statistics of each service), without names: also shown to the head of a department who holds the right.
 "read.statistics":["clinical",["statistics:read"]],
 "read.opsStatistics":["operations",["ops:statistics_read"]],
 "read.pharmacyStatistics":["pharmacy",["pharmacy.statistics_read"]],
 // The medicines in stock: the printed lists were offered to jobs with another pharmacy right (records staff), and then refused.
 "read.pharmacyStock":["pharmacy",["pharmacy.read"]],
 // Who the patients of a list are: transport reads the name and the number only.
 "read.patientNames":["clinical",["patient:read","patient:names"]],
 "read.patientSearch":["clinical",["patient:search"]],
 "read.duplicates":["clinical",["patient:identity-review"]],
 // The hospital's incident reports; without it a person reads their own only.
 "read.hospitalIncidents":["clinical",["incident:read_unit"]],
 "read.allergies":["clinical",["allergy:read"]],
 // The emergency page: today's arrivals at the desk, registering a new arrival, and doing the triage. The ward manager sees the patients without these steps.
 "read.arrivals":["clinical",["triage:intake","triage:queue","consultation:arrival","consultation:manage"]],
 "read.emergencyIntake":["clinical",["triage:emergency-intake"]],
 "read.triageEntry":["clinical",["triage:assess"]],
 "read.bedOutcomes":["clinical",["adt:outcome:propose","adt:outcome:confirm"]],
 "read.maternity":["clinical",["maternity:read","maternity:write"]],
 // Who may add to a maternity or child record; the ward manager and the director only read it.
 "read.maternityForms":["clinical",["maternity:write"]],
 // Right to record on a stay: asking for an admission or a transfer and planning a discharge (nurse or prescriber). The ward manager moves patients on the bed board.
 "read.stayWrite":["clinical",["nursing_task:perform","medication:prescribe"]],
 // Care plans and ward checks of the patients in a ward (nursing service).
 "read.nursingRecord":["clinical",["nursing_plan:read"]],
 // Who may order laboratory tests: the ward's order page offers "New order" to these jobs only.
 "read.labOrder":["clinical",["lab:order"]],
 "read.imagingAudit":["clinical",["imaging:audit"]],
 // Rights to record: adding a machine or a stock item, and changing a machine's state or entering a badge. Others see the lists without these forms.
 "read.imagingDraft":["clinical",["imaging:config-draft"]],
 "read.imagingApprove":["clinical",["imaging:config-approve"]],
 // Verifying a report: the radiologist. Where the hospital keeps ultrasound reports to them, nobody else is offered a new one.
 "read.imagingVerify":["clinical",["imaging:verify"]],
 // The steps on one examination: each button is offered only to a job that holds its right.
 "read.imagingAcquire":["clinical",["imaging:acquire"]],
 "read.imagingSchedule":["clinical",["imaging:schedule"]],
 "read.imagingReport":["clinical",["imaging:report"]],
 "read.imagingViewer":["clinical",["imaging:pacs-launch"]],
 "read.imagingRequest":["clinical",["imaging:request"]],
 "read.imagingCancel":["clinical",["imaging:cancel"]],
 // Booking a room time from the imaging schedule: without it the form links an appointment made at the reception.
 "read.imagingBook":["scheduling",["m02:book"]],
 "read.specialty":["specialty",["m17:read"]],
 "read.theatre":["operations",["m14:read"]],
 "read.theatreIncoming":["operations",["m14:receive"]],
 "read.theatreReceivers":["operations",["m14:handover"]],
 // The four below are rights to record, not to read: a job without them has the same page to look at, and its forms are not offered.
 "read.theatreAnaesthesiaEntry":["operations",["m14:anaesthesia"]],
 "read.theatreMedicineEntry":["operations",["m14:anaesthesia","m14:recovery"]],
 "read.theatreSettingsPropose":["operations",["m14:configure","m14:settings_manage"]],
 "read.theatreSettingsApprove":["operations",["m14:configure_approve"]],
 // Booking an operation and reading who was sent to theatre (M14Service.book, M14WardLinkService.waiting): the surgeon and the ward manager.
 "read.theatreBook":["operations",["m14:book"]],
 // The history of a bag names patients (BloodStore.trace).
 "read.bloodTrace":["operations",["m15:audit"]],
 "read.bloodRequests":["operations",["m15:read","m15:request"]],
 // Signing that blood is given before the group is known: a doctor. The theatre nurse asks for blood without this right (BloodRequestStore.emergencyReason).
 "read.bloodEmergencySign":["operations",["m15:reaction_review"]],
 "read.billing":["operations",["m19:read"]],
 // The insurer shares to check: the cashier's own reports asked for them and were refused.
 "read.insurerShares":["operations",["m19:coverage_approve"]],
 // The insurer's answer to a request for agreement, and to a claim: rights to record, held by the finance manager. Other jobs read who is waited for.
 "read.insurerAnswer":["insurance",["m20:auth_record"]],
 "read.claimAnswer":["insurance",["m20:adjudicate"]],
 // Writing, checking and sending a claim or an appeal: the insurance officer's work. The finance manager reads whose turn it is.
 "read.claimSend":["insurance",["m20:claim_submit"]],
 // Checking a cover and asking the insurer: other jobs that read these lists are offered no button.
 // The other steps of a cover, a request and a claim, each with the right the insurance service asks: a job without it sees who does the step, not a refusal.
 "read.coverAdd":["insurance",["m20:coverage"]],
 "read.insuranceCancel":["insurance",["m20:cancel"]],
 "read.claimPrepare":["insurance",["m20:claim_prepare"]],
 "read.claimCheck":["insurance",["m20:claim_validate"]],
 "read.claimConfirm":["insurance",["m20:adjudicate_confirm"]],
 "read.claimMoney":["insurance",["m20:settle"]],
 "read.claimAppeal":["insurance",["m20:appeal"]],
 "read.appealAnswer":["insurance",["m20:appeal_record"]],
 "read.coverCheck":["insurance",["m20:eligibility"]],
 "read.insurerRequest":["insurance",["m20:auth_request"]],
 "read.medicinePrices":["operations",["m19:medicine_price_read","m19:read"]],
 "read.stockItems":["operations",["m22:read"]],
 // The rights that make a caller the stock office (StockRequestService.requireOffice): it sees the requests of every department.
 "read.stockOffice":["operations",["m22:read","m22:approve","m22:reserve","m22:issue","m22:configure"]],
 // Rights to record: counting stock and recording a delivered batch. The laboratory's Reagents page offers these steps only to who holds them.
 "read.stockCount":["operations",["m22:count"]],
 "read.stockReceive":["operations",["m22:receive"]],
 "read.stockRequests":["operations",["m22:request"]],
 "read.adminSteps":["operations",["m31:read"]],
 // Rights to write and to sign a document: the archive offers these steps only to the jobs that hold them.
 "read.documentCreate":["operations",["m31:create"]],
 "read.documentSign":["operations",["m31:sign"]],
 // Adding a correction, a file or a drawn step to a record of the administration pages.
 "read.recordTrail":["operations",["m31:amend"]],
 // The access review is read with the right that shows who has access (AdminStepStore.steps).
 "read.accessReviewSteps":["operations",["m31:read","m33:read"]],
 "read.accessRequests":["operations",["m33:grant_request","m33:grant_approve"]],
 "read.inbox":["operations",["m37:inbox"]],
 // The backup and offline rows of the administrator's settings page live in these two services.
 "read.backupSettings":["reliability",["m40:health_read"]],
 "read.offlineSettings":["offline",["m38:sync_read"]],
 "read.hospitalSettings":["operations",["m29:settings_manage"]],
 "read.restrictedSpecialty":["specialty",["m17:restricted_specialty"]],
 // The Health ID links (OHN) of a patient: the reception lists ask only when the job holds one of these rights. The desk's own narrow right
 // (programmes:healthid:read) reads only while the hospital's setting programmes.reception_reads_health_id is on; the service then answers
 // "shown":false instead of refusing, so the page shows a dash.
 "read.healthIds":["programmes",["programmes:identity:read","programmes:healthid:read"]],
 // How many records are linked to a Health ID (the chart of the reception reports): the full right only. The desk's narrow right does not count records.
 "read.healthIdCounts":["programmes",["programmes:identity:read"]],
 // The insurance cover of the patient in front of the person (card facts), and the hospital's list of insurers.
 "read.patientCover":["insurance",["m20:read","m20:cover_read"]],
 "read.insurers":["insurance",["m20:read"]],
 // The registration desk records a cover itself while the hospital's setting reception_records_cover is on (the service answers whether it is).
 "read.coverDesk":["insurance",["m20:cover_record_desk"]],
 // Adding an insurer and changing its rules. The finance manager puts an insurer in use and does not add one.
 "read.insurerAdd":["insurance",["m20:configure"]],
 // Approving a rule somebody else added: the second person, the finance manager in the standard set-up.
 "read.insurerActivate":["insurance",["m20:payer_activate"]],
 "read.programmeFollowUp":["programmes",["programmes:followup:read"]],
 "read.programmeCoverage":["programmes",["programmes:coverage:read"]],
 "read.programmeFinance":["programmes",["programmes:finance:read"]],
 "read.hrStaff":["hr",["m24:staff_read"]],
 "read.hrRosters":["hr",["m24:roster_read"]],
 "read.hrLeave":["hr",["m24:leave_read"]],
 "read.hrAttendance":["hr",["m24:attendance_review","m24:attendance_read"]],
 "read.hrAttendanceImports":["hr",["m24:attendance_review","m24:attendance_capture","m24:attendance_read"]],
 "read.hrProfileReviews":["hr",["m24:staff_approve","m24:staff_private_read"]],
 "read.hrVisitors":["hr",["m24:gate_record","m24:visitor_read"]],
 "read.referrals":["referrals",["m16:read"]],
 // The steps on a referral: each button is offered only to a job that holds its right. Whoever writes and sends a form may also sign it.
 "read.referralCreate":["referrals",["m16:create"]],
 "read.referralSign":["referrals",["m16:authorize","m16:send"]],
 "read.referralSend":["referrals",["m16:send"]],
 "read.referralCancel":["referrals",["m16:cancel"]],
 "read.referralReview":["referrals",["m16:receiving_review"]],
 "read.referralTransfer":["referrals",["m16:transfer"]],
 "read.referralAttend":["referrals",["m16:attend"]],
 "read.referralEscalate":["referrals",["m16:escalate"]],
 "read.referralAnswer":["referrals",["m16:escalation_ack"]],
 "read.referralClose":["referrals",["m16:close"]],
 "read.transport":["operations",["m25:read"]],
 // A ward asks for an ambulance and follows its own requests; the dispatch board stays with the transport desk.
 "read.transportRequests":["operations",["m25:read","m25:request"]],
 // Module competency is a list of the clinical content service: its reader is the clinical reviewer.
 // The privacy office's own lists (privacy-core Rules.OFFICE), and writing down a consent.
 "read.privacyOffice":["privacy",["m32:case_","m32:disclosure_","m32:retention_","m32:hold_manage","m32:erasure_","m32:evidence_request","m32:evidence_issue"]],
 "read.consentCreate":["privacy",["m32:directive_create"]],
 // The consents of the whole hospital: the office, and who checks, activates or withdraws a consent (privacy-core Rules.requireConsentList).
 "read.consentList":["privacy",["m32:case_","m32:disclosure_","m32:retention_","m32:hold_manage","m32:erasure_","m32:evidence_request","m32:evidence_issue","m32:directive_verify","m32:directive_activate","m32:directive_revoke"]],
 "read.competencies":["content",["m30:governance_read"]],
 // Puts the prescribing rules in force (medical director), also as a second job: the doctor's home then shows the way to the set-up page.
 "read.rulesInForce":["content",["m30:activation_manage"]],
 "read.operationsList":["content",["m30:catalogue_read","m30:stocklist_manage"]],
});
/**
 * Rights another job holds for one task of its own (the desk's notes and tasks, a consent follow-up, a request for help). They open that task, not
 * the "My work" of the area: a person with nothing more there is told the page is not part of the role. [service, prefix, these rights, the one that marks the other job].
 */
const SIDE_TASKS=Object.freeze({
 "home.M10":["clinical","nursing_",["nursing_task:desk_perform","nursing_handover_note:reception:read","nursing_handover_note:write"],"nursing_task:desk_perform"],
 "home.M22":["operations","m22:",["m22:request"],"m22:request"],
 "home.M25":["operations","m25:",["m25:request"],"m25:request"],
 "home.M32":["privacy","m32:",["m32:directive_create","m32:read","m32:care_consent_record"],"m32:directive_create"],
 "home.M40":["reliability","m40:",["m40:support_request"],"m40:support_request"],
});
/** "role" when the service listed the rights and only side tasks are among them; otherwise "check": the area's own status decides. */
function homeStatuses(exchange){
 return Object.fromEntries(Object.entries(SIDE_TASKS).map(([id,[service,prefix,side,mark]])=>{
  const held=exchange?.[service]?.ok&&Array.isArray(exchange[service].permissions)?exchange[service].permissions.filter(p=>p.startsWith(prefix)):[];
  return [id,held.includes(mark)&&held.every(p=>side.includes(p))?STATUS.ROLE:STATUS.CHECK];
 }));
}
/** "set.<right>": may this person change the settings behind that right? The exact right, since m19:config is not m19:config_read. A setting with an approver names both rights, and either one will do. Unknown stays "check". */
function settingStatuses(exchange){
 return Object.fromEntries(Object.entries(SETTING_RIGHTS).map(([right,[service,,,anyOf=[right]]])=>{
  const result=exchange?.[service];
  if(result?.ok&&Array.isArray(result.permissions))return ["set."+right,anyOf.some(r=>result.permissions.includes(r))?STATUS.AVAILABLE:STATUS.ROLE];
  return ["set."+right,result?.status===403?STATUS.ROLE:STATUS.CHECK];
 }));
}
/**
 * "acts.<name>": "role" when the service listed the person's rights in that part and every one of them only reads. The registers then show their lists
 * without the steps, which the service would refuse. No right at all is the area's own refusal, and an unknown answer leaves the steps to the service.
 * Worked out for the hospital director and the acting director only, who look into every department; the pages of the other jobs stay as they are.
 */
const ACTS=Object.freeze({
 M15:["operations",["m15:"]],M16:["referrals",["m16:"]],M17:["specialty",["m17:"]],M18:["portal",["m18:"]],M20:["insurance",["m20:"]],M23:["operations",["m23:"]],
 M25:["operations",["m25:"]],M26:["nutrition",["m26:"]],M27:["operations",["m27:"]],M36:["operations",["m36:"]],M38:["offline",["m38:"]],
 terminology:["content",["m30:terminology","m30:mapping"]],formulary:["content",["m30:formulary","m30:stocklist","m30:catalogue"]],
 "programmes.surveillance":["programmes",["programmes:surveillance:"]],"programmes.coverage":["programmes",["programmes:coverage:"]],"programmes.finance":["programmes",["programmes:finance:"]],
 "programmes.exchange":["programmes",["programmes:connection:","programmes:policy:","programmes:mapping:","programmes:outbox:","programmes:exceptions:","programmes:reconciliation:","programmes:identity:"]],
 // The answers of the national platform are decided with rights of their own, which a director's job may hold.
 "programmes.feedback":["programmes",["programmes:inbox:","programmes:exceptions:"]],
});
const READS_ONLY=/[:_](?:read|audit|read_patient)$|:(?:configure|configure_approve|config_manage|settings_manage|settings_approve|settings_decide|settings:manage|portal_settings|portal_settings_approve|policy_propose|policy_approve|policy_decide|pm_propose|pm_approve|payer_activate|approve_config|evidence_configure|contract_manage|contract_approve)$/;
const DIRECTORS=["gov:director","gov:acting"];
function actStatuses(exchange){
 const governs=exchange?.operations?.ok&&Array.isArray(exchange.operations.permissions)&&DIRECTORS.some(p=>exchange.operations.permissions.includes(p));
 return Object.fromEntries(Object.entries(ACTS).map(([id,[service,prefixes]])=>{
  const answer=exchange?.[service],held=governs&&answer?.ok&&Array.isArray(answer.permissions)?answer.permissions.filter(p=>prefixes.some(x=>p.startsWith(x))):[];
  return ["acts."+id,held.length&&held.every(p=>READS_ONLY.test(p))?STATUS.ROLE:STATUS.CHECK];
 }));
}
/** "available" only when the service's token carries the permission; anything else is "role" (not offered). The reads above may also be "check". */
export function featureStatuses(exchange,switchedOff=[]){
 const answer=([service,prefixes],unknown)=>{
  const result=exchange?.[service];
  if(result?.ok&&Array.isArray(result.permissions))return holds(result.permissions,prefixes)?STATUS.AVAILABLE:STATUS.ROLE;
  return result?.status===403?STATUS.ROLE:unknown;
 };
 return Object.fromEntries([...Object.entries(homeStatuses(exchange)),...Object.entries(actStatuses(exchange)),...Object.entries(settingStatuses(exchange)),...Object.entries(workStatuses(exchange)),...Object.entries(FEATURES).map(([id,rule])=>[id,answer(rule,STATUS.ROLE)]),...Object.entries(READS).map(([id,rule])=>[id,answer(rule,STATUS.CHECK)]),
  // The health programmes are switched like a module but have no entry in the catalogue.
  ...(switchedOff.includes("PROGRAMMES")?[["programmes",STATUS.OFF]]:[])]);
}

/**
 * Pages whose list needs more than the right to read their area, with the reads of which any one is enough. The IT administrator, for example, may read
 * the settings of the privacy service (m32:read), but its pages would only answer "not allowed".
 */
const SCREEN_NEEDS=Object.freeze({
 "M32-S01":["read.consentList"],"M32-S02":["read.consentCreate","read.consentList"],"M32-S03":["read.consentList"],
 "M32-S04":["read.privacyOffice"],"M32-S05":["read.privacyOffice"],
});
/** May the menu, the list of all pages and the search offer this page? No only when the service said that every one of its rights is missing. */
export const screenOffered=(statuses,id)=>!Object.hasOwn(SCREEN_NEEDS,id)||SCREEN_NEEDS[id].some(need=>statuses?.[need]!==STATUS.ROLE);

/** True when a code means the screen cannot serve anyone in this state, as opposed to a business rule on one action. */
export function isRefusalCode(code){
 return typeof code==="string"&&/^(module_not_authorized|identity_denied|service_access_denied|forbidden|permission_denied|workforce_shift_inactive)$|not_configured|not_integrated|not_deployed|_unavailable$/.test(code);
}
/** Plain reason for a BFF refusal so one component can explain it the same way everywhere. */
export function refusalKind(status,code){
 const c=typeof code==="string"?code:"";
 if(c==="module_not_authorized")return "off";
 if(status===401||c==="identity_denied")return "signin";
 if(c==="workforce_shift_inactive")return "shift";
 if(status===403||/service_access_denied|forbidden|permission_denied/.test(c))return "role";
 if(/not_configured|not_integrated|not_deployed/.test(c))return "setup";
 return "unreachable";
}
