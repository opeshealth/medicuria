"use client";
/**
 * The screens the catalogue addresses can show, one lazy import each. They stand in a client file because Next.js splits next/dynamic only there:
 * in the page itself (server code) every screen of every account, about 12 MB of source, was sent with each address. The server still renders the
 * chosen screen and links its stylesheet. No `loading` on purpose: the page already shown stays until the next one is ready.
 */
import nextDynamic from "next/dynamic";

export const ClinicalReadWorkspace=nextDynamic(()=>import("../ClinicalReadWorkspace"));
export const StaffPreferences=nextDynamic(()=>import("../StaffPreferences"));
export const TriageQueueWorkspace=nextDynamic(()=>import("../TriageQueueWorkspace"));
export const TriageReassessmentReview=nextDynamic(()=>import("../TriageReassessmentReview"));
export const LongitudinalReadWorkspace=nextDynamic(()=>import("../LongitudinalReadWorkspace"));
export const SharedOps001Workspace=nextDynamic(()=>import("../SharedOps001Workspace"));
export const InboxNotificationDetail=nextDynamic(()=>import("../../../../components/notifications/InboxNotificationDetail").then(m=>m.InboxNotificationDetail));
export const NotificationWorkbench=nextDynamic(()=>import("../../../../components/notifications/NotificationWorkbench").then(m=>m.NotificationWorkbench));
export const SchedulingWorkbench=nextDynamic(()=>import("../../../../components/scheduling/SchedulingWorkbench").then(m=>m.SchedulingWorkbench));
export const ReferralWorkbench=nextDynamic(()=>import("../../../../components/referrals/ReferralWorkbench").then(m=>m.ReferralWorkbench));
export const GovernedConfigPanel=nextDynamic(()=>import("../../../../components/clinical/GovernedConfigPanel").then(m=>m.GovernedConfigPanel));
export const ProxyAccessWorkbench=nextDynamic(()=>import("../../../../components/patient-portal/ProxyAccessWorkbench").then(m=>m.ProxyAccessWorkbench));
export const M14Workbench=nextDynamic(()=>import("../../../../components/surgery-and-theatre/M14Workbench").then(m=>m.M14Workbench));
export const TheatreNotices=nextDynamic(()=>import("../../../../components/surgery-and-theatre/TheatreNotices").then(m=>m.TheatreNotices));
export const SpecialtyPackageScreen=nextDynamic(()=>import("../../../../components/specialty/SpecialtyPackageScreen").then(m=>m.SpecialtyPackageScreen));
export const DrawnInsurance=nextDynamic(()=>import("../../../../components/billing-and-cashier/cx/InsuranceRoute").then(m=>m.DrawnInsurance));
export const BloodBankWorkbench=nextDynamic(()=>import("../../../../components/blood-bank/BloodBankWorkbench").then(m=>m.BloodBankWorkbench));
export const SpecialtyWorkbench=nextDynamic(()=>import("../../../../components/specialty/SpecialtyWorkbench").then(m=>m.SpecialtyWorkbench));
export const BillingWorkbench=nextDynamic(()=>import("../../../../components/billing-and-cashier/BillingWorkbench").then(m=>m.BillingWorkbench));
export const M36Workbench=nextDynamic(()=>import("../../../../components/devices-and-gateways/M36Workbench").then(m=>m.M36Workbench));
export const RegistryWorkbench=nextDynamic(()=>import("../../../../components/registry/RegistryWorkbench").then(m=>m.RegistryWorkbench));
export const PatientIdentityPanel=nextDynamic(()=>import("../../../../components/registry/PatientIdentityPanel").then(m=>m.PatientIdentityPanel));
export const BedBoard=nextDynamic(()=>import("../../../../components/beds/BedBoard").then(m=>m.BedBoard));
export const EncounterOverview=nextDynamic(()=>import("../../../../components/encounters/EncounterOverview").then(m=>m.EncounterOverview));
export const EncounterWorklist=nextDynamic(()=>import("../../../../components/encounters/EncounterWorklist").then(m=>m.EncounterWorklist));
export const AdmissionWorkbench=nextDynamic(()=>import("../../../../components/encounters/EncounterCommands").then(m=>m.AdmissionWorkbench));
export const DischargeAuthorityWorkbench=nextDynamic(()=>import("../../../../components/encounters/EncounterCommands").then(m=>m.DischargeAuthorityWorkbench));
export const DischargePlanningWorkbench=nextDynamic(()=>import("../../../../components/encounters/EncounterCommands").then(m=>m.DischargePlanningWorkbench));
export const DiagnosisWorkbench=nextDynamic(()=>import("../../../../components/diagnoses/DiagnosisWorkbench").then(m=>m.DiagnosisWorkbench));
export const PharmacyWorkbench=nextDynamic(()=>import("../../../../components/pharmacy/PharmacyWorkbench").then(m=>m.PharmacyWorkbench));
// <total-pharmacy-lab> The pharmacist's pages exactly as drawn (5-pharmacy.html); the only UI on these routes for the pharmacist (R11).
export const PharmacyDrawnPage=nextDynamic(()=>import("../../../../components/pharmacy/drawn/PharmacyDrawnPages").then(m=>m.PharmacyDrawnPage));
// The drawn department "Stock requests" page (shared layer of drawings 1 to 6) is the one live department page; the pharmacist's and doctor's drawn stubs opened it nowhere, so their Stock requests items render it here (the stock office keeps its own queues).
export const DepartmentStockRequests=nextDynamic(()=>import("../../../../components/stock-requests/StockRequestList").then(m=>m.StockRequestList));
export const LabDrawnScreen=nextDynamic(()=>import("../../../../components/lab/drawn/LabDrawnFrame").then(m=>m.LabDrawnScreen));
export const WardNurses=nextDynamic(()=>import("../../../../components/wards-maternity/WardLists").then(m=>m.WardNurses));
export const NursingWorkbench=nextDynamic(()=>import("../../../../components/nursing/NursingWorkbench").then(m=>m.NursingWorkbench));
export const WardRoundPage=nextDynamic(()=>import("../../../../components/nursing/WardRound").then(m=>m.WardRoundPage));
export const ImagingWorkbench=nextDynamic(()=>import("../../../../components/imaging/ImagingWorkbench").then(m=>m.ImagingWorkbench));
export const AllergyWorkbench=nextDynamic(()=>import("../../../../components/allergies/AllergyWorkbench").then(m=>m.AllergyWorkbench));
export const MedicationWorkbench=nextDynamic(()=>import("../../../../components/medication/MedicationWorkbench").then(m=>m.MedicationWorkbench));
export const DoseAdministrationWorkbench=nextDynamic(()=>import("../../../../components/dose-administration/DoseAdministrationWorkbench").then(m=>m.DoseAdministrationWorkbench));
export const EmergencyIntakeWorkbench=nextDynamic(()=>import("../../../../components/triage/EmergencyIntakeWorkbench").then(m=>m.EmergencyIntakeWorkbench));
export const TriageCommandPanel=nextDynamic(()=>import("../../../../components/triage/TriageCommandPanel").then(m=>m.TriageCommandPanel));
export const TriageAssessmentWorkspace=nextDynamic(()=>import("../../../../components/triage/TriageAssessmentWorkspace").then(m=>m.TriageAssessmentWorkspace));
export const NoteWorkbench=nextDynamic(()=>import("../../../../components/notes/NoteWorkbench"));
export const ObservationCapture=nextDynamic(()=>import("../../../../components/observations/ObservationCapture"));
export const AlertWorklist=nextDynamic(()=>import("../../../../components/observations/ObservationGovernance").then(m=>m.AlertWorklist));
export const FacilityAlertSettings=nextDynamic(()=>import("../../../../components/observations/ObservationGovernance").then(m=>m.FacilityAlertSettings));
export const PolicyReview=nextDynamic(()=>import("../../../../components/observations/ObservationGovernance").then(m=>m.PolicyReview));
export const QuarantineQueue=nextDynamic(()=>import("../../../../components/observations/ObservationGovernance").then(m=>m.QuarantineQueue));
export const ObservationWorkspace=nextDynamic(()=>import("../../../../components/observations/ObservationWorkspace"));
export const IntegrationWorkbench=nextDynamic(()=>import("../../../../components/integrations/IntegrationWorkbench").then(m=>m.IntegrationWorkbench));
export const OperationsWorkbench=nextDynamic(()=>import("../../../../components/OperationsWorkbench").then(m=>m.OperationsWorkbench));
export const TransportBoardPanel=nextDynamic(()=>import("../../../../components/transport/TransportBoardPanel").then(m=>m.TransportBoardPanel));
export const MaintenancePanel=nextDynamic(()=>import("../../../../components/maintenance/MaintenancePanel").then(m=>m.MaintenancePanel));
export const MortuaryWorkbench=nextDynamic(()=>import("../../../../components/MortuaryWorkbench").then(m=>m.MortuaryWorkbench));
export const TemplateDesigner=nextDynamic(()=>import("../../../../components/forms-and-documents/TemplateDesigner").then(m=>m.TemplateDesigner));
export const TemplatePreview=nextDynamic(()=>import("../../../../components/forms-and-documents/TemplatePreview").then(m=>m.TemplatePreview));
export const DocumentArchive=nextDynamic(()=>import("../../../../components/forms-and-documents/DocumentArchive").then(m=>m.DocumentArchive));
export const DocumentContentPanel=nextDynamic(()=>import("../../../../components/forms-and-documents/DocumentContentPanel").then(m=>m.DocumentContentPanel));
export const DocumentSigningPanel=nextDynamic(()=>import("../../../../components/forms-and-documents/DocumentSigningPanel").then(m=>m.DocumentSigningPanel));
export const ClinicalDocuments=nextDynamic(()=>import("../../../../components/clinical-documents/ClinicalDocuments"));
export const DoctorDocuments=nextDynamic(()=>import("../../../../components/clinical-documents/DoctorDocuments"));
// The doctor's patient lists and notes to sign, moved off the doctor's home so the home is exactly the owner's drawing (2-doctor.html, 13 December 2026).
export const DoctorWorklists=nextDynamic(()=>import("../../../../components/dashboards/doctor/DoctorWorklists").then(m=>m.DoctorWorklists));
// The doctor's drawn Results inbox and Orders & prescriptions pages (2-doctor.html); shown first only when the screen is opened from the menu.
export const FirstDaySetup=nextDynamic(()=>import("../../../../components/facility-configuration/FirstDaySetup").then(m=>m.FirstDaySetup));
export const ResultsInbox=nextDynamic(()=>import("../../../../components/dashboards/doctor/ResultsInbox").then(m=>m.ResultsInbox));
export const OrdersPage=nextDynamic(()=>import("../../../../components/dashboards/doctor/OrdersPage").then(m=>m.OrdersPage));
export const DrawnFirst=nextDynamic(()=>import("../../../../components/dashboards/doctor/DrawnMore").then(m=>m.DrawnFirst));
// Nurse "Patients" (3-nurse.html) and the doctor's Referrals page (clinical pages agent) keep their components.
// ---- NURSE TOTAL REPLACEMENT (3-nurse.html, 13 Dec 2026): begin ----
export const TriageCard=nextDynamic(()=>import("../../../../components/triage/TriageCard").then(m=>m.TriageCard));
export const NurseTriage=nextDynamic(()=>import("../../../../components/nursing/NurseTriage").then(m=>m.NurseTriage));
// ---- NURSE TOTAL REPLACEMENT: end ----
// <total-nurse-2> begin: the nurse's drawn Patient identity profile and Stock requests (3-nurse.html, 13 Dec 2026)
export const NurseIdentityProfile=nextDynamic(()=>import("../../../../components/nursing/NurseIdentityProfile").then(m=>m.NurseIdentityProfile));
export const NurseStockRequests=nextDynamic(()=>import("../../../../components/nursing/NurseStockRequests").then(m=>m.NurseStockRequests));
// <total-nurse-2> end
// <total-nurse-3> begin: the nurse's drawn Record vital signs, Doctor's orders and Samples pages (3-nurse.html, 13 Dec 2026)
export const NurseVitalsRecordRoute=nextDynamic(()=>import("../../../../components/nursing/NurseVitalsRecord").then(m=>m.NurseVitalsRecordRoute));
export const NurseDoctorOrders=nextDynamic(()=>import("../../../../components/nursing/NurseDoctorOrders").then(m=>m.NurseDoctorOrders));
export const NurseSamples=nextDynamic(()=>import("../../../../components/nursing/NurseSamples").then(m=>m.NurseSamples));
// <total-nurse-3> end
// <total-nurse-med> the nurse's Medication round as drawn (3-nurse.html, <DOSE>): it replaces M09-S01..S05 for a nurse.
export const NurseMedicationRound=nextDynamic(()=>import("../../../../components/nursing/NurseMedicationRound").then(m=>m.NurseMedicationRound));
// </total-nurse-med>
export const DoctorPatientsPage=nextDynamic(()=>import("../../../../components/dashboards/doctor/pages/PatientsPage").then(m=>m.PatientsPage));
export const DoctorReferralsPage=nextDynamic(()=>import("../../../../components/dashboards/doctor/pages/ReferralsPage").then(m=>m.ReferralsPage));
// doctor-total-replacement (13 Dec 2026, owner: "a total swap ... delete all the old UI"): the doctor's drawn pages (2-doctor.html, components/dashboards/doctor/drawn).
export const DoctorPatientQueue=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorPatientQueue").then(m=>m.DoctorPatientQueue));
export const DoctorAppointments=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorAppointments").then(m=>m.DoctorAppointments));
export const DoctorFollowUps=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorFollowUps").then(m=>m.DoctorFollowUps));
export const DoctorInpatients=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorInpatients").then(m=>m.DoctorInpatients));
export const DoctorPatients=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorPatients").then(m=>m.DoctorPatients));
export const DoctorWorkday=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorWorkday").then(m=>m.DoctorWorkday));
export const DoctorTasks=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorTasks").then(m=>m.DoctorTasks));
export const DoctorTeam=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorTeam").then(m=>m.DoctorTeam));
export const DoctorReports=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorReports").then(m=>m.DoctorReports));
export const DoctorHandover=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorHandover").then(m=>m.DoctorHandover));
export const DoctorIncidents=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorIncidents").then(m=>m.DoctorIncidents));
export const DoctorHelp=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorHelp").then(m=>m.DoctorHelp));
export const DoctorNotifications=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorNotifications").then(m=>m.DoctorNotifications));
// S6 (drawn doctor completion): the doctor's Messages page (M37 inbox + compose) rides M37-S03 for physicians, and the drawn
// "All workflows" catalogue rides G-S05 for physicians; both are physician-only branches below — other roles keep their screens.
export const DoctorMessages=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/DoctorMessages").then(m=>m.DoctorMessages));
export const ConsultationJump=nextDynamic(()=>import("../../../../components/encounters/ConsultationJump").then(m=>m.ConsultationJump));
export const DoctorAllWorkflows=nextDynamic(()=>import("../../../../components/dashboards/doctor/drawn/AllWorkflows").then(m=>m.AllWorkflows));
export const M29Hierarchy=nextDynamic(()=>import("../../../../components/facility-configuration/M29Hierarchy").then(m=>m.M29Hierarchy));
export const M29ImpactScreen=nextDynamic(()=>import("../../../../components/facility-configuration/M29Impact").then(m=>m.M29ImpactScreen));
export const PrivacyWorkbench=nextDynamic(()=>import("../../../../components/privacy/PrivacyWorkbench").then(m=>m.PrivacyWorkbench));
export const AuditWorkbench=nextDynamic(()=>import("../../../../components/audit/AuditWorkbench").then(m=>m.AuditWorkbench));
export const Directory=nextDynamic(()=>import("../../../../components/hr/Directory").then(m=>m.Directory));
export const Employment=nextDynamic(()=>import("../../../../components/hr/Employment").then(m=>m.Employment));
export const Roster=nextDynamic(()=>import("../../../../components/hr/Roster").then(m=>m.Roster));
export const Attendance=nextDynamic(()=>import("../../../../components/hr/Attendance").then(m=>m.Attendance));
export const Preparation=nextDynamic(()=>import("../../../../components/hr/Preparation").then(m=>m.Preparation));
export const Approval=nextDynamic(()=>import("../../../../components/hr/Approval").then(m=>m.Approval));
export const Worklist=nextDynamic(()=>import("../../../../components/nutrition/Worklist").then(m=>m.Worklist));
export const Orders=nextDynamic(()=>import("../../../../components/nutrition/Orders").then(m=>m.Orders));
export const Production=nextDynamic(()=>import("../../../../components/nutrition/Production").then(m=>m.Production));
export const Delivery=nextDynamic(()=>import("../../../../components/nutrition/Delivery").then(m=>m.Delivery));
export const Dashboard=nextDynamic(()=>import("../../../../components/analytics/Dashboard"));
export const Analytics=nextDynamic(()=>import("../../../../components/analytics/Analytics"));
export const Reports=nextDynamic(()=>import("../../../../components/analytics/Reports"));
export const Exports=nextDynamic(()=>import("../../../../components/analytics/Exports"));
export const Terminology=nextDynamic(()=>import("../../../../components/content/Terminology").then(m=>m.Terminology));
export const Formulary=nextDynamic(()=>import("../../../../components/content/Formulary").then(m=>m.Formulary));
export const Packages=nextDynamic(()=>import("../../../../components/content/Packages").then(m=>m.Packages));
export const Approvals=nextDynamic(()=>import("../../../../components/content/Approvals").then(m=>m.Approvals));
export const Activation=nextDynamic(()=>import("../../../../components/content/Activation").then(m=>m.Activation));
export const StatusBoard=nextDynamic(()=>import("../../../../components/offline/StatusBoard"));
export const Queue=nextDynamic(()=>import("../../../../components/offline/Queue"));
export const Conflicts=nextDynamic(()=>import("../../../../components/offline/Conflicts"));
export const Transfers=nextDynamic(()=>import("../../../../components/offline/Transfers"));
export const History=nextDynamic(()=>import("../../../../components/offline/History"));
export const Fleet=nextDynamic(()=>import("../../../../components/fleet/Fleet"));
export const Provisioning=nextDynamic(()=>import("../../../../components/fleet/Provisioning"));
export const Qualification=nextDynamic(()=>import("../../../../components/fleet/Qualification"));
export const Releases=nextDynamic(()=>import("../../../../components/fleet/Releases"));
export const Migration=nextDynamic(()=>import("../../../../components/fleet/Migration"));
export const Configuration=nextDynamic(()=>import("../../../../components/fleet/Configuration"));
export const Health=nextDynamic(()=>import("../../../../components/reliability/Health"));
export const Incidents=nextDynamic(()=>import("../../../../components/reliability/Incidents"));
export const Backups=nextDynamic(()=>import("../../../../components/reliability/Backups"));
export const Recovery=nextDynamic(()=>import("../../../../components/reliability/Recovery"));
export const Validation=nextDynamic(()=>import("../../../../components/reliability/Validation"));
export const Telemetry=nextDynamic(()=>import("../../../../components/reliability/Telemetry"));
export const Posture=nextDynamic(()=>import("../../../../components/reliability/Posture"));
export const StatDashboard=nextDynamic(()=>import("../../../../components/statistics/StatDashboard").then(m=>m.StatDashboard));
export const StatAreas=nextDynamic(()=>import("../../../../components/statistics/StatAreas").then(m=>m.StatAreas));
export const StatAttention=nextDynamic(()=>import("../../../../components/statistics/StatAttention").then(m=>m.StatAttention));
export const StatReports=nextDynamic(()=>import("../../../../components/statistics/StatReports").then(m=>m.StatReports));
export const StatArchive=nextDynamic(()=>import("../../../../components/statistics/StatArchive").then(m=>m.StatArchive));
export const StatRecords=nextDynamic(()=>import("../../../../components/statistics/StatRecords").then(m=>m.StatRecords));
export const StatTemplates=nextDynamic(()=>import("../../../../components/statistics/StatTemplates").then(m=>m.StatTemplates));
export const HelpAndSafeNavigation=nextDynamic(()=>import("../HelpAndSafeNavigation"));
// Drawn registers that stand in for the old workbenches on the shared addresses; the page hands each the old screen it keeps.
export const TransportRegisterScreen=nextDynamic(()=>import("../../../../components/transport/TransportRegisterScreen").then(m=>m.TransportRegisterScreen));
export const SupportClinicsScreen=nextDynamic(()=>import("../../../../components/support-clinics/SupportClinicsScreen").then(m=>m.SupportClinicsScreen));
export const RecordsScreen=nextDynamic(()=>import("../../../../components/records/RecordsScreen").then(m=>m.RecordsScreen));
