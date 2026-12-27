/**
 * What the signed-in person may do, for hiding menu items and buttons. The services still check every call; this only avoids offering
 * actions that would be refused.
 *
 * Claim: Medicuria tokens carry grants in `medicuria_permissions` (deploy/synthetic/oidc-issuer/Issuer.java; read by every service, e.g.
 * services/audit-core/.../AuditPlatform.java). The app keeps only the gateway token (audience medicuria-synthetic-mobile-gateway), and
 * deploy/synthetic/init/mobile-gateway.sh gives that audience just `mobile:gateway`: the person's real service grants are only put into the
 * service token the gateway exchanges for, which the phone never sees. The sign-in does name the person's job, and jobs.ts holds the rights the
 * hospital gives that job; the defaults below serve only a job that list does not know.
 */
import { useEffect, useMemo, useState } from 'react';
import { hospitalClaims } from './claims';
import { getToken } from '../api/client';
import { MEDICURIA } from './config';
import { jobOf } from './jobs';
import { useModulesOff, withoutOff } from './modulesOff';
import { useSession, type StaffRole } from '../shell/session';

/** Permission strings as the services check them (see report / per-line comments). */
export const P = {
  bedRead: 'bed:read', // clinical-core facility/BedOccupancyJdbc, WardBoardJdbc
  triageQueue: 'triage:queue', // clinical-core triage worklist
  triageRead: 'triage:read',
  triageIntake: 'triage:intake', // ConsultationArrivalHttpHandler register/identify
  triageAssess: 'triage:assess', // TriageAuthenticatedCommandGateway FIRST_LOOK, ASSESSMENT_BEGIN, OBSERVATION_RECORD
  triageSign: 'triage:sign', // ASSESSMENT_ATTEST
  triageHandover: 'triage:handover', // HANDOVER_REQUEST
  emergencyIntake: 'triage:emergency-intake', // EmergencyIntakeHttpHandler
  patientSearch: 'patient:search', // PatientAttributeService.SEARCH (POST /clinical/patients/search)
  labRead: 'lab:read', // clinical-core laboratory/LabOrderService
  labSpecimen: 'lab:specimen',
  labResultEnter: 'lab:result_enter',
  labResultSubmit: 'lab:result_submit',
  labVerify: 'lab:verify', // laboratory result verification
  labRelease: 'lab:release', // laboratory/LabReportService
  labCriticalAck: 'lab:critical_ack', // laboratory/LabCriticalService.acknowledge: the clinician who has read the value
  labCriticalCall: 'lab:critical_call', // LabCriticalService.attempt / phone acknowledgement: the laboratory's own calls
  labOrder: 'lab:order', // LabOrderService.create, LabExpectedResultService (my expected results), LabReportService.acknowledge
  imagingRead: 'imaging:read', // clinical-core imaging
  imagingSchedule: 'imaging:schedule', // imaging/ImagingJdbc.book
  imagingAcquire: 'imaging:acquire', // ImagingJdbc.acquire
  imagingReport: 'imaging:report', // ImagingJdbc.draftReport / editDraft / submitReport
  imagingVerify: 'imaging:verify', // ImagingJdbc.verifyReport / returnReport (never the author)
  imagingPacsLaunch: 'imaging:pacs-launch', // ImagingJdbc.launchViewer
  imagingScreeningReview: 'imaging:screening-review', // ImagingJdbc.reviewScreening (never the requester)
  pharmacyRead: 'pharmacy.read', // pharmacy service
  pharmacyDispense: 'pharmacy.dispense',
  pharmacyReserve: 'pharmacy.reserve', // pharmacy-core DispenseService.reserve / releaseReservation
  releaseRequest: 'medication:release:request', // DispenseService.requestRelease
  releaseConsume: 'medication:release:consume', // DispenseService.consume
  releaseRead: 'medication:release:read', // DispenseService.statusLookup
  releaseConfirm: 'medication:release:confirm', // DispenseService.retryConfirmation
  pharmacyStockPropose: 'pharmacy.stock.propose', // StockService.quarantine / recall
  pharmacyStockApprove: 'pharmacy.stock.approve', // StockService.releaseQuarantine (independent of the quarantiner)
  storesRead: 'm22:read', // operations-core StockControlService.reorderReport
  billingRead: 'm19:read', // billing (M19)
  billingCashier: 'm19:cashier',
  billingCapture: 'm19:capture', // charges/{id}/discount request (BillingService.requestDiscount)
  billingPrint: 'm19:print', // print/daily-reports (BillingPrintService.printDailyReport)
  claimsRead: 'm20:read', // insurance claims (M20)
  gateRecord: 'm24:gate_record', // hr-core M24 gate
  visitorRead: 'm24:visitor_read', // hr-core M24 visitors
  visitorIssue: 'm24:visitor_issue', // hr-payroll-core VisitorService.issuePass / revokePass
  visitorBlock: 'm24:visitor_block', // hr-payroll-core VisitorService.block / unblock
  medicationRead: 'medication:read', // clinical-core doseadministration (M09): MAR, worklist, pick lists
  medicationCheck: 'medication:check', // M09 bedside dose check
  medicationAdminister: 'medication:administer', // M09 record given
  medicationOutcome: 'medication:dose:outcome', // M09 held / refused / omitted
  medicationWitness: 'medication:witness', // M09 independent double-check (witness inbox)
  allergyRead: 'allergy:read', // clinical-core allergy (M07)
  nursingTaskRead: 'nursing_task:read', // clinical-core nursing (M10)
  nursingTaskPerform: 'nursing_task:perform',
  nursingPlanRead: 'nursing_plan:read',
  handoverRead: 'nursing_handover:read',
  handoverSubmit: 'nursing_handover:submit',
  handoverAcknowledge: 'nursing_handover:acknowledge',
  // IT administrator (job "IT administrator"; deploy/synthetic/init/pilot-roles.catalog orgeditor/itadmin/fleetoperator, secrets.sh itadmin).
  staffRead: 'm24:staff_read', // hr-payroll-core StaffService.list/get, ProfileService.directory
  staffManage: 'm24:staff_manage', // StaffService.issueBadge/revokeBadge (server also returns canManageBadge)
  reportRead: 'm28:report_read', // analytics-core ReportService.listReports/listRuns/getRun
  statRead: 'm28:stat_read',
  auditRead: 'm34:read', // audit-core AuditStore.detail
  auditSearch: 'm34:search', // AuditStore.list evidence_events
  auditTimeline: 'm34:timeline', // AuditStore.timeline/verify
  healthRead: 'm40:health_read', // reliability-core IncidentService.list/get
  incidentManage: 'm40:incident_manage', // IncidentService.declare/acknowledge/note/escalate/status
  backupRead: 'm40:backup_read', // BackupService.list, LogicalBackupService.schedule
  backupCreate: 'm40:backup_create', // LogicalBackupService.create
  accessRead: 'm33:read',
  accessOnboard: 'm33:account_onboard',
  integrationRead: 'm35:read',
  deviceRead: 'm36:read',
  offlineRead: 'm38:sync_read',
  fleetRead: 'm39:fleet_read',
  emergencyDeclare: 'm29:emergency_declare', // operations-core EmergencyStatus
  casualtyRead: 'm29:casualty_read', // operations-core CasualtyBoard
  casualtyRecord: 'm29:casualty_record',
  payerConfigure: 'm20:configure', // insurance-core createPayer (admin setup, insurers tab)
  payerActivate: 'm20:payer_activate', // insurance-core setPayerStatus (second person)
  referralRead: 'm16:read', // referrals-core ReferralStore list/page/detail/history
  referralCreate: 'm16:create', // create, reopen
  referralAuthorize: 'm16:authorize',
  referralSend: 'm16:send',
  referralReview: 'm16:receiving_review', // accept / reject
  referralAttend: 'm16:attend',
  referralClose: 'm16:close',
  referralCancel: 'm16:cancel',
  referralWithdraw: 'm16:withdraw',
  apptRead: 'm02:read', // scheduling-core SchedulingStore.day
  apptReadPatient: 'm02:read_patient', // day list includes patientRef only with this grant
  apptArrive: 'm02:arrive',
  apptFulfil: 'm02:fulfil',
  apptNoShow: 'm02:no_show',
  bedManage: 'bed:manage', // clinical-core BedOccupancyJdbc createWard/addBed/setBedService
  patientMergeRequest: 'patient:merge-request', // clinical-core PatientIdentityJdbc.requestMerge (a second person decides)
  bloodRead: 'm15:read', // operations-core blood/BloodStore list/one/transfusion/open-reactions
  bloodBedsideVerify: 'm15:bedside_verify', // BloodWorkflow BEDSIDE_CHECK (two different people)
  bloodAdminister: 'm15:administer', // ADMINISTER (start transfusion)
  bloodMonitor: 'm15:monitor', // RECORD_OBSERVATION, REPORT_REACTION, COMPLETE_TRANSFUSION
  bloodReactionReview: 'm15:reaction_review', // REVIEW_REACTION (never the reporter)
  allergyRecord: 'allergy:record', // clinical-core allergy/AllergyJdbc.record (M07)
  allergyCorrect: 'allergy:correct', // AllergyJdbc.correct (If-Match version, reason required)
  allergyAssess: 'allergy:assess', // AllergyJdbc.assess (no known allergies / unknown)
  allergyReconcile: 'allergy:reconcile', // AllergyJdbc.prepareReconciliation and maker CANCEL
  allergyReconcileCheck: 'allergy:reconcile:check', // decideReconciliation CONFIRM/REJECT (never the maker)
  medicationLifecycle: 'medication:lifecycle', // clinical-core medication/MedicationJdbc.transition (M08 hold/stop/cancel)
  bedAssign: 'bed:assign', // clinical-core facility/BedOccupancyJdbc.transfer (M04 move a patient)
  consultManage: 'consultation:manage', // clinical-core ConsultationHttpHandler create/update consultation points
  billingConfigApprove: 'm19:config_approve', // operations-core BillingConfigService approve/retire (second person)
  labConfigReview: 'lab:config_review', // clinical-core LabConfigService review/retire
  outboxRead: 'programmes:outbox:read', // programmes-core Exchange.outbox
  emergencyPatientAccess: 'clinical:emergency-patient-access', // identity break_glass_care_scope_v1 eligible permission (G-S09); the request itself is on the web
  billingRefundRequest: 'm19:refund_request', // operations-core CashierService.requestRefund (payments/{id}/refunds)
  billingRefundApprove: 'm19:refund_approve', // CashierService.decideRefund (a different person from the requester)
  billingShiftApprove: 'm19:shift_approve', // CashierService.closeShift: counts the drawer and closes it (never the drawer's own cashier)
  theatreRead: 'm14:read', // operations-core M14Service.listCases/details/listConfig, M14OperativeSummaryService.read
  theatreReadiness: 'm14:readiness', // M14Service.confirmReadiness
  theatreChecklist: 'm14:checklist', // M14Service.recordChecklist (sign in / time out / sign out)
  theatreSign: 'm14:sign', // M14OperativeSummaryService.sign (responsible surgeon, signing-key attestation)
  theatreEmergencyRecord: 'm14:emergency_record', // M14Service.recordException
  theatreEmergencyApprove: 'm14:emergency_approve', // M14Service.approveException (never the recorder)
  theatreAnaesthesia: 'm14:anaesthesia', // M14Service.recordAnaesthesia (anaesthetic record entries)
  theatreIntraop: 'm14:intraop', // M14Service.recordIntraop (swab / needle / instrument counts, team, specimens, events)
  apptReschedule: 'm02:book', // scheduling-core SchedulingStore.reschedule (move to another free slot of the same resource)
  offlineConflictResolve: 'm38:conflict_resolve', // offline-sync-core SyncService.resolve (never the change's author)
  noteRead: 'note.read', // clinical-core LongitudinalHttpHandler note-index / notes/{id}
  noteWrite: 'note.write', // NoteActions draft, review, amendment
  noteSign: 'note.sign', // NoteActions note.sign / note.sign_amendment
  noteErrorFlag: 'note.error.flag', // NoteActions note.entered_in_error
  observationRead: 'observation.read', // LongitudinalHttpHandler observations?code=
  observationWrite: 'observation.write', // ObservationActions capture_correction, add_metadata, request_verification
  observationVerify: 'observation.verify', // ObservationActions verify_correction (never the author)
  observationInvalidate: 'observation.invalidate', // ObservationActions invalidate (entered in error)
  labAmend: 'lab:amend', // clinical-core LabResultService.amend + LabReportService.amend (verified by a second person)
  leaveRead: 'm24:leave_read', // hr-payroll-core TimeService.listLeave
  leaveDecide: 'm24:leave_decide', // TimeService.decideLeave (never the requester)
  rosterRead: 'm24:roster_read', // TimeService.listRosters / getRoster / check
  rosterReview: 'm24:roster_review', // TimeService.review (never the roster's creator)
  apptBook: 'm02:book', // scheduling-core SchedulingStore.book and redeem(BOOK)
  identityProofIssue: 'patient:identity-proof', // clinical-core PatientIdentityProofService.issue
  nutritionWorklistRead: 'm26:worklist_read', // nutrition-core WorklistService.list/detail
  nutritionOrderRead: 'm26:order_read', // OrderService.get/list/history
  nutritionOrderAmend: 'm26:order_amend', // OrderService.amend (clinical only; approval by an independent person)
  nutritionDeliveryRead: 'm26:delivery_read', // DeliveryService.listTrays/get
  nutritionDeliveryRecord: 'm26:delivery_record', // DeliveryService.deliver (scanned patient identity checked server-side)
  selfProfile: 'staff:self_profile', // hr-payroll-core TimeService.myLeave/requestMyLeave, ProfileService.directory (every staff member)
  bloodIntake: 'm15:intake', // BloodStore.recordLab (grouping / crossmatch maker), RECEIVE, RECORD_SCREENING
  bloodScreenReview: 'm15:screen_review', // BloodStore.decideLab VERIFY/REJECT/REVOKE (never the recorder), SCREEN_REVIEW
  bloodReserve: 'm15:reserve', // RESERVE / RELEASE_RESERVATION (verified grouping, compatibility rule, crossmatch checked by the server)
  bloodIssue: 'm15:issue', // ISSUE + custody-receivers (receiver on shift, never the issuer)
  bloodReturn: 'm15:return', // RETURN
  bloodReturnReview: 'm15:return_review', // RETURN_REVIEW (never the returner)
  encounterWorklist: 'encounter.worklist', // clinical-core EncounterWorklistHttpHandler (assigned=me: my patients / ward round)
  clinicalStatRead: 'statistics:read', // clinical-core StatisticsHttpHandler.READ (facility aggregates, director dashboard)
  opsStatRead: 'ops:statistics_read', // operations-core StatisticsAdmission.PERMISSION (surgery / blood / finance aggregates)
  // Support services (operations-core). Item steps: domain/ModuleCatalog.java; the server re-checks grant, two-person rule and evidence.
  procRead: 'm21:read', // ProcurementService.read, M21 items list
  procReceive: 'm21:receive', // ProcurementService.recordReceipt (goods received note), REQUISITION RECEIVE
  procApprove: 'm21:approve', // REQUISITION APPROVE / REJECT (maker-checker: never the requester)
  storesCreate: 'm22:create', // M22 STOCK_REQUEST create (ward request)
  storesApprove: 'm22:approve', // STOCK_REQUEST APPROVE_REQUEST (maker-checker)
  storesIssue: 'm22:issue', // STOCK_REQUEST FULFIL_REQUEST (issue to ward)
  storesReserve: 'm22:reserve', // STOCK_REQUEST CANCEL_REQUEST
  storesCount: 'm22:count', // OperationsIntegrationService.captureCount
  storesAdjust: 'm22:adjust', // OperationsIntegrationService.reviewCount (never the counter)
  maintRead: 'm23:read', // M23 items list
  maintCreate: 'm23:create', // M23 FACILITY_REQUEST / WORK_ORDER create (fault report)
  maintWork: 'm23:maintenance', // WORK_ORDER OPEN/ASSIGN/COMPLETE, FACILITY_REQUEST TRIAGE/ASSIGN/RESOLVE/CLOSE/REOPEN/CANCEL
  maintVerify: 'm23:return', // WORK_ORDER VERIFY_WORK (maker-checker, calibration evidence)
  transportRead: 'm25:read', // M25 items list, integrations/M25/available-vehicles
  transportCreate: 'm25:create', // M25 TRIP create (trip request)
  transportAssign: 'm25:assign', // TRIP ASSIGN (qualified vehicle and driver evidence)
  transportDispatch: 'm25:dispatch', // TRIP DISPATCH
  transportArrive: 'm25:arrive', // TRIP ARRIVE
  transportHandover: 'm25:handover', // TRIP HANDOVER (handover evidence)
  transportComplete: 'm25:complete', // TRIP COMPLETE
  transportCancel: 'm25:cancel', // TRIP CANCEL
  transportRespond: 'm25:respond', // TransportService dispatch-response (assigned driver accepts or declines)
  mortuaryRead: 'm27:read', // mortuary/MortuaryStore list/one/custody
  mortuaryIntake: 'm27:intake', // POST M27/cases (body intake)
  mortuaryIdentify: 'm27:identify', // IDENTIFY
  mortuaryStore: 'm27:store', // STORE
  mortuaryTransfer: 'm27:transfer', // TRANSFER (location move)
  mortuaryReview: 'm27:review', // REVIEW_RELEASE
  mortuaryAuthorize: 'm27:authorize', // AUTHORIZE_RELEASE (independent of the reviewer)
  mortuaryHandover: 'm27:handover', // HANDOVER (release, independent witness)
} as const;

