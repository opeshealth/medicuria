import {printablePath,documentPath} from "../../../../lib/app-shell/public-page-routes.mjs";
import {cookies} from "next/headers";
import {OPS_COOKIE} from "../../../../lib/operations-auth";
import {STAFF_TICKET_COOKIE} from "../../../../lib/opaque-staff-session.mjs";
import {notFound,redirect} from "next/navigation";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../../../lib/app-shell/request-language";
import {TabbedScreenStack} from "../../../../components/app-shell/TabbedScreenStack";
import ClinicalReadWorkspace from "../ClinicalReadWorkspace";
import type {LiveScreenId} from "../ClinicalReadWorkspace";
import StaffPreferences from "../StaffPreferences";
import TriageQueueWorkspace from "../TriageQueueWorkspace";
import TriageReassessmentReview from "../TriageReassessmentReview";
import LongitudinalReadWorkspace from "../LongitudinalReadWorkspace";
import type {LongitudinalScreenId} from "../LongitudinalReadWorkspace";
import HelpAndSafeNavigation from "../HelpAndSafeNavigation";
import UnintegratedScreen from "../UnintegratedScreen";
import SharedOps001Workspace from "../SharedOps001Workspace";
import type {Ops001Screen} from "../SharedOps001Workspace";
import type {CanonicalRouteSpec,ExtendedSpec,FlowPath,DocumentLink} from "../UnintegratedScreen";
import canonical from "../../../../../../registers/canonical-screens.json";
import specials from "../../../../../../registers/ui-specific-252-prototype-contracts.json";
import flows from "../../../../../../registers/ui-cross-module-workflow-14.json";
import documents from "../../../../../../registers/hospital-document-template-catalog-v1.json";
import implementation from "../../../../../../registers/operational-screen-progress-v0.1.json";
import {DOCUMENT_CATALOG} from "../../../ui/printables/registry";
import {screenLabel,moduleLabel} from "../../../../lib/app-shell/workforce-routes.mjs";
import {NotificationWorkbench,type Screen as NotificationScreen} from "../../../../components/notifications/NotificationWorkbench";
import {SchedulingWorkbench,type Screen as SchedulingScreen} from "../../../../components/scheduling/SchedulingWorkbench";
import {ReferralWorkbench,type Screen as ReferralScreen} from "../../../../components/referrals/ReferralWorkbench";
import {PatientPortalGate} from "../../../../components/m18/PatientPortalGate";
import type {Screen as PatientScreen} from "../../../../components/m18/PatientPortal";
import {GovernedConfigPanel} from "../../../../components/clinical/GovernedConfigPanel";
import {ProxyAccessWorkbench} from "../../../../components/m18/ProxyAccessWorkbench";
import {M14Workbench} from "../../../../components/m14/M14Workbench";
import {SpecialtyPackageScreen} from "../../../../components/specialty/SpecialtyPackageScreen";
import {packageScreen} from "../../../../lib/specialty/package-screens";
import type {ScreenId as M14ScreenId} from "../../../../lib/m14/m14";
import {InsuranceWorkbench,type Screen as InsuranceScreen} from "../../../../components/insurance/InsuranceWorkbench";
import {BloodBankWorkbench} from "../../../../components/m15/BloodBankWorkbench";
import type {Screen as BloodBankScreen} from "../../../../lib/m15/screens";
import {SpecialtyWorkbench,type Screen as SpecialtyScreen} from "../../../../components/specialty/SpecialtyWorkbench";
import {BillingWorkbench,type Tab as BillingTab} from "../../../../components/m19/BillingWorkbench";
import {M36Workbench} from "../../../../components/m36/M36Workbench";
import type {Screen as DeviceScreen} from "../../../../lib/m36/screens";
import {RegistryWorkbench,type Screen as RegistryScreen} from "../../../../components/registry/RegistryWorkbench";
import {PatientIdentityPanel} from "../../../../components/registry/PatientIdentityPanel";
import {BedBoard,type Screen as BedScreen} from "../../../../components/beds/BedBoard";
import {EncounterOverview} from "../../../../components/encounters/EncounterOverview";
import {EncounterWorklist} from "../../../../components/encounters/EncounterWorklist";
import {AdmissionWorkbench,DischargeAuthorityWorkbench,DischargePlanningWorkbench,EncounterStatePanel} from "../../../../components/encounters/EncounterCommands";
import {DiagnosisWorkbench} from "../../../../components/diagnoses/DiagnosisWorkbench";
import {LabWorkbench,type Screen as LabScreen} from "../../../../components/lab/LabWorkbench";
import {PharmacyWorkbench,type Screen as PharmacyScreen} from "../../../../components/pharmacy/PharmacyWorkbench";
import {NursingWorkbench,type Screen as NursingScreen} from "../../../../components/nursing/NursingWorkbench";
import {ImagingWorkbench,type Screen as ImagingScreen} from "../../../../components/imaging/ImagingWorkbench";
import {AllergyWorkbench,type AllergyScreen} from "../../../../components/allergies/AllergyWorkbench";
import {MedicationWorkbench,type MedicationScreen} from "../../../../components/medication/MedicationWorkbench";
import {DoseAdministrationWorkbench,type DoseAdministrationScreen} from "../../../../components/dose-administration/DoseAdministrationWorkbench";
import {EmergencyIntakeWorkbench} from "../../../../components/triage/EmergencyIntakeWorkbench";
import {TriageCommandPanel} from "../../../../components/triage/TriageCommandPanel";
import {TriageAssessmentWorkspace} from "../../../../components/triage/TriageAssessmentWorkspace";
import NoteWorkbench from "../../../../components/notes/NoteWorkbench";
import ObservationCapture from "../../../../components/observations/ObservationCapture";
import {AlertWorklist,FacilityAlertSettings,PolicyReview,QuarantineQueue} from "../../../../components/observations/ObservationGovernance";
import ObservationWorkspace from "../../../../components/observations/ObservationWorkspace";
import type {NoteScreen} from "../../../../components/notes/NoteWorkbench";
import {IntegrationWorkbench,type Screen as IntegrationScreen} from "../../../../components/integrations/IntegrationWorkbench";
import opsCatalog from "../../../../lib/operations-screen-catalog.json";
import mortuaryCatalog from "../../../../lib/mortuary-screen-catalog.json";
import {OperationsWorkbench} from "../../../../components/OperationsWorkbench";
import {TransportBoardPanel} from "../../../../components/transport/TransportBoardPanel";
import transportStyles from "../../../../components/transport/transport-workspace.module.css";
import {MaintenancePanel} from "../../../../components/maintenance/MaintenancePanel";
import {MortuaryWorkbench} from "../../../../components/MortuaryWorkbench";
import {TemplateDesigner} from "../../../../components/m31/TemplateDesigner";
import {TemplatePreview} from "../../../../components/m31/TemplatePreview";
import {DocumentArchive} from "../../../../components/m31/DocumentArchive";
import {DocumentContentPanel} from "../../../../components/m31/DocumentContentPanel";
import {DocumentSigningPanel} from "../../../../components/m31/DocumentSigningPanel";
import {M29Hierarchy} from "../../../../components/m29/M29Hierarchy";
import {M29ImpactScreen} from "../../../../components/m29/M29Impact";
import {PrivacyWorkbench,type Screen as PrivacyScreen} from "../../../../components/privacy/PrivacyWorkbench";
import {AuditWorkbench,type Screen as AuditScreen} from "../../../../components/audit/AuditWorkbench";
import {Directory} from "../../../../components/hr/Directory";
import {Employment} from "../../../../components/hr/Employment";
import {Roster} from "../../../../components/hr/Roster";
import {Attendance} from "../../../../components/hr/Attendance";
import {Preparation} from "../../../../components/hr/Preparation";
import {Approval} from "../../../../components/hr/Approval";
import {Worklist} from "../../../../components/nutrition/Worklist";
import {Orders} from "../../../../components/nutrition/Orders";
import {Production} from "../../../../components/nutrition/Production";
import {Delivery} from "../../../../components/nutrition/Delivery";
import Dashboard from "../../../../components/analytics/Dashboard";
import Analytics from "../../../../components/analytics/Analytics";
import Reports from "../../../../components/analytics/Reports";
import Exports from "../../../../components/analytics/Exports";
import {Terminology} from "../../../../components/content/Terminology";
import {Formulary} from "../../../../components/content/Formulary";
import {Packages} from "../../../../components/content/Packages";
import {Approvals} from "../../../../components/content/Approvals";
import {Activation} from "../../../../components/content/Activation";

