import {uuid as validRecordId} from "../../../../lib/clinical-bff";
import {cookies} from "next/headers";
import {OPS_COOKIE} from "../../../../lib/operations-auth";
import {STAFF_TICKET_COOKIE} from "../../../../lib/opaque-staff-session.mjs";
import {notFound,redirect} from "next/navigation";
import {theatreViewerRole} from "../../../../components/surgery-and-theatre/viewer-role";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../../../lib/app-shell/request-language";
import {TabbedScreenStack} from "../../../../components/app-shell/TabbedScreenStack";
import type {ReactNode} from "react";
// Every screen below is loaded on its own, with its own stylesheet (see ./screens).
import {
 ClinicalReadWorkspace,StaffPreferences,TriageQueueWorkspace,TriageReassessmentReview,LongitudinalReadWorkspace,SharedOps001Workspace,
 InboxNotificationDetail,NotificationWorkbench,SchedulingWorkbench,ReferralWorkbench,GovernedConfigPanel,ProxyAccessWorkbench,M14Workbench,TheatreNotices,
 SpecialtyPackageScreen,DrawnInsurance,BloodBankWorkbench,SpecialtyWorkbench,BillingWorkbench,M36Workbench,RegistryWorkbench,
 PatientIdentityPanel,BedBoard,EncounterOverview,EncounterWorklist,AdmissionWorkbench,DischargeAuthorityWorkbench,DischargePlanningWorkbench,
 DiagnosisWorkbench,PharmacyWorkbench,PharmacyDrawnPage,DepartmentStockRequests,LabDrawnScreen,NursingWorkbench,WardNurses,WardRoundPage,
 ImagingWorkbench,AllergyWorkbench,MedicationWorkbench,DoseAdministrationWorkbench,EmergencyIntakeWorkbench,TriageCommandPanel,
 TriageAssessmentWorkspace,NoteWorkbench,ObservationCapture,AlertWorklist,FacilityAlertSettings,PolicyReview,QuarantineQueue,ObservationWorkspace,
 IntegrationWorkbench,OperationsWorkbench,TransportBoardPanel,MaintenancePanel,MortuaryWorkbench,TemplateDesigner,TemplatePreview,DocumentArchive,
 DocumentContentPanel,DocumentSigningPanel,ClinicalDocuments,DoctorDocuments,DoctorWorklists,ResultsInbox,OrdersPage,DrawnFirst,NurseTriage,TriageCard,NurseIdentityProfile,
 NurseStockRequests,NurseVitalsRecordRoute,NurseDoctorOrders,NurseSamples,NurseMedicationRound,DoctorPatientsPage,DoctorReferralsPage,
 DoctorPatientQueue,DoctorAppointments,DoctorFollowUps,DoctorInpatients,DoctorPatients,DoctorWorkday,DoctorTasks,DoctorTeam,DoctorReports,
 DoctorHandover,DoctorIncidents,DoctorHelp,DoctorNotifications,DoctorMessages,ConsultationJump,DoctorAllWorkflows,M29Hierarchy,M29ImpactScreen,
 PrivacyWorkbench,AuditWorkbench,Directory,Employment,Roster,Attendance,Preparation,Approval,Worklist,Orders,Production,Delivery,Dashboard,Analytics,
 Reports,Exports,Terminology,Formulary,Packages,Approvals,Activation,StatusBoard,Queue,Conflicts,Transfers,History,Fleet,Provisioning,Qualification,
 Releases,Migration,Configuration,Health,Incidents,Backups,Recovery,Validation,Telemetry,Posture,StatDashboard,StatAreas,StatAttention,StatReports,
 StatArchive,StatRecords,StatTemplates,HelpAndSafeNavigation,TransportRegisterScreen,SupportClinicsScreen,RecordsScreen
,FirstDaySetup} from "./screens";
import {ScreenHeading} from "../ScreenHeading";
import UnintegratedScreen from "../UnintegratedScreen";
import type {Ops001Screen} from "../SharedOps001Workspace";
import type {CanonicalRouteSpec} from "../UnintegratedScreen";
import canonical from "../../../../../../registers/canonical-screens.json";
import implementation from "../../../../../../registers/operational-screen-progress-v0.1.json";
import {screenLabel} from "../../../../lib/app-shell/workforce-routes.mjs";
import type {Screen as NotificationScreen} from "../../../../components/notifications/NotificationWorkbench";
import type {Screen as SchedulingScreen} from "../../../../components/scheduling/SchedulingWorkbench";
import type {Screen as ReferralScreen} from "../../../../components/referrals/ReferralWorkbench";
import {PatientPortalGate} from "../../../../components/patient-portal/PatientPortalGate";
import type {Screen as PatientScreen} from "../../../../components/patient-portal/PatientPortal";
import {packageScreen} from "../../../../lib/specialty/package-screens";
import type {ScreenId as M14ScreenId} from "../../../../lib/surgery-and-theatre/theatre-workflow";
import type {Screen as BloodBankScreen} from "../../../../lib/blood-bank/screens";
import type {Screen as SpecialtyScreen} from "../../../../components/specialty/SpecialtyWorkbench";
import type {Tab as BillingTab} from "../../../../components/billing-and-cashier/BillingWorkbench";
import type {Screen as DeviceScreen} from "../../../../lib/devices-and-gateways/screens";
import type {Screen as RegistryScreen} from "../../../../components/registry/RegistryWorkbench";
import type {Screen as BedScreen} from "../../../../components/beds/BedBoard";
import type {Screen as PharmacyScreen} from "../../../../components/pharmacy/PharmacyWorkbench";
import {pharmacyRoute} from "../../../../components/pharmacy/drawn/route";
import {labRoute,labStepPage,labViewer} from "../../../../components/lab/lab-drawn-route";
import {LabViewerScope} from "../../../../components/lab/drawn/LabViewer";
import {LAB_PAGE_ROUTES} from "../../../../components/lab/lab-pages-text";
// </total-pharmacy-lab>
import type {Screen as NursingScreen} from "../../../../components/nursing/NursingWorkbench";
import {wardRoundRole} from "../../../../components/nursing/ward-round.mjs";
import roleNav,{dashboardProfile} from "../../../../lib/app-shell/role-nav.mjs";
import {nurseScreens} from "../../../../lib/app-shell/nurse-pages";
import type {Screen as ImagingScreen} from "../../../../components/imaging/ImagingWorkbench";
import type {AllergyScreen} from "../../../../components/allergies/AllergyWorkbench";
import type {MedicationScreen} from "../../../../components/medication/MedicationWorkbench";
import type {DoseAdministrationScreen} from "../../../../components/dose-administration/DoseAdministrationWorkbench";
import type {NoteScreen} from "../../../../components/notes/NoteWorkbench";
import type {Screen as IntegrationScreen} from "../../../../components/integrations/IntegrationWorkbench";
import opsCatalog from "../../../../lib/operations-screen-catalog.json";
import mortuaryCatalog from "../../../../lib/mortuary-screen-catalog.json";
import transportStyles from "../../../../components/transport/transport-workspace.module.css";
const CONSULTATION_SCREENS:readonly string[]=["M04-S02","M05-S02","M05-S04","M05-S05","M05-S03","M06-S01","M06-S02","M06-S03","M06-S04","M07-S01","M07-S02","M07-S03","M17-S01","M17-S02","M17-S03","M17-S04"];
// Doctor "Stock requests" (below Help in 2-doctor.html) renders DepartmentStockRequests above, with the other drawn roles.
// end doctor-total-replacement imports
/** Menus whose home is the doctor's (ModuleHome PHYSICIAN_PROFILES): their encounter worklist and clinical documents carry the lists that left the home. */
const PHYSICIAN_MENUS=new Set(["R01","R03","R04"]);
import type {Screen as PrivacyScreen} from "../../../../components/privacy/PrivacyWorkbench";
import type {Screen as AuditScreen} from "../../../../components/audit/AuditWorkbench";