const DOCTOR = [P.triageRead, P.bedRead, P.labRead, P.imagingRead, P.casualtyRecord, P.referralRead, P.referralCreate, P.referralAuthorize, P.referralSend, P.referralReview, P.apptRead, P.apptReadPatient, P.apptFulfil, P.apptNoShow, P.bloodRead, P.bloodReactionReview, P.allergyRead, P.allergyRecord, P.allergyCorrect, P.allergyAssess, P.allergyReconcile, P.allergyReconcileCheck, P.medicationRead, P.medicationLifecycle, P.emergencyPatientAccess, P.theatreRead, P.theatreReadiness, P.theatreChecklist, P.theatreSign, P.theatreEmergencyRecord, P.theatreEmergencyApprove, P.noteRead, P.noteWrite, P.noteSign, P.noteErrorFlag, P.observationRead, P.encounterWorklist,
  P.labOrder, P.labCriticalAck, P.referralAttend, P.referralClose, P.referralCancel, P.referralWithdraw, P.bloodBedsideVerify, P.bedAssign, P.observationWrite, P.observationVerify, P.observationInvalidate];
const IMAGING = [P.imagingRead, P.imagingSchedule, P.imagingAcquire, P.imagingReport, P.imagingVerify, P.imagingPacsLaunch, P.imagingScreeningReview];
const LAB = [P.labRead, P.labSpecimen, P.labResultEnter, P.labResultSubmit, P.labVerify, P.labRelease, P.labCriticalCall, P.labAmend];