/** Screen routing is part of the real application, not an image catalogue.
 * An HTTP 200 is only route coverage; domain writes remain OFF unless explicitly integrated.
 */
export const dynamic="force-dynamic";
const allScreens=canonical.screen_register as CanonicalRouteSpec[];
const operational=new Set(implementation.rows.map(x=>x.id));
const ops001=new Set(["G-S01","G-S02","G-S04","G-S05","G-S07","G-S08","G-S09","M01-S02"]);
const specialtyScreens=new Set(["M17-S01","M17-S02","M17-S03","M17-S04"]);
const registryScreens=new Set(["M01-S02","M01-S04","M01-S05","M01-S06"]);
const bedScreens=new Set(["M04-S04","M04-S05"]);
const noteScreens=new Set(["M05-S02","M05-S04","M05-S05"]);
const longitudinal=new Set(["M04-S02","M05-S01","M05-S04","M05-S05","M06-S02","M06-S03","M06-S04","M06-S05"]);

import StatusBoard from "../../../../components/offline/StatusBoard";
import Queue from "../../../../components/offline/Queue";
import Conflicts from "../../../../components/offline/Conflicts";
import Transfers from "../../../../components/offline/Transfers";
import History from "../../../../components/offline/History";
import Fleet from "../../../../components/fleet/Fleet";
import Provisioning from "../../../../components/fleet/Provisioning";
import Qualification from "../../../../components/fleet/Qualification";
import Releases from "../../../../components/fleet/Releases";
import Migration from "../../../../components/fleet/Migration";
import Configuration from "../../../../components/fleet/Configuration";
import Health from "../../../../components/reliability/Health";
import Incidents from "../../../../components/reliability/Incidents";
import Backups from "../../../../components/reliability/Backups";
import Recovery from "../../../../components/reliability/Recovery";
import Validation from "../../../../components/reliability/Validation";
import Telemetry from "../../../../components/reliability/Telemetry";
import Posture from "../../../../components/reliability/Posture";
import {M33Workstation} from "../../../../components/m33/M33Workstation";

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
 "M26-S01":Worklist,"M26-S02":Orders,"M26-S03":Production,"M26-S04":Delivery,
 "M28-S01":Dashboard,"M28-S04":Reports,"M28-S05":Exports,
 "M30-S01":Terminology,"M30-S02":Formulary,"M30-S03":Packages,
 "M30-S04":Approvals,"M30-S05":Activation
};
const extendedScreens:Record<string,{module:string;Component:typeof Configuration}>={
 "M39-S06":{module:"M39",Component:Configuration},
 "M40-S07":{module:"M40",Component:Posture},
};
if(allScreens.length!==261||new Set(allScreens.map(s=>s.id)).size!==261)throw new Error("CANONICAL_SCREEN_REGISTER_MISMATCH");
export function generateStaticParams(){return allScreens.map(s=>({screenId:s.id}));}
export async function generateMetadata({params}:{params:Promise<{screenId:string}>}){
 const {screenId}=await params;const screen=allScreens.find(s=>s.id===screenId);
 const lang=await requestLanguage();
 return {title:screen||extendedScreens[screenId]?screenLabel(screenId,lang)+" · Medicuria":"Medicuria"};
}
export default async function OperationalScreen({params}:{params:Promise<{screenId:string}>}){
 const {screenId}=await params;
 const ext=extendedScreens[screenId];
 if(ext){
  const access=(await loadShellState()).statuses[ext.module];
  if(access==="role"||access==="off")redirect("/workforce");
  const Extended=ext.Component;
  return <Extended/>;
 }
 const screen=allScreens.find(s=>s.id===screenId);
 if(!screen)notFound();
 // A screen the signed-in role cannot open (or a switched-off module) is not shown at all: back to the person's own workspace.
 const access=(await loadShellState()).statuses[screen.module];
 if(access==="role"||access==="off")redirect("/workforce");
 // Use the already registered canonical 261 URLs. No duplicate application screens.
 if(screen.module==="M02")return <SchedulingWorkbench screen={screenId as SchedulingScreen}/>;
 if(screen.module==="M16")return <ReferralWorkbench screen={screenId as ReferralScreen}/>;
 // M18-S07 proxy access management: staff-side and fail-closed; no patient authentication is built (needs the P03 patient identity contract).
 if(screenId==="M18-S07")return <ProxyAccessWorkbench/>;
 // M18 patient screens: the patient session decides access; a staff session gets the same refusal as /portal/patient.
 if(screen.module==="M18")return <PatientPortalGate locale={await requestLanguage()} initial={screenId.slice(4) as PatientScreen}/>;
 // M14 surgery (Issue #71 review pending): mounted on its canonical routes; authorization and every clinical gate stay server-side.
 if(screen.module==="M14")return <M14Workbench screen={screenId as M14ScreenId}/>;
 // M15, M17, M19, M20 and M36 (Issue #71): mounted on their canonical routes; each BFF answers 503 module_not_authorized until the flag and reference exist.
 if(screen.module==="M15")return <BloodBankWorkbench screen={screenId as BloodBankScreen}/>;
 if(specialtyScreens.has(screenId))return <SpecialtyWorkbench screen={screenId as SpecialtyScreen}/>;
 if(screen.module==="M19")return <BillingWorkbench initial={screenId.slice(4) as BillingTab}/>;
 if(screen.module==="M20")return <InsuranceWorkbench screen={screenId as InsuranceScreen}/>;
 if(screen.module==="M36")return <M36Workbench screen={screenId as DeviceScreen}/>;
 // M17 package screens (Issue #71 review pending): the M17 gate stays in the BFF and the service; no protocol content is built in.
 const specialtyPackage=packageScreen(screenId);
 if(specialtyPackage)return <SpecialtyPackageScreen screen={specialtyPackage}/>;
 // M01 identity lifecycle and M04 bed authority: live, authenticated BFF screens (no scope from the browser).
 if(registryScreens.has(screenId))return <RegistryWorkbench screen={screenId as RegistryScreen}/>;
 if(bedScreens.has(screenId))return <BedBoard screen={screenId as BedScreen}/>;
 if(screenId==="M04-S01")return <EncounterWorklist/>;
 if(screenId==="M04-S03")return <AdmissionWorkbench/>;
 if(screenId==="M04-S06")return <DischargePlanningWorkbench/>;
 if(screenId==="M04-S07")return <DischargeAuthorityWorkbench/>;
 // M11 laboratory (GATED BUILD, Issue #71): fail-closed through /api/lab/proxy until enabled and authorised.
 if(screen.module==="M11")return <LabWorkbench screen={screenId as LabScreen}/>;
 if(screenId==="M05-S03")return <DiagnosisWorkbench/>;
 // M13 pharmacy (GATED BUILD, Issue #71): the BFF answers 503 module_not_authorized until the flag and authorization reference exist.
 if(screen.module==="M13")return <PharmacyWorkbench screen={screenId as PharmacyScreen}/>;
 // M10 nursing (GATED BUILD, Issue #71): extends the existing canonical routes; the BFF and backend refuse until explicitly authorized.
 if(screen.module==="M10")return <NursingWorkbench screen={screenId as NursingScreen}/>;
 // M07 allergies: GATED BUILD (Issue #71) - the BFF answers 503 module_not_authorized until explicitly enabled and authorized.
 if(screen.module==="M07")return screenId==="M07-S05"?<TabbedScreenStack tabs={[
  {id:"allergy",labelEn:"Safety & Allergy Review",labelFr:"Sécurité et allergies",content:<AllergyWorkbench screen="M07-S05"/>},
  {id:"config",labelEn:"Governed Safety Policy",labelFr:"Politique de sécurité gouvernée",content:<GovernedConfigPanel mode="safety"/>},
 ]}/>:<AllergyWorkbench screen={screenId as AllergyScreen}/>;
 // M08 medication: GATED BUILD (Issue #71) - the BFF answers 503 module_not_authorized until explicitly enabled and authorized.
 if(screen.module==="M08")return <MedicationWorkbench screen={screenId as MedicationScreen}/>;
 // M09 medication administration: GATED BUILD (Issue #71) - the BFF answers 503 module_not_authorized until explicitly enabled and authorized.
 if(screen.module==="M09")return screenId==="M09-S05"?<TabbedScreenStack tabs={[
  {id:"mar",labelEn:"Medication Administration",labelFr:"Administration médicamenteuse",content:<DoseAdministrationWorkbench screen="M09-S05"/>},
  {id:"policy",labelEn:"Governed MAR Policy",labelFr:"Politique MAR gouvernée",content:<GovernedConfigPanel mode="policy"/>},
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
 if(screen.module==="M33")return <M33Workstation screen={screenId}/>;
 if(screen.module==="M32")return <PrivacyWorkbench screen={screenId as PrivacyScreen}/>;
 if(screen.module==="M34")return <AuditWorkbench screen={screenId as AuditScreen}/>;
 // M37: live delivery inbox, detail/ack, templates and consent, failures and escalation through the allow-listed operations proxy.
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
  // M31-S04: the shared workbench creates the document; this panel stores the content that is later signed and printed.
  if(screenId==="M31-S04")return <TabbedScreenStack tabs={[
   {id:"records",labelEn:"Document Register",labelFr:"Registre des documents",content:workbench},
   {id:"content",labelEn:"Document Content Editor",labelFr:"Contenu du document",content:<DocumentContentPanel/>},
  ]}/>;
  // M31-S05: the workbench keeps the record and its evidence; signing and amending use the stored document only.
  if(screenId==="M31-S05")return <TabbedScreenStack tabs={[
   {id:"records",labelEn:"Signing Queue & Evidence",labelFr:"File de signature et preuves",content:workbench},
   {id:"signing",labelEn:"Sign & Amend Document",labelFr:"Signature et avenant",content:<DocumentSigningPanel/>},
  ]}/>;
  // M23 only: read-only preventive-maintenance views on the existing M23-S01/S03/S05 screens (no new route).
  // M25 only: read-only dispatch board / trip timeline on the existing M25-S01/S03/S04/S05 screens (no new route).
  if(operationsModule.id==="M25")return <div className={transportStyles.workspace}>{workbench}</div>;
  return operationsModule.id==="M23"?<TabbedScreenStack tabs={[
   {id:"ops",labelEn:"Asset & Work Order Operations",labelFr:"Équipements et ordres de travail",content:workbench},
   {id:"pm",labelEn:"Preventive Maintenance & Inspections",labelFr:"Maintenance préventive et inspections",content:<MaintenancePanel screenId={opsScreen.id}/>},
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
  if(screenId==="M06-S02")return <TabbedScreenStack tabs={[
   {id:"trends",labelEn:"Vitals & Trends",labelFr:"Constantes et tendances",content:<LongitudinalReadWorkspace screenId={screenId as LongitudinalScreenId}/>},
   {id:"alerts",labelEn:"Alert Worklist",labelFr:"File d’alertes",content:<AlertWorklist/>},
   {id:"quarantine",labelEn:"Quarantine Queue",labelFr:"File de quarantaine",content:<QuarantineQueue/>},
  ]}/>;
  if(screenId==="M06-S03")return <TabbedScreenStack tabs={[
   {id:"workspace",labelEn:"Observations Overview",labelFr:"Vue d’ensemble des constantes",content:<ObservationWorkspace screenId="M06-S03"/>},
   {id:"policy",labelEn:"Escalation Policy Review",labelFr:"Revue des politiques d’alerte",content:<PolicyReview/>},
   {id:"settings",labelEn:"Facility Alert Settings",labelFr:"Paramètres d’alerte établissement",content:<FacilityAlertSettings/>},
  ]}/>;
  if(screenId==="M06-S05")return <ObservationWorkspace screenId="M06-S05"/>;
  if(screenId==="M04-S02")return <EncounterOverview/>;
  if(longitudinal.has(screenId))return <LongitudinalReadWorkspace screenId={screenId as LongitudinalScreenId}/>;
  if(screenId==="G-S06")return <StaffPreferences/>;
  if(screenId==="M03-S01")return <TriageQueueWorkspace/>;
  if(screenId==="M03-S03")return <TriageAssessmentWorkspace/>;
  if(screenId==="M03-S04")return <TabbedScreenStack tabs={[
   {id:"review",labelEn:"Reassessment Review",labelFr:"Revue des réévaluations",content:<TriageReassessmentReview/>},
   {id:"commands",labelEn:"Triage Actions & Escalation",labelFr:"Actions et escalade triage",content:<TriageCommandPanel screen="M03-S04"/>},
  ]}/>;
  if(screenId==="M03-S05")return <TriageCommandPanel screen="M03-S05"/>;
  if(screenId==="G-S11")return <HelpAndSafeNavigation mode="help"/>;
  if(screenId==="G-S12")return <HelpAndSafeNavigation mode="notFound"/>;
  if(screenId==="M01-S01"||screenId==="M01-S03")return <><ClinicalReadWorkspace screenId={screenId as LiveScreenId}/><PatientIdentityPanel screen={screenId}/></>;
  return <ClinicalReadWorkspace screenId={screenId as LiveScreenId}/>;
 }
 // Do not map arbitrary UI prototypes to unreviewed API mutations.
 const specific=specials.remainingSpecialized.find(x=>x.id===screenId) as ExtendedSpec|undefined;
 const peers=allScreens.filter(x=>x.module===screen.module).map(x=>({id:x.id,name:x.name}));
 const flowPaths=flows.flows.filter(x=>x.ids.includes(screenId)).map(x=>({id:x.id,title:x.title,path:x.path,exceptionPath:x.exceptionPath})) as FlowPath[];
 const structured=DOCUMENT_CATALOG.filter(x=>x.module===screen.module).slice(0,6).map(x=>({id:x.id,title:x.en,href:printablePath(x.id)}));
 const pdf=documents.templates.filter(x=>x.module===screen.module).slice(0,6).map(x=>({id:x.id,title:x.title,href:documentPath(x.id)}));
 const related=[...structured,...pdf] satisfies DocumentLink[];
 return <UnintegratedScreen screen={screen} detail={specific}
  moduleName={moduleLabel(screen.module,await requestLanguage())}
  peers={peers} flowPaths={flowPaths} documents={related}/>;
}