/** Screen routing is part of the real application, not an image catalogue.
 * An HTTP 200 is only route coverage; domain writes remain OFF unless explicitly integrated.
 */
export const dynamic="force-dynamic";
const allScreens=canonical.screen_register as CanonicalRouteSpec[];
const operational=new Set(implementation.rows.map(x=>x.id));
const ops001=new Set(["G-S01","G-S02","G-S04","G-S05","G-S07","G-S08","G-S09"]);
const specialtyScreens=new Set(["M17-S01","M17-S02","M17-S03","M17-S04"]);
const registryScreens=new Set(["M01-S02","M01-S04","M01-S05","M01-S06"]);
const bedScreens=new Set(["M04-S04","M04-S05"]);
/** Diet and kitchen screens (drawing 18) on their catalogue addresses: the drawn register for each; the earlier workbench opens on its own with ?view=detailed. */
const nutritionDrawn:Record<string,{page:string;Old:typeof Worklist}>={
 "M26-S01":{page:"patients",Old:Worklist},"M26-S02":{page:"orders",Old:Orders},"M26-S03":{page:"production",Old:Production},"M26-S04":{page:"delivery",Old:Delivery},
};
/** Scheduling and registry screens (drawing 21) on their catalogue addresses. */
const recordsDrawn:Record<string,string>={"M02-S04":"waitlist","M02-S05":"availability","M01-S05":"duplicates","M01-S06":"merges"};
/** The administration and IT job (drawing 15) behind a role profile; the director has a workspace of their own and is not one of them. */
function adminItProfile(profile:string|null|undefined):string|null{
 for(const p of [profile,dashboardProfile(profile)]){const role=roleForProfile(p);if(p&&role&&role!=="director")return p;}
 return null;
}
/** The registers of the drawing that the director opens too (configuration changes, access reviews, erasure, competency, exports, retention, recovery,
 * incidents), and the control panel, the same page as the administrators' (27 December 2026). Every other page of these screens stays as it is for them:
 * home and notifications are in their own workspace. */
function directorRegister(profile:string|null|undefined,page:string|null):string|null{
 const p=[profile,dashboardProfile(profile)].find(x=>roleForProfile(x)==="director");
 return p&&page&&(isRegister(page)||page==="settings")&&canOpen("director",page)?p:null;
}
/** The title of the person's job as the bar shows it, in both languages; null, when it has no French, leaves the words of the drawing. */
function jobTitle(profile:string|null|undefined):readonly [string,string]|null{
 const en=(roleNav as unknown as {roles?:Record<string,{name?:string}>}).roles?.[profile??""]?.name;
 const fr=en?frenchRoleTitle(en):null;
 return en&&fr?[en,fr]:null;
}
type ShellState=Awaited<ReturnType<typeof loadShellState>>;
type ScreenContext={screen:CanonicalRouteSpec;screenId:string;searchParams?:Promise<Record<string,string|string[]|undefined>>;shellState:ShellState;nurse:boolean;physician:boolean};
// Pharmacist, radiologist, nurse and ward manager, directors, administrators, clinical content and settings approvers.
const SETUP_MENUS=new Set(["R11","R19","R06","R07","R38","R39","R40","R47","R61"]);
const noteScreens=new Set(["M05-S02","M05-S04","M05-S05"]);

import {M33Workstation} from "../../../../components/identity-and-access/M33Workstation";
// Drawn pages that stand in for the old workbenches on the shared addresses; the old screen is handed to each so a step the drawn page does not carry yet stays reachable.
import {AdminItWithClassic,HospitalSettings,PharmacyRequestsPage} from "../../../../components/identity-and-access/admin-it/AdminItWithClassicLazy";
import {PHARMACY_VIEW} from "../../../../components/identity-and-access/admin-it/nav";
import {frenchRoleTitle} from "../../../../lib/app-shell/role-titles-fr.mjs";
import {ADMIN_IT_SCREEN_IDS,canOpen,isRegister,pageFor,roleForProfile} from "../../../../lib/identity-and-access/admin-it/model";
import {DrawnWithDetailed} from "../../../../components/app-shell/DrawnWithDetailed";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {detailedPath} from "../../../../lib/app-shell/detailed-view.mjs";