/**
 * Fallback grants per app role, used only when the token does not list the person's own grants. They follow the rights of the hospital's jobs
 * (deploy/synthetic/init/job-accounts.catalog with pilot-roles.catalog): a nurse does not sign notes or verify corrections, a doctor does.
 */
export const ROLE_DEFAULTS: Record<StaffRole, readonly string[]> = {
  doctor: DOCTOR,
  pediatrician: DOCTOR,
  obstetrician: DOCTOR,
  nurse: [P.triageQueue, P.triageRead, P.triageIntake, P.triageAssess, P.triageSign, P.triageHandover, P.emergencyIntake, P.patientSearch, P.casualtyRecord, P.allergyRead, P.allergyRecord, P.allergyAssess, P.emergencyPatientAccess, P.noteRead, P.noteWrite, P.observationRead, P.observationWrite],
  ward_nurse: [
    P.bedRead, P.triageRead, P.medicationRead, P.medicationCheck, P.medicationAdminister, P.medicationOutcome, P.medicationWitness, P.allergyRead,
    P.nursingTaskRead, P.nursingTaskPerform, P.nursingPlanRead, P.handoverRead, P.handoverSubmit, P.handoverAcknowledge, P.casualtyRecord,
    P.bloodRead, P.bloodBedsideVerify, P.bloodAdminister, P.bloodMonitor,
    P.allergyRecord, P.allergyCorrect, P.allergyAssess, P.allergyReconcile, P.bedAssign, P.emergencyPatientAccess,
    P.noteRead, P.noteWrite, P.observationRead, P.observationWrite,
  ],
  lab: [...LAB, P.bloodRead, P.bloodIntake, P.bloodScreenReview, P.bloodReserve, P.bloodIssue, P.bloodReturn, P.bloodReturnReview],
  // Both sign in as jobradiologist; the service still refuses self-verification and self-review.
  radiologist: IMAGING,
  sonographer: IMAGING,
  // Dispense flow (reserve -> release -> handover), allergy read, low-stock and batch hold grants.
  // The server still checks every grant and the two-person rule for quarantine release; these are fallback defaults only.
  pharmacist: [P.pharmacyRead, P.pharmacyDispense, P.pharmacyReserve, P.releaseRequest, P.releaseConsume, P.releaseRead, P.releaseConfirm, P.allergyRead, P.storesRead, P.pharmacyStockPropose, P.pharmacyStockApprove],
  cashier: [P.billingRead, P.billingCashier, P.claimsRead, P.billingCapture, P.billingPrint, P.billingRefundRequest],
  security: [P.gateRecord, P.visitorRead, P.visitorIssue, P.visitorBlock],
  // IT administrator job: the reads and commands its member personas hold (orgeditor, itadmin, fleetoperator). bed:read, m19:read and
  // m20:read do come with orgeditor; the M24 gate/visitor grants do not and are removed.
  admin: [
    P.staffRead, P.staffManage, P.reportRead, P.statRead, P.auditRead, P.auditSearch, P.auditTimeline,
    P.healthRead, P.incidentManage, P.backupRead, P.backupCreate, P.accessRead, P.accessOnboard, P.integrationRead, P.deviceRead,
    P.offlineRead, P.fleetRead, P.bedRead, P.billingRead, P.claimsRead,
    P.bedManage, P.consultManage, P.payerConfigure, P.offlineConflictResolve,
  ],
};