// Existing module owners' screen components, not newly generated copies.
const sourceScreenComponents={
 "M38-S01":StatusBoard,
 "M38-S02":Queue,
 "M38-S03":Conflicts,
 "M38-S04":Transfers,
 "M38-S05":History,
 "M39-S01":Fleet,
 "M39-S02":Provisioning,
 "M39-S03":Qualification,
 "M39-S04":Releases,
 "M39-S05":Migration,
 "M40-S01":Health,
 "M40-S02":Incidents,
 "M40-S03":Backups,
 "M40-S04":Recovery,
 "M40-S05":Validation,
 "M40-S06":Telemetry,
 "M24-S01":Directory,"M24-S02":Employment,"M24-S03":Roster,
 "M24-S04":Attendance,"M24-S05":Preparation,"M24-S06":Approval,
  "M28-S01":Dashboard,"M28-S04":Reports,"M28-S05":Exports,
 "M30-S01":Terminology,"M30-S02":Formulary,"M30-S03":Packages,
 "M30-S04":Approvals,"M30-S05":Activation
};
const extendedScreens:Record<string,{module:string;Component:typeof Configuration}>={
 "M39-S06":{module:"M39",Component:Configuration},
 "M40-S07":{module:"M40",Component:Posture},
 "M28-S21":{module:"M28",Component:StatDashboard},"M28-S22":{module:"M28",Component:StatAreas},"M28-S23":{module:"M28",Component:StatAttention},
 "M28-S24":{module:"M28",Component:StatReports},"M28-S25":{module:"M28",Component:StatArchive},
 "M28-S27":{module:"M28",Component:StatTemplates},
};
// The register and the catalogue must list the same screens once each (273 since prices and billing setup, insurance payers and plans and the ward round were registered).
if(allScreens.length!==273||new Set(allScreens.map(s=>s.id)).size!==273)throw new Error("CANONICAL_SCREEN_REGISTER_MISMATCH");
export function generateStaticParams(){return allScreens.map(s=>({screenId:s.id}));}
export async function generateMetadata({params}:{params:Promise<{screenId:string}>}){
 const {screenId}=await params;const screen=allScreens.find(s=>s.id===screenId);
 const lang=await requestLanguage();
 if(screenId==="first-day-setup")return {title:(lang==="fr"?"Mise en service clinique":"First-day clinical set-up")+" · Medicuria"};
 return {title:screen||extendedScreens[screenId]?screenLabel(screenId,lang)+" · Medicuria":"Medicuria"};
}
/**
 * Opens the screen that belongs to the address. A person without the right goes back to the home page; the service behind the screen checks the right
 * again.
 */
export default async function OperationalScreen({params,searchParams}:{params:Promise<{screenId:string}>;searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 const {screenId}=await params;
 // First-day clinical set-up: the rules the wards need, who proposes and who approves. It shows no patient data; each service decides what this person may read or do.
 if(screenId==="first-day-setup"){
  const setup=await loadShellState();
  if(!SETUP_MENUS.has(dashboardProfile(setup.roleProfile)??""))redirect("/workforce?refused=1");
  return <FirstDaySetup pharmacyProposes={setup.pharmacyRules===true} pharmacyReviews={setup.pharmacyRules===true&&setup.pharmacyDispenser==="pharmacist"}/>;
 }
 // The patient records behind a figure: the address names the figure (area, indicator, breakdown, period), never a person.
 if(screenId==="M28-S26"){
  const access=(await loadShellState()).statuses.M28;
  if(access==="role"||access==="off")redirect("/workforce?refused=1");
  return <StatRecords query={searchParams?await searchParams:{}}/>;
 }
 const ext=extendedScreens[screenId];
 if(ext){
  const access=(await loadShellState()).statuses[ext.module];
  if(access==="role"||access==="off")redirect("/workforce?refused=1");
  const Extended=ext.Component;
  return <Extended/>;
 }
 const screen=allScreens.find(s=>s.id===screenId);
 if(!screen)notFound();
 // A screen the signed-in role cannot open (or a switched-off module) is not shown at all: back to the person's own workspace.
 const shellState=await loadShellState();
 // Nurse (R06, and the nurse jobs that map to it): shared pages take the nurse wording through props; nothing changes for other roles.
 const nurse=dashboardProfile(shellState.roleProfile)==="R06";
 const physician=PHYSICIAN_MENUS.has(dashboardProfile(shellState.roleProfile)??"");
 // <total-pharmacy-lab> Pharmacist (R11) and laboratory (R15): only the drawn pages are reachable (owner, 13 Dec 2026: "a TOTAL REPLACEMENT of UI";
 // "if the drawing doesn't have it, the dashboard shouldn't have it"). A screen the drawing does not have is not reachable for these roles.
 const drawnRole=dashboardProfile(shellState.roleProfile);
  // The administrators' menu opens the list drawn for them (drawing 15: no preview beside it, so nothing twice). The bell (?item=, ?view=all) opens the shared page with its filters.
  const m37Admin=(screenId==="M37-S01"||screenId==="M37-S02")&&shellState.statuses.M37!=="role"&&shellState.statuses.M37!=="off"?adminItProfile(shellState.roleProfile):null;
  if(m37Admin){const asked=await searchParams;if(!asked?.notification&&!asked?.item&&asked?.view!=="all")return <AdminItWithClassic screenId={screenId} profile={m37Admin}/>;}
  // Drawn Notifications (the shared layer of drawings 1 to 8: bell page, preview, settings) for every role, before the total-replacement branches below refuse it: the pharmacist's and laboratory's drawn menus refuse M37 on their own routes, and the bell must open the drawn page. The older inbox workbench stays for M37-S03/S04; one notification (?notification=, see lib/notification-links.ts) opens on its own page.
  if(screenId==="M37-S01"||screenId==="M37-S02"){const m37=shellState.statuses.M37;if(m37==="role"||m37==="off")redirect("/workforce?refused=1");
   const notification=screenId==="M37-S02"?(await searchParams)?.notification:undefined;
   // The theatre jobs have their own drawn list (13-theatre.html). The bell (?item=, ?view=all) opens the shared page.
   if(notification===undefined&&theatreViewerRole(drawnRole)){const asked=await searchParams;if(!asked?.item&&asked?.view!=="all")return <TheatreNotices/>;}
   if(notification===undefined)return <DoctorNotifications/>;
   if(typeof notification!=="string"||!validRecordId.test(notification))notFound();
   return <InboxNotificationDetail key={notification} id={notification}/>;}
 // A pharmacy technician who dispenses (their menu is R12) works on the pharmacist's drawn pages: Inventory (M22-S01) and the requests to the
 // stores (M21-S01) too, never the general forms with technical fields. A page the drawing does not have (Help) opens below.
 const pharmacyTechnician=drawnRole==="R12"&&shellState.pharmacyDispenser==="technician";
 // The prescribing rule package (M30-S03, M30-S04): a pharmacist writes it and the head pharmacist reviews it, unless the hospital keeps it with the
 // medical directors. Reached from First-day clinical set-up, never a menu line; the service decides each step.
 if(drawnRole==="R11"&&(screenId==="M30-S03"||screenId==="M30-S04")){
  const m30=shellState.statuses.M30;if(m30==="role"||m30==="off")redirect("/workforce?refused=1");
  return screenId==="M30-S03"?<Packages/>:<Approvals/>;
 }
 const pharmacyDrawn=drawnRole==="R11"||(pharmacyTechnician&&!("none" in pharmacyRoute(screenId,searchParams?await searchParams:{})));
 if(pharmacyDrawn){
  const m13=shellState.statuses.M13;
  if(m13==="role"||m13==="off")redirect("/workforce?refused=1");
  const route=pharmacyRoute(screenId,searchParams?await searchParams:{});
  if("none" in route)redirect("/workforce?refused=1");
  // Kept pending owner decision (patient safety): substitution decisions are not drawn, so the drawn dispense drawer opens the existing flow.
  if(route.page==="substitution")return <PharmacyWorkbench screen="M13-S02"/>;
   // The drawn prescription, drug and batch detail pages and the expiry/out-of-stock lists (5-pharmacy.html) are built inside the existing workbench, which reads the record from the address: opening one from the drawn flow renders that page there, as for substitution above. The stock count keeps the drawn inventory page (its workbench page is an empty stub).
   if(route.focus?.order||route.focus?.medicine||route.focus?.batch||route.focus?.view==="expiry"||route.focus?.view==="out")return <PharmacyWorkbench screen={screenId as PharmacyScreen} records={shellState.pharmacyRecords===true} approves={shellState.pharmacyAccounts===true} technician={pharmacyTechnician}/>;
   if(screenId==="M13-S03"&&(searchParams?await searchParams:{})["view"]==="interactions")return <PharmacyWorkbench screen="M13-S03"/>;
  if(route.page==="stockreq"){if(shellState.statuses.M22==="role"||shellState.statuses.M22==="off")redirect("/workforce?refused=1");return <DepartmentStockRequests/>;}
  // Head-of-pharmacy money tabs of the supplier profile: only for the server-side pharmacy.stock.approve grant. The shell state carries it as the
  // boolean pharmacyAccounts (no grant list reaches the browser).
  return <PharmacyDrawnPage page={route.page} focus={route.focus} accounts={shellState.pharmacyAccounts===true} records={shellState.pharmacyRecords===true} rules={shellState.pharmacyRules===true} technician={pharmacyTechnician}/>;
 }
 if(drawnRole==="R15"){
  const m11=shellState.statuses.M11;
  if(m11==="role"||m11==="off")redirect("/workforce?refused=1");
  const lab=labRoute(screenId);
  if(lab===null)redirect("/workforce?refused=1");
  if(lab.startsWith("/"))redirect(lab);
  return <LabDrawnScreen page={lab as "samples"|"worklist"|"results"}/>;
 }
 // </total-pharmacy-lab>
 const access=shellState.statuses[screen.module];
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 // doctor-total-replacement (13 Dec 2026, owner): a doctor (R01, R03, R04) sees only the drawn screen of 2-doctor.html on these addresses: no second
 // tab, no old screen. Each address opens the drawn page of the menu item it belongs to, on the drawn screen, tab or "Other ... screens" it names.
 // The access check above still runs first; the server re-authorises every read and command.
 const doctorDrawn:Record<string,ReactNode>={
  "M03-S01":<DoctorPatientQueue/>,"M03-S05":<DoctorPatientQueue initialSub={1}/>,"M04-S01":<DoctorPatientQueue initialSub={2}/>,
  "M03-S02":<DoctorPatientQueue initialSub={3}/>,"M03-S03":<DoctorPatientQueue initialSub={4}/>,"M03-S04":<DoctorPatientQueue initialSub={5}/>,
  "M02-S01":<DoctorAppointments/>,"M02-S03":<DoctorAppointments initialSub={1}/>,
  "M02-S04":<DoctorFollowUps/>,"M16-S05":<DoctorFollowUps/>,"M04-S06":<DoctorFollowUps initialSub={1}/>,"M04-S07":<DoctorFollowUps initialSub={2}/>,
  "M04-S02":<DoctorInpatients/>,"M04-S04":<DoctorInpatients initialTab="beds"/>,"M04-S03":<DoctorInpatients initialSub={3}/>,"M04-S05":<DoctorInpatients initialSub={4}/>,
  "M01-S01":<DoctorPatients/>,"M16-S01":<DoctorReferralsPage/>,
  "G-S04":<DoctorWorkday/>,"M37-S01":<DoctorNotifications/>,"M37-S02":<DoctorNotifications/>,"M37-S03":<DoctorMessages/>,"G-S05":<DoctorAllWorkflows/>,
  "M10-S03":<DoctorTasks/>,"M10-S02":<DoctorTasks/>,"M10-S05":<DoctorTasks/>,
  "M24-S03":<DoctorTeam/>,"M24-S01":<DoctorTeam initialTab="all"/>,"M24-S04":<DoctorTeam initialTab="cover"/>,
  "M28-S04":<DoctorReports/>,"M28-S05":<DoctorReports/>,
  "M10-S04":<DoctorHandover/>,"M16-S04":<DoctorHandover/>,
  "M40-S02":<DoctorIncidents/>,"G-S11":<DoctorHelp/>,"M22-S03":<DepartmentStockRequests/>,
 };
 // ---- NURSE TOTAL REPLACEMENT (3-nurse.html, 13 Dec 2026): begin ----
 // A nurse's triage is the drawn triage only: the queue and the triage card on one page, for the queue (M03-S01) and the assessment (M03-S03).
 // TriageQueueWorkspace and TriageAssessmentWorkspace stay for the other roles; nothing is deleted.
 // A nurse reaches only the screens of the drawn nurse menu (role-nav.json drawn.R06) and the drawn Help, Not found and profile pages;
 // any other screen is not reachable for this role (owner, 13 Dec 2026: total replacement). The server checks every read and write anyway.
 if(nurse){
  if(!nurseScreens(roleNav).has(screenId))redirect("/workforce?refused=1");
 }
 if(nurse&&(screenId==="M03-S01"||screenId==="M03-S03"))return <NurseTriage/>;
 // Nurse Tasks and Handover (M10-S02..S05): the drawn pages alone, without the old task panel, care-plan forms, review queue or task rules.
 if(nurse&&screen.module==="M10"&&screenId!=="M10-S01")return <NursingWorkbench screen={screenId as NursingScreen} drawnOnly/>;
 // ---- NURSE TOTAL REPLACEMENT: end ----
 // Receptionist (R08, 4-reception.html): the bell opens the drawn Notifications page alone; her drawing replaces the old notification screen.
 // Receptionist and nurse notifications open the same drawn page through the universal intercept above.
  // (The nurse case that stood here is covered by the intercept.)
  // (see above)
 const doctorScreen=physician?doctorDrawn[screenId]:undefined;
 if(doctorScreen)return doctorScreen;
 // end doctor-total-replacement block
 // ---- NURSE TOTAL REPLACEMENT (3-nurse.html, 13 Dec 2026): begin ----
 // Nurse "Patients": the drawn patient search only (owner, 13 Dec 2026: the old identity screen is no longer a second tab for the nurse).
 if(nurse&&screenId==="M01-S01")return <DoctorPatientsPage role="nurse"/>;
 // ---- NURSE TOTAL REPLACEMENT: end ----
 // <total-nurse-2> begin: the nurse's other drawn pages only (owner, 13 Dec 2026: total replacement, nothing undrawn shown).
 // Patients, second tab: the drawn identity profile (PatientIdentityPanel stays for other roles).
 if(nurse&&screenId==="M01-S03")return <NurseIdentityProfile/>;
 // Clinical documents: the drawn page alone; the document records, content, signing and archive workbenches stay for document staff.
 if(nurse&&(screenId==="M31-S04"||screenId==="M31-S05"||screenId==="M31-S06"))return <ClinicalDocuments role="nurse"/>;
 // Stock requests: the drawn department request page (the stores workbench stays for the stock office).
 if(nurse&&screenId==="M22-S03")return <NurseStockRequests/>;
 // <total-nurse-2> end
 // <total-nurse-3> begin: the nurse's drawn pages only (owner, 13 Dec 2026: total replacement, nothing undrawn shown).
 // Vital signs > Record (M06-S01): the drawn Record vital signs form for the patient handed over; ObservationCapture stays for other roles.
 if(nurse&&screenId==="M06-S01")return <NurseVitalsRecordRoute/>;
 // Doctor's orders (M08-S05) and Samples (M11-S03): the drawn pages; MedicationWorkbench stays for the other roles, and Samples is the drawn laboratory page.
 if(nurse&&screenId==="M08-S05")return <NurseDoctorOrders/>;
 if(nurse&&screenId==="M11-S03")return <NurseSamples/>;
 // Triage queue > Triage again (M03-S04): the drawn repeat triage card on the drawn queue; the old reassessment tabs stay for other roles.
 if(nurse&&screenId==="M03-S04")return <NurseTriage again/>;
 // <total-nurse-med> Medication round (M09-S01..S05): the drawn round alone; DoseAdministrationWorkbench stays for other roles.
 if(nurse&&screen.module==="M09")return <NurseMedicationRound/>;
 // </total-nurse-med>
 // <total-nurse-3> end
 // "Requests from the pharmacy" shares the address of the access requests; the pharmacy service decides who reads and who answers.
 if(screenId==="M33-S02"&&(searchParams?await searchParams:{}).view===PHARMACY_VIEW)return <PharmacyRequestsPage/>;
 const context:ScreenContext={screen,screenId,searchParams,shellState,nurse,physician};
 // Administration and IT (drawing 15): the drawn page for the five jobs of that drawing, with the old screen kept under it (none of the registers
 // writes through the drawn forms yet, and ten of them have no list to read). The M33 screens do the same inside M33Workstation; Notifications (M37-S01/S02) took the shared drawn page above.
 const asked=searchParams?(await searchParams).view:undefined,askedPage=pageFor(screenId,typeof asked==="string"?asked:null);
 const adminProfile=!nurse&&!physician&&!screenId.startsWith("M33-")&&ADMIN_IT_SCREEN_IDS.includes(screenId)?adminItProfile(shellState.roleProfile)??directorRegister(shellState.roleProfile,askedPage):null;
 if(adminProfile){
  const page=askedPage;
  const classicNode=await renderClassic(context);
  const role=roleForProfile(adminProfile,page);
  // Settings: the drawn sections, then every other hospital setting on the same page.
  if(page==="settings")return role&&canOpen(role,page)?<HospitalSettings role={role}>{classicNode}</HospitalSettings>:classicNode;
  if(page&&role&&canOpen(role,page))return <AdminItWithClassic screenId={screenId} profile={adminProfile} user={shellState.user} job={jobTitle(shellState.roleProfile)} classic={screenId==="G-S04"||screenId==="G-S11"?undefined:classicNode}/>;
  return classicNode;
 }
 // 2-doctor.html (17 Dec): inside a consultations extra screen, "Back to consultations" and one dropdown of the others.
 if(physician&&screenId!=="M05-S01"&&CONSULTATION_SCREENS.includes(screenId))return <><ConsultationJump current={screenId}/>{await renderClassic(context)}</>;
 return renderClassic(context);
}

/** The screens as they were before the drawn administration and IT pages, plus the drawn pages that still keep their old screen under them. */
async function renderClassic({screen,screenId,searchParams,shellState,nurse,physician}:ScreenContext):Promise<ReactNode>{
 // Use the already registered canonical 261 URLs. No duplicate application screens.
 const drawnRecords=recordsDrawn[screenId];
 if(drawnRecords){
  const old=screen.module==="M02"?<SchedulingWorkbench screen={screenId as SchedulingScreen}/>:<RegistryWorkbench screen={screenId as RegistryScreen}/>;
  const asked:Record<string,string|string[]|undefined>=searchParams?await searchParams:{},home=screenPath(screenId);
  // A link that brings a patient (?patientId=) is meant for the earlier form, which reads it.
  if(asked.view==="detailed"||asked.patientId)return <DrawnWithDetailed backHref={home}>{old}</DrawnWithDetailed>;
  return <DrawnWithDetailed detailedHref={detailedPath(screenId)}><RecordsScreen screen={drawnRecords}/></DrawnWithDetailed>;
 }
 const diet=nutritionDrawn[screenId];
 if(diet){
  const Old=diet.Old,asked:Record<string,string|string[]|undefined>=searchParams?await searchParams:{},home=screenPath(screenId);
  // A link that brings a patient (?patient=) is meant for the earlier form, which reads it.
  if(asked.view==="detailed"||asked.patient)return <DrawnWithDetailed backHref={home}><Old/></DrawnWithDetailed>;
  return <DrawnWithDetailed detailedHref={home+"?view=detailed"}><SupportClinicsScreen screen={diet.page}/></DrawnWithDetailed>;
 }
 if(screen.module==="M02")return <SchedulingWorkbench screen={screenId as SchedulingScreen}/>;
 if(screen.module==="M16")return <ReferralWorkbench screen={screenId as ReferralScreen}/>;
 // M18-S07 proxy access management: staff-side and fail-closed; no patient authentication is built (needs the P03 patient identity contract).
 if(screenId==="M18-S07")return <ProxyAccessWorkbench/>;
 // M18 patient screens: the patient session decides access; a staff session gets the same refusal as /portal/patient.
 if(screen.module==="M18")return <PatientPortalGate locale={await requestLanguage()} initial={screenId.slice(4) as PatientScreen}/>;
 // M14 surgery (Issue #71 review pending): mounted on its canonical routes; authorization and every clinical gate stay server-side.
 // A job account (JOB-SURGEON) works as the designed profile it is drawn as (R20). Without this step the page did not know the surgeon, and the booking left the name empty.
 if(screen.module==="M14")return <M14Workbench screen={screenId as M14ScreenId} viewerRole={theatreViewerRole(dashboardProfile(shellState.roleProfile))}/>;
 // M15, M17, M19, M20 and M36 (Issue #71): mounted on their canonical routes; each BFF answers 503 module_not_authorized until the flag and reference exist.
 if(screen.module==="M15")return <BloodBankWorkbench screen={screenId as BloodBankScreen}/>;
 if(specialtyScreens.has(screenId))return <SpecialtyWorkbench screen={screenId as SpecialtyScreen}/>;
 if(screen.module==="M19"){
  const rawTab=searchParams?(await searchParams).tab:undefined;
  const qTab=Array.isArray(rawTab)?rawTab[0]:rawTab;
  const m19Initial=(screenId==="M19-S01"&&(qTab==="folios"||qTab==="ledger"||qTab==="verify"||qTab==="setup"))?qTab:(screenId==="M19-S08"?"setup":screenId.slice(4) as BillingTab);
  return <BillingWorkbench initial={m19Initial}/>;
 }
 // Insurance is three drawn pages: cover and permission (S01 to S03), claims (S04 to S06), insurers and rules (S07).
 if(screen.module==="M20")return <DrawnInsurance page={screenId==="M20-S07"?"insurers":["M20-S01","M20-S02","M20-S03"].includes(screenId)?"cover":"claims"}/>;
 if(screen.module==="M36")return <M36Workbench screen={screenId as DeviceScreen}/>;
 // M17 package screens (Issue #71 review pending): the M17 gate stays in the BFF and the service; no protocol content is built in.
 const specialtyPackage=packageScreen(screenId);
 if(specialtyPackage)return <SpecialtyPackageScreen screen={specialtyPackage}/>;
 // M01 identity lifecycle and M04 bed authority: live, authenticated BFF screens (no scope from the browser).
 if(registryScreens.has(screenId))return <RegistryWorkbench screen={screenId as RegistryScreen}/>;
 if(bedScreens.has(screenId))return <BedBoard screen={screenId as BedScreen}/>;
 // A doctor's encounter worklist opens on My patients (and Patients to attend, ?list=needs from the home's "View all"); others keep the worklist alone.
 // doctor-total-replacement: a doctor gets the drawn Encounter worklist screen above; everyone else keeps the worklist.
 if(screenId==="M04-S01")return <EncounterWorklist/>;
 if(screenId==="M04-S03")return <AdmissionWorkbench/>;
 if(screenId==="M04-S06")return <DischargePlanningWorkbench/>;
 if(screenId==="M04-S07")return <DischargeAuthorityWorkbench/>;
 // Ward round (drawings ward.js and ward2.js): one screen for the nurse and the doctor; a doctor's menu gets the doctor's review. Every read re-authorises.
 if(screenId==="M04-S08")return <><WardRoundPage role={wardRoundRole(dashboardProfile(shellState.roleProfile))}/></>;
 // M11 laboratory (GATED BUILD, Issue #71): fail-closed through /api/lab/proxy until enabled and authorised.
 // A doctor opening the Results inbox from the menu (M11-S08) sees the drawn inbox first; a result handed over by a row or an alert opens the screen itself.
 if(physician&&screenId==="M11-S08")return <DrawnFirst drawn={<ResultsInbox/>} existing={<LabViewerScope viewer={labViewer(dashboardProfile(shellState.roleProfile),shellState.statuses)}><LabDrawnScreen page="results"/></LabViewerScope>}
  drawnLabel={{en:"Results inbox",fr:"Boîte des résultats"}} existingLabel={{en:screenLabel("M11-S08","en"),fr:screenLabel("M11-S08","fr")}}/>;
 // Every role opens the drawn laboratory pages; the laboratory itself (R15) was answered above. The menu address ?view=settings is the test catalog,
 // where tests, ranges, limits, reasons and the timer are proposed and approved.
 if(screen.module==="M11"){
  if((searchParams?await searchParams:{})["view"]==="settings")redirect(LAB_PAGE_ROUTES.catalog);
  return <LabViewerScope viewer={labViewer(dashboardProfile(shellState.roleProfile),shellState.statuses)}><LabDrawnScreen key={screenId} page={labStepPage(screenId)??"samples"} start={screenId==="M11-S02"?"register":undefined}/></LabViewerScope>;
 }
 if(screenId==="M05-S03")return <DiagnosisWorkbench/>;
 // M13 pharmacy (GATED BUILD, Issue #71): the BFF answers 503 module_not_authorized until the flag and authorization reference exist.
 if(screen.module==="M13")return <PharmacyWorkbench screen={screenId as PharmacyScreen} records={shellState.pharmacyRecords===true} approves={shellState.pharmacyAccounts===true}/>;
 // M10 nursing (GATED BUILD, Issue #71): extends the existing canonical routes; the BFF and backend refuse until explicitly authorized.
 // "Nurse assignments" of the wards menu opens M10-S01: who looks after whom and the load per nurse stand first, for whoever may read them.
 if(screenId==="M10-S01")return <>{!nurse&&<WardNurses/>}<NursingWorkbench screen="M10-S01"/></>;
 if(screen.module==="M10")return <NursingWorkbench screen={screenId as NursingScreen}/>;
 // M07 allergies: GATED BUILD (Issue #71) - the BFF answers 503 module_not_authorized until explicitly enabled and authorized.
 if(screen.module==="M07")return screenId==="M07-S05"?<TabbedScreenStack tabs={[
  {id:"allergy",labelEn:"Allergies",labelFr:"Allergies",content:<AllergyWorkbench screen="M07-S05"/>},
  {id:"config",labelEn:"Safety rules",labelFr:"Règles de sécurité",content:<GovernedConfigPanel mode="safety"/>},
 ]}/>:<AllergyWorkbench screen={screenId as AllergyScreen}/>;
 // M08 medication: GATED BUILD (Issue #71) - the BFF answers 503 module_not_authorized until explicitly enabled and authorized.
 // A doctor opening Orders & prescriptions from the menu (M08-S01) sees the drawn order list first; an order handed over opens the screen itself.
 if(physician&&screenId==="M08-S01")return <DrawnFirst drawn={<OrdersPage/>} existing={<MedicationWorkbench screen="M08-S01"/>}
  drawnLabel={{en:"Orders & prescriptions",fr:"Ordonnances et prescriptions"}} existingLabel={{en:screenLabel("M08-S01","en"),fr:screenLabel("M08-S01","fr")}}/>;
 if(screen.module==="M08")return <MedicationWorkbench screen={screenId as MedicationScreen}/>;
 // M09 medication administration: GATED BUILD (Issue #71) - the BFF answers 503 module_not_authorized until explicitly enabled and authorized.
 if(screen.module==="M09")return screenId==="M09-S05"?<TabbedScreenStack tabs={[
  {id:"mar",labelEn:"Medication administration",labelFr:"Administration des médicaments",content:<DoseAdministrationWorkbench screen="M09-S05"/>},
  {id:"policy",labelEn:"Administration rules",labelFr:"Règles d’administration",content:<GovernedConfigPanel mode="policy"/>},
 ]}/>:<DoseAdministrationWorkbench screen={screenId as DoseAdministrationScreen}/>;
 if(screenId==="M03-S02")return <EmergencyIntakeWorkbench/>;
 if(screenId==="M06-S01")return <ObservationCapture/>;
 if(noteScreens.has(screenId))return <NoteWorkbench screen={screenId as NoteScreen}/>;
 // M12 imaging (GATED BUILD, Issue #71): dark by default; the BFF answers 503 module_not_authorized until the flag and authorization reference exist.
 if(screen.module==="M12")return <ImagingWorkbench screen={screenId as ImagingScreen}/>;
 if(screen.module==="M35")return <IntegrationWorkbench screen={screenId as IntegrationScreen}/>;
 // Older independent backend modules now reuse their original components through one canonical screen.
 const ordinary=sourceScreenComponents[screenId as keyof typeof sourceScreenComponents];
 if(ordinary){const ExistingScreen=ordinary;return <ExistingScreen/>;}
 if(screenId==="M28-S02")return <Analytics domain="CLINICAL"/>;
 if(screenId==="M28-S03")return <Analytics domain="FINANCIAL"/>;
 if(screen.module==="M33"){
  const view=searchParams?(await searchParams).view:undefined;
  return <M33Workstation screen={screenId} profile={adminItProfile(shellState.roleProfile)??directorRegister(shellState.roleProfile,pageFor(screenId,typeof view==="string"?view:null))}/>;
 }
 if(screen.module==="M32")return <PrivacyWorkbench screen={screenId as PrivacyScreen}/>;
 if(screen.module==="M34")return <AuditWorkbench screen={screenId as AuditScreen}/>;
 // M37: templates and consent, failures and escalation (the inbox and one notification are answered above) through the allow-listed operations proxy.
 if(screen.module==="M37")return <NotificationWorkbench screen={screenId as NotificationScreen}/>;
 const operationsModule=opsCatalog.modules.find(x=>x.id===screen.module);
 const opsScreen=operationsModule?.screens.find(x=>x.id===screenId);
 if(operationsModule&&opsScreen){
  // M31-S02/S03: template designer and desktop/mobile/print preview; digests and storage references are server-derived.
  if(screenId==="M31-S02")return <TemplateDesigner name={opsScreen.name} nameFr={opsScreen.nameFr}/>;
  if(screenId==="M31-S03")return <TemplatePreview name={opsScreen.name} nameFr={opsScreen.nameFr}/>;
  // M31-S06: archive and authorized print of the stored signed rendition (server-authorized, recorded with the release).
  if(screenId==="M31-S06")return <DocumentArchive name={opsScreen.name} nameFr={opsScreen.nameFr}/>;
  // M29-S01/S04 are dedicated hierarchy and dependency-impact screens on the canonical routes.
  if(screenId==="M29-S01")return <M29Hierarchy name={opsScreen.name} nameFr={opsScreen.nameFr}/>;
  if(screenId==="M29-S04")return <M29ImpactScreen name={opsScreen.name} nameFr={opsScreen.nameFr}/>;
  const workbench=<OperationsWorkbench
   moduleId={operationsModule.id} screenId={opsScreen.id}
   name={opsScreen.name} nameFr={opsScreen.nameFr}
   action={opsScreen.primaryAction} inputGroups={opsScreen.dataInputGroups}>{operationsModule.id==="M25"&&<TransportBoardPanel screenId={opsScreen.id}/>}</OperationsWorkbench>;
  // M31-S04: first the patient's clinical documents (notes of every visit, read from clinical-core); M31 document records carry no
  // patient, so the record workbench alone never showed a clinician any document. The workbench and content panel stay for document staff.
  // The doctor: the drawn page alone; the other sections stand in its More button.
  if(screenId==="M31-S04"&&physician)return <DoctorDocuments sections={[
   {id:"records",labelEn:"Document records",labelFr:"Registre des documents",content:workbench},
   {id:"content",labelEn:"Document content",labelFr:"Contenu du document",content:<DocumentContentPanel/>},
   ...(shellState.statuses.M05==="available"||shellState.statuses.M05==="check"?[{id:"notes",labelEn:"Notes to sign",labelFr:"Notes à signer",content:<DoctorWorklists state={shellState} only="notes"/>}]:[]),
  ]}/>;
  if(screenId==="M31-S04")return <TabbedScreenStack tabs={[
   {id:"patient",labelEn:"Patient documents",labelFr:"Documents du patient",content:<ClinicalDocuments role={nurse?"nurse":undefined}/>},
   {id:"records",labelEn:"Document records",labelFr:"Registre des documents",content:workbench},
   {id:"content",labelEn:"Document content",labelFr:"Contenu du document",content:<DocumentContentPanel/>},
  ]}/>;
  // M31-S05: the workbench keeps the record and its evidence; signing and amending use the stored document only.
  if(screenId==="M31-S05")return <TabbedScreenStack tabs={[
   {id:"records",labelEn:"Waiting for signature",labelFr:"En attente de signature",content:workbench},
   {id:"signing",labelEn:"Sign or amend",labelFr:"Signer ou modifier",content:<DocumentSigningPanel/>},
  ]}/>;
  // M23 only: read-only preventive-maintenance views on the existing M23-S01/S03/S05 screens (no new route).
  // M25 only: read-only dispatch board / trip timeline on the existing M25-S01/S03/S04/S05 screens (no new route).
  if(operationsModule.id==="M25")return <TransportRegisterScreen screenId={screenId}><div className={transportStyles.workspace}>{workbench}</div></TransportRegisterScreen>;
  return operationsModule.id==="M23"?<TabbedScreenStack tabs={[
   {id:"ops",labelEn:"Equipment and work orders",labelFr:"Équipements et ordres de travail",content:workbench},
   {id:"pm",labelEn:"Preventive maintenance and inspections",labelFr:"Maintenance préventive et inspections",content:<MaintenancePanel screenId={opsScreen.id}/>},
  ]}/>:workbench;
 }
 if(screen.module==="M27"){
  const mortuary=mortuaryCatalog.screens.find(x=>x.id===screenId);
  if(mortuary)return <MortuaryWorkbench screenId={mortuary.id} name={mortuary.name}
    nameFr={mortuary.nameFr} primaryAction={mortuary.primaryAction}/>;
 }

 // SYNQ-OPS-001 source-integrated slices only. Never mutate clinical
 // acceptance or invent missing emergency / patient-registration APIs.
 if(screenId==="G-S07"){
  const jar=await cookies();
  return <SharedOps001Workspace screenId={screenId} sessions={{
   staff:jar.has(STAFF_TICKET_COOKIE),operations:jar.has(OPS_COOKIE.token)
  }}/>;
 }
 if(ops001.has(screenId))
  return <SharedOps001Workspace screenId={screenId as Ops001Screen}/>;

 // Preserve the real, independently tested subset rather than replacing it with a generic renderer.
 if(operational.has(screenId)){
  // M06 governance panels coexist with the existing read workspace.
  // A tab set has one page title above the tabs: the same words as the sidebar label.
  if(screenId==="M06-S02")return <><ScreenHeading screenId={screenId}/><TabbedScreenStack tabs={[
   {id:"trends",labelEn:"Measurements",labelFr:"Mesures",content:<LongitudinalReadWorkspace screenId="M06-S02"/>},
   {id:"alerts",labelEn:"Alerts",labelFr:"Alertes",content:<AlertWorklist/>},
   {id:"quarantine",labelEn:"Held for review",labelFr:"En attente de revue",content:<QuarantineQueue/>},
  ]}/></>;
  if(screenId==="M06-S03")return <><ScreenHeading screenId={screenId}/><TabbedScreenStack tabs={[
   {id:"workspace",labelEn:"Measurements",labelFr:"Mesures",content:<ObservationWorkspace screenId="M06-S03"/>},
   {id:"policy",labelEn:"Alert rules",labelFr:"Règles d’alerte",content:<PolicyReview/>},
   {id:"settings",labelEn:"Alert settings",labelFr:"Paramètres d’alerte",content:<FacilityAlertSettings/>},
  ]}/></>;
  if(screenId==="M06-S05")return <ObservationWorkspace screenId="M06-S05"/>;
  if(screenId==="M04-S02")return <EncounterOverview/>;
  // The clinical workspace is the same consultation workspace: a patient opened from the queue lands on the chart, not on a picker.
  if(screenId==="M05-S01")return <EncounterOverview screen="M05-S01"/>;
  if(screenId==="M06-S04")return <LongitudinalReadWorkspace screenId="M06-S04"/>;
  if(screenId==="G-S06")return <StaffPreferences/>;
  if(screenId==="M03-S01")return <TriageQueueWorkspace/>;
  // One press "Triage": the form of the patient in the address. The full screen stays behind ?details=1.
  if(screenId==="M03-S03"&&(await searchParams)?.details!=="1")return <TriageCard/>;
  if(screenId==="M03-S03")return <TriageAssessmentWorkspace/>;
  if(screenId==="M03-S04")return <><ScreenHeading screenId={screenId}/><TabbedScreenStack tabs={[
   {id:"review",labelEn:"Case timeline",labelFr:"Chronologie du dossier",content:<TriageReassessmentReview/>},
   {id:"commands",labelEn:"Reassess and escalate",labelFr:"Réévaluer et escalader",content:<TriageCommandPanel screen="M03-S04"/>},
  ]}/></>;
  if(screenId==="M03-S05")return <TriageCommandPanel screen="M03-S05"/>;
  if(screenId==="G-S11")return <HelpAndSafeNavigation mode="help" role={nurse?"nurse":undefined}/>;
  if(screenId==="G-S12")return <HelpAndSafeNavigation mode="notFound"/>;
  if(screenId==="M01-S01"||screenId==="M01-S03")return <PatientIdentityPanel screen={screenId}/>;
  if(screenId==="G-S03"||screenId==="G-S10")return <ClinicalReadWorkspace screenId={screenId}/>;
 }
 // Everything else is a function this hospital has not switched on: no form, no record and no action is shown.
 return <UnintegratedScreen screen={screen}/>;
}