/** Any one of these, with m32:read, opens the privacy office's lists (privacy-core Rules.OFFICE). */
export const PRIVACY_OFFICE: readonly string[] = [
  'm32:case_create', 'm32:case_review', 'm32:disclosure_request', 'm32:disclosure_review', 'm32:disclosure_account', 'm32:retention_manage', 'm32:retention_review',
  'm32:hold_manage', 'm32:erasure_request', 'm32:erasure_review', 'm32:erasure_fulfil', 'm32:evidence_request', 'm32:evidence_issue',
];

const GATEWAY_ONLY = 'mobile:gateway';

export function roleDefaults(role: StaffRole | null): readonly string[] {
  return role ? ROLE_DEFAULTS[role] : [];
}

/** The same fallback for the drawn desks that are not one of the app's twelve older roles. */
const DESK_DEFAULTS: Record<string, readonly string[]> = {
  reception: [P.apptRead, P.apptReadPatient, P.apptBook, P.triageIntake, P.emergencyIntake, P.patientSearch, P.visitorRead, P.patientMergeRequest, P.apptArrive, P.apptFulfil, P.apptNoShow, P.identityProofIssue],
  stock: [P.storesRead, P.procRead, P.procReceive, P.storesCount, P.storesCreate, P.storesIssue, P.storesReserve],
  buyer: [P.storesRead, P.procRead, P.procReceive],
  emergency: ROLE_DEFAULTS.nurse,
  theatre: [P.theatreRead, P.theatreAnaesthesia, P.theatreIntraop, P.theatreReadiness, P.theatreChecklist, P.theatreEmergencyRecord, P.theatreEmergencyApprove, P.bedRead, P.allergyRead, P.bloodRead],
  maternity: [...ROLE_DEFAULTS.ward_nurse, P.patientSearch, P.apptRead],
  bloodbank: [P.bloodRead, P.bloodIntake, P.bloodScreenReview, P.bloodReserve, P.bloodIssue, P.bloodReturn, P.bloodReturnReview],
  records: [P.patientSearch, P.patientMergeRequest, P.apptRead, P.apptReadPatient],
  insurance: [P.claimsRead, P.referralRead],
  billing: [P.billingRead, P.billingPrint, P.claimsRead, P.billingRefundRequest, P.billingShiftApprove],
  finance: [P.billingRead, P.claimsRead, P.billingShiftApprove],
  hr: [P.staffRead, P.staffManage, P.leaveRead, P.rosterRead],
  payroll: [P.staffRead],
  director: [P.clinicalStatRead, P.opsStatRead, P.reportRead, P.bedRead, P.casualtyRead, P.emergencyDeclare],
  biomedical: [P.maintRead, P.maintCreate, P.maintWork, P.maintVerify],
  kitchen: [P.nutritionWorklistRead, P.nutritionDeliveryRead, P.nutritionDeliveryRecord],
  programmes: [P.patientSearch, P.apptRead],
};
export function deskDefaults(desk: string | null | undefined): readonly string[] {
  return (desk && DESK_DEFAULTS[desk]) || [];
}

/** Grants from a gateway token, or null when it carries none beyond mobile:gateway (or cannot be read). */
export function tokenPermissions(token: string | null, now = Date.now()): string[] | null {
  if (!token) return null;
  const c = hospitalClaims(token, MEDICURIA.gatewayAudience, now);
  if (!c.ok) return null;
  const own = c.value.permissions.filter((p) => p !== GATEWAY_ONLY);
  return own.length ? own : null;
}

/** Same answer outside a component, without the rights of modules the hospital switched off. */
export const heldBy = (s: { role: StaffRole | null; desk: string | null; job?: string | null }): readonly string[] =>
  withoutOff(jobOf(s.job)?.rights ?? (s.role ? roleDefaults(s.role) : deskDefaults(s.desk)));

export const hasAny = (held: readonly string[], required?: readonly string[]): boolean =>
  !required || required.length === 0 || required.some((r) => held.includes(r));

/** The rights of the person's own job (jobs.ts). A job this list does not know falls back to the desk's usual rights; a gateway token that lists its own wins. */
export function usePermissions(): readonly string[] {
  const { role, desk, job } = useSession();
  const [fromToken, setFromToken] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    void getToken().then((t) => { if (live) setFromToken(tokenPermissions(t)); }).catch(() => undefined);
    return () => { live = false; };
  }, [role, job]);
  const off = useModulesOff();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `off` is what withoutOff reads
  return useMemo(() => (fromToken ? withoutOff(fromToken) : heldBy({ role, desk, job })), [fromToken, role, desk, job, off]);
}

export function useCan(...required: string[]): boolean {
  return hasAny(usePermissions(), required);
}
