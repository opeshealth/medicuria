"use client";
/**
 * The imaging workspace as the owner drew it (8-imaging.html, radiology and echography, 13 December 2026): the role home (My work), the
 * eight queues, the schedule, new order, patients, studies, registers, reports, help and the equipment, money and records pages.
 *
 * Data only from the existing M12 service through the imaging BFF (the V509 worklists, critical alerts, settings and schedule grid),
 * and read-only money reads from M19 through its own BFF. Each order's drawn status is read from the service's own states; nothing is
 * decided here and every step is re-authorised by the service. The V509 steps (vetting, arrival, release, machines, QC, dose badges,
 * repeat log, stock, settings, approvals, audit) are forms on these pages; steps the service does not record (tariff
 * groups) say so plainly. No number is made up. M12 stays behind its gate (Issue #71): when it is not switched
 * on the page says so and reads nothing else.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {identityAge} from "../../lib/consultation/queue-row-words.mjs";
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import "../drawn/Dw8";
import Link from "next/link";
import {FirstDayLink} from "../facility-configuration/FirstDayLink";
import {Fragment,useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {Archive,TriangleAlert,BookOpen,Banknote,CalendarDays,CalendarPlus,ChartColumn,CheckCheck,CircleHelp,ClipboardCheck,DoorOpen,Droplet,Eye,FilePen,FilePlus,FileText,
 History,IdCard,Image as ImageIcon,Inbox,MessageSquare,Monitor,Phone,Play,Printer,Radiation,Repeat,RotateCcw,ScanLine,Search,Send,Settings,ShieldCheck,ShieldHalf,Signature,Tag,Users,Wrench,CircleAlert,CircleCheck,Minus,Plus} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {findingWords,type FindingLike} from "../../lib/imaging/finding-state.mjs";
import {heldAtArrival} from "../../lib/imaging/arrival-safety";
import {facilityClock,facilityCurrencyCode,facilityDayOf,facilityToday,showDate,showTime as hospitalTime,useFacilityProfile} from "../../lib/facility-profile";
import {canHandOver,holdsOlderReport,olderReportWords} from "../../lib/imaging/report-held";
import {adoptImagingSettings,imagingTime as showTime,useImagingSettings} from "../../lib/imaging/department-settings";
import {wordsLocale} from "../../lib/imaging/date-format";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {imaging,uuid} from "../../lib/imaging/client";
import {api as scheduling,serviceName,type Row as SchedulingRow} from "../../lib/scheduling/client";
import {recordPath} from "../record-detail/detail-routes.mjs";
import {recordNumber} from "../../lib/registry/patient-search";
import {usePatientIdentities,type PatientIdentity} from "../shared-pickers/pickers";
import {StateMessage} from "../dashboards/kit";
import {carry,lastOpenedRequest,takeCarried} from "../imaging/ImagingWorkbench";
import {useStaffNames,staffName} from "../notes/use-staff-names";
import {useHomeSeal} from "../../lib/nursing/home-seal";
import {ImagingShell} from "./ImagingShell";
import stageCss from "./imaging-drawn.module.css";
import {refusedWith,stateLabel} from "../../lib/clinical/server-message";
import {ReportBar,ReportFigures,ReportFilter,ReportTable,useReportPeriod} from "../reports/ReportParts";
import {inPeriod,totalRow,type Range,type ReportDoc} from "../reports/report-model";
import {ImagingPrintDoc,type PrintLine} from "./ImagingDrawnPrint";
import {PrintListLink} from "../print-lists/PrintListLink";
import {decimalsFor,toMinor} from "../../lib/billing-and-cashier/amount";
import {currencyNameNow} from "../../lib/currency-words";
import {AMOUNT_WORDS} from "../../lib/typed-amount";
import {configKindWord,IMAGING_RULES_RIGHT,MONEY_NOT_FOR_JOB,moneyFailure,BadgeForm,CheckInForm,ConfigDraftForm,CriticalActions,MachineForm,MachineStateForm,MaintenanceForm,MaintenanceUpdateForm,NoShowForm,ReleaseForm,RepeatForm,ResendForm,SafetyQuestionsForm,SettingsForm,StockItemForm,StockMovementForm,VetForm,formatMinor,postImagingEmpty,readBillingAccounts,readClearance,readImagingTariffs,refusalText,useImagingPost,type BillingAccount,type ClearanceRead,type TariffLine,type TariffRead,CONFIG_KINDS} from "./ImagingDrawnForms";
import {mayRead,useMayChange,useMayRead} from "../../lib/app-shell/viewer-access";
import {DrawnDialog,FormDialog} from "../drawn-work/DrawnKit";
import {ChartExtras,FormButton,HomeExtras,SortSelect,sorted,type SortBy,PatientExtras,RegisterExtras,SettingsExtras} from "./DrawnExtras";
import {Bars,Card,Cols,Empty,GoButton,Head,Line,NotBuilt,Pager,SearchBox,SpecPage,Table,Tabs,Tiles,cx,glassClass,imagingCss as css,pillClass,type Icon,type Kpi,type Lang} from "../drawn-work/DrawnWork";
import {paymentFilterOf,paymentFilters,paymentKind,paymentWords} from "../../lib/payment-state";
import {CRIT,IMAGING_PAGES,MISSING,MODALITY,modOf,PRIORITY,PRIORITY_TONE,SPEC_TEXT,STATUS,STATUS_TONE,T,TITLES,imagingHref,type Drawn,type ImagingPage,type ImagingText,type Pri} from "./imaging-drawn-text";
import {confirmEnding} from "../ui/confirm-ending";

/** The drawn menu icons (Tabler in the drawing, the closest Lucide here). */
export const PAGE_ICON:Record<ImagingPage,Icon>={"request-queue":Inbox,"screening-review":ShieldCheck,"arrival-queue":DoorOpen,"scanning-queue":ScanLine,"reporting-queue":FileText,
 "verification-queue":Signature,"critical-findings":TriangleAlert,"results-to-release":Send,schedule:CalendarDays,"new-order":FilePlus,patients:Users,"studies-and-images":ImageIcon,
 "radiation-dose-log":Radiation,"repeat-and-reject":Repeat,registers:BookOpen,reports:ChartColumn,help:CircleHelp,"rooms-and-machines":Monitor,"maintenance-and-qc":Wrench,
 "staff-dose-badges":IdCard,"contrast-and-consumables":Droplet,"payment-and-cover":Banknote,tariffs:Tag,approvals:CheckCheck,"audit-trail":History,settings:Settings};
export const isImagingPage=(v:string):v is ImagingPage=>(IMAGING_PAGES as readonly string[]).includes(v);

// ---------------- reads ----------------
type Row={requestId:string;accessionNumber:string;patientId:string;encounterId?:string;procedureDisplay:string;procedureCode?:string;modalityCode:string;priority:string;screeningState:string;lifecycleState:string;
 cancelledAt:string|null;indication?:string;requestedAt?:string;createdAt?:string;version?:number;vettingState?:string;vettingProtocol?:string|null;/** The start of the booking still standing, and the images of the newest scan (absent from an older service). */bookedStartsAt?:string|null;numberOfImages?:number|null;arrivedAt?:string|null;noShowAt?:string|null;noShowCount?:number;
 releasedAt?:string|null;releasedToCode?:string|null;releaseCollectorName?:string|null;requesterId?:string;requesterName?:string|null;
 /** The report version the patient was given, and the verified one in force (V1692). */patientReportVersion?:number|null;currentReportVersion?:number|null;
 /** The latest report version of the request, and whether the scan room may take the patient (V1170). */
 reportKind?:string|null;reportStatus?:string|null;reportByMe?:boolean;reportReturnReasonCode?:string|null;readyToScan?:boolean;
 /** The safety questions asked at arrival: null when nobody asked them yet; the review list says it with a flag of its own. */
 arrivalScreening?:string|null;arrivalScreeningReview?:boolean;/** Why the doctor lets the scan go ahead although the patient is, or may be, pregnant. */screeningConfirmReason?:string|null;/** Only the doctor who asked may send a returned request again. */requestedByMe?:boolean;
 /** Billing's word whether the examination is paid, while it is still to do (V1249). */
 paymentState?:string;paysLater?:boolean;paymentHolds?:boolean};
type VerifyRow={versionId:string;requestId:string;accessionNumber:string;kind:string;authorId:string;submittedAt:string;criticalFinding:boolean;patientId?:string};
type Attempt={attemptId?:string;methodCode:string;outcomeCode:string;attemptedBy?:string|null;attemptedAt?:string;reachedStaffId?:string|null};
type AlertRow={alertId:string;requestId:string;patientId:string;accessionNumber:string;procedureDisplay:string;modalityCode:string;status:string;raisedAt:string;attempts:Attempt[];
 version:number;canAcknowledge?:boolean;recipientIsMe?:boolean;dueAt?:string|null;escalatedAt?:string|null;ackMinutes?:number}&FindingLike;
type DoseRow={requestId:string;accessionNumber:string;patientId:string;procedureDisplay:string;modalityCode:string;priority:string;acquisitionId?:string;performedBy?:string|null;performedName?:string|null;performedAt?:string|null;
 outcome?:string;numberOfSeries?:number;numberOfInstances?:number;contrastGiven?:boolean|null;contrastAgent?:string|null;contrastVolumeMl?:string|null;ctdiVolMgy?:string|null;dlpMgyCm?:string|null;dapGyCm2?:string|null;fluoroSeconds?:number|null};
type RepeatRow={repeatId:string;requestId:string;reasonCode:string;rejectedCount:number;note?:string|null;recordedBy?:string|null;recordedName?:string|null;recordedAt?:string|null;accessionNumber:string;patientId:string;procedureDisplay:string;modalityCode:string};
type BadgeRow={badgeId:string;wearerId:string;wearerName?:string|null;badgeCode:string;periodLabel:string;monthMsv?:string|null;yearMsv?:string|null;stateCode:string;recordedBy?:string|null;recordedAt?:string|null;sentBy?:string|null;sentAt?:string|null};
type StockRow={itemId:string;name:string;kind:string;lot:string;expiryDate?:string|null;onHand:number;minimum:number};
/** A lot is good to the end of its day. An expired lot with something left says so before anything else: it is written off, never given. */
const lotExpired=(s:StockRow)=>!!s.expiryDate&&s.expiryDate.slice(0,10)<facilityToday()&&s.onHand>0;
type MachineRow={machineId:string;code:string;name:string;room:string;modalityCode:string;model?:string|null;serialNumber?:string|null;aeTitle?:string|null;stateCode:string;nextServiceDate?:string|null;version?:number};
type MaintRow={recordId:string;machineId:string;kind:string;title:string;stateCode:string;dueDate?:string|null;resultValue?:string|null;note?:string|null;reportedBy?:string|null;reportedAt?:string|null;updatedBy?:string|null;updatedAt?:string|null;version?:number;machineName?:string;machineCode?:string;machineRoom?:string;machineStateCode?:string};
type AuditRow={seq:number;eventType:string;actorId?:string|null;actorName?:string|null;occurredAt?:string|null;requestId?:string|null;commandId?:string|null;accessionNumber?:string|null;patientId?:string|null};
type Source="requests"|"screening"|"acquisition"|"verification"|"alerts"|"dose"|"repeats"|"badges"|"stock"|"machines"|"maintenance"|"audit";
const ROUTE:Record<Source,string>={requests:"worklists/requests",screening:"worklists/screening",acquisition:"worklists/acquisition",verification:"worklists/verification",alerts:"critical-alerts?state=all",
 dose:"worklists/dose-log",repeats:"worklists/repeat-reject",badges:"worklists/staff-badges",stock:"worklists/contrast-stock",machines:"worklists/machines",maintenance:"worklists/maintenance-records",audit:"worklists/audit-trail"};
type Gate="open"|"dark"|"cell"|"signin"|"forbidden";
type Lists={requests?:Row[]|null;screening?:Row[]|null;acquisition?:Row[]|null;verification?:VerifyRow[]|null;alerts?:AlertRow[]|null;
 dose?:DoseRow[]|null;repeats?:RepeatRow[]|null;badges?:BadgeRow[]|null;stock?:StockRow[]|null;machines?:MachineRow[]|null;maintenance?:MaintRow[]|null;audit?:AuditRow[]|null};

/** Reads the asked worklists. A list not answered yet is absent and a failed list is null (never shown as empty); a refusal of the whole module replaces the page. */
function useImaging(sources:Source[]){
 const [lists,setLists]=useState<Lists>({});
 const [gate,setGate]=useState<Gate>("open");
 const key=sources.join(",");
 const turn=useRef(0),opened=useRef(false);
 const load=useCallback(async()=>{
  const wanted=key?key.split(",") as Source[]:[];
  const run=++turn.current;let refused:Gate|null=null;
  // Each list is shown as soon as it is read: a slow history never holds back the work queue (T37).
  await Promise.all(wanted.map(async s=>{
   // The audit list is for auditors only: another job does not ask, and the page or card says so.
   if(s==="audit"&&!mayRead("imagingAudit")){setLists(prev=>({...prev,audit:null}));if(wanted.length===1)refused="forbidden";return;}
   const r=await imaging<{items:unknown[]}>("GET",ROUTE[s]);
   if(run!==turn.current)return;
   const items=r.ok&&Array.isArray(r.data?.items)?r.data.items:null;
   if(r.ok)opened.current=true;
   // The sign-in ended on an open page: its lists and open forms stay for the same person.
   if(r.status===401&&opened.current){stayOpen("open","signin");return;}
   setLists(prev=>({...prev,[s]:items}));
   if(r.ok||s==="alerts")return;
   refused??=r.error==="module_not_authorized"?"dark":r.error==="cell_not_integrated"?"cell":r.status===401?"signin":r.status===403&&s==="requests"?"forbidden":null;
  }));
  if(run===turn.current)setGate(refused??"open");
 },[key]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(()=>load(),gate==="open");
 // Not answered yet is not the same as could not be read (T31): a page says "Loading" while this is true.
 const reading=sources.some(s=>lists[s]===undefined);
 return {lists,gate,load,reading};
}
function GateMessage({gate,lang,onRetry}:{gate:Gate;lang:Lang;onRetry:()=>void}){
 const fr=lang==="fr";
 if(gate==="dark")return <StateMessage kind="unavailable" lang={lang} title={fr?"L'imagerie n'est pas activée":"Imaging is not switched on"} message={fr?"Le module reste inactif tant que l'hôpital n'a pas configuré son autorisation.":"The module is dark until the hospital configures its authorisation."}/>;
 if(gate==="cell")return <StateMessage kind="unavailable" lang={lang} message={fr?"L'imagerie n'est pas encore reliée à cet établissement.":"Imaging is not connected to this facility yet."} onRetry={onRetry}/>;
 if(gate==="signin")return <StateMessage kind="login" lang={lang} message={fr?"Votre session est terminée. Reconnectez-vous avec votre matricule et votre code PIN.":"Your session has ended. Sign in again with your staff ID and PIN."}/>;
 return <StateMessage kind="denied" lang={lang} message={fr?"Votre fonction ne donne pas accès à cet écran.":"Your job does not include this screen."}/>;
}

// ---------------- one order, in the drawing's words ----------------
type Crit="Not communicated"|"Communicated"|"Acknowledged";
export type Ord={id:string;acc:string;patientId:string;exam:string;mod:"XR"|"CT"|"US"|"OTHER";pri:Pri;st:Drawn;question:string;screening:string;at:string|null;
 kind?:string;crit?:Crit;/** The critical finding of the row: says when its report was sent back or replaced. */finding?:FindingLike;alertId?:string;critFlag?:boolean;version:number;vettingState:string;vettingProtocol:string|null;arrivedAt:string|null;bookedAt?:string|null;images?:number|null;noShowCount?:number;
 patientReportVersion?:number|null;currentReportVersion?:number|null;releasedAt:string|null;releasedToCode:string|null;releaseCollectorName:string|null;procedureCode:string;requesterId:string;requesterName?:string|null;encounterId:string;reportOpen?:boolean;reportByMe?:boolean;returnReason?:string|null;paymentState?:string;paysLater?:boolean;paymentHolds?:boolean;
 /** Outcome of the safety questions at arrival; undefined when this list does not say. */
 arrival?:string|null;scan?:{modalityCode?:string;doctorReason?:string|null};requestedByMe?:boolean;/** The finding of this row: one examination can have two. */row?:string};
/** What tells one row of a list from the next. */
const rowOf=(o:Ord)=>o.row??o.id;
const priOf=(p:string):Pri=>p==="STAT"?"Emergency":p==="ASAP"||p==="URGENT"?"Urgent":"Routine";
/** The latest report version waits for its author: not submitted yet, or returned for correction. */
const reportIsOpen=(r:Row)=>r.reportStatus==="DRAFT"||r.reportStatus==="RETURNED";
/** The drawn status from the service's lifecycle, screening, vetting, arrival and release fields (V509 stamps all of them). */
function drawnState(r:Row):Drawn{
 if(r.cancelledAt)return "Cancelled";
 if(r.releasedAt)return "Released";
 switch(r.lifecycleState){
  case "REQUESTED":
   if(r.vettingState==="RETURNED")return "Returned";
   if(r.screeningState==="PENDING_REVIEW")return "Review";
   if(r.screeningState==="REVIEW_DECLINED")return "Declined";
   if(r.arrivedAt)return "Arrived";
   return r.vettingState==="NEW"?"New":"To schedule";
  case "SCHEDULED":return r.arrivedAt?"Arrived":r.noShowAt?"No show":"Scheduled";
  // A report started, or returned by the verifier, is its author's work again: "Draft", as drawn.
  case "ACQUIRED":return reportIsOpen(r)?"Draft":"To report";
  case "REPORTED":return reportIsOpen(r)?"Draft":"To verify";
  case "VERIFIED":return "Verified";
  default:return "To schedule";
 }
}
/** Turns a request of the imaging service into the row the drawn pages use. Missing values stay null and are shown as missing. */
const fromRow=(r:Row):Ord=>({id:r.requestId,acc:r.accessionNumber,patientId:r.patientId,exam:r.procedureDisplay||r.accessionNumber,mod:modOf(r.modalityCode),pri:priOf(r.priority),
 st:drawnState(r),question:r.indication??"",screening:r.screeningState,at:r.requestedAt??r.createdAt??null,
 version:typeof r.version==="number"?r.version:0,vettingState:r.vettingState??"",vettingProtocol:r.vettingProtocol??null,arrivedAt:r.arrivedAt??null,bookedAt:r.bookedStartsAt??null,images:r.numberOfImages??null,noShowCount:r.noShowCount??0,
 patientReportVersion:r.patientReportVersion??null,currentReportVersion:r.currentReportVersion??null,releasedAt:r.releasedAt??null,releasedToCode:r.releasedToCode??null,releaseCollectorName:r.releaseCollectorName??null,procedureCode:r.procedureCode??"",requesterId:r.requesterId??"",requesterName:r.requesterName??null,encounterId:r.encounterId??"",
 reportOpen:!r.cancelledAt&&reportIsOpen(r),reportByMe:r.reportByMe===true,returnReason:r.reportStatus==="RETURNED"?r.reportReturnReasonCode??null:null,
 paymentState:r.paymentState,paysLater:r.paysLater,paymentHolds:r.paymentHolds,arrival:r.arrivalScreeningReview===true?"REVIEW":r.arrivalScreening,scan:{modalityCode:r.modalityCode,doctorReason:r.screeningConfirmReason??null},requestedByMe:r.requestedByMe});
/** The request as its own page reads it (GET requests/{id}), as the same row the lists use: the last report, the last safety questions and the open critical finding are taken from its own lists. */
export function orderOfDetail(r:Record<string,unknown>):Ord{
 const list=(v:unknown)=>Array.isArray(v)?v as Record<string,unknown>[]:[];
 const last=[...list(r.reports)].sort((a,b)=>Number(b.versionNo)-Number(a.versionNo))[0],arrival=list(r.arrivalScreenings).at(-1);
 const alerts=list(r.criticalAlerts) as unknown as AlertRow[],alert=alerts.find(a=>a.status!=="ACKNOWLEDGED")??alerts[0];
 const o=fromRow({...r,arrivalScreening:arrival?String(arrival.outcome):null,reportKind:last?.kind,reportStatus:last?.status,reportReturnReasonCode:last?.returnReasonCode} as unknown as Row);
 return alert?{...o,crit:critOf(alert),alertId:alert.alertId}:o;
}
/** Not scanned yet, and the safety answers are not cleared. */
const isHeld=(o:Ord)=>heldAtArrival(o.arrival)&&["New","To schedule","Scheduled","Arrived","No show","Ready"].includes(o.st);
const critOf=(a:AlertRow):Crit=>a.status==="ACKNOWLEDGED"?"Acknowledged":(a.attempts??[]).some(x=>x.outcomeCode==="REACHED")?"Communicated":"Not communicated";
const PRI_ORDER:Record<Pri,number>={Emergency:0,Urgent:1,Routine:2};
const byPriority=(a:Ord[])=>a.map((o,i)=>[o,i] as const).sort((x,y)=>PRI_ORDER[x[0].pri]-PRI_ORDER[y[0].pri]||x[1]-y[1]).map(x=>x[0]);

/** The imaging role of this sign-in, from the job the server confirmed (radiographer R18, sonographer R17, radiologist R19, head JOB-RADIOLOGIST-2). */
export type ImagingRole="reception"|"radiographer"|"sonographer"|"radiologist"|"head";
export const imagingRole=(profile:string|null|undefined):ImagingRole=>profile==="JOB-RADIOLOGIST-2"?"head":profile==="R19"||profile==="JOB-RADIOLOGIST"?"radiologist":profile==="R17"?"sonographer":profile==="R18"||profile==="JOB-RADIOGRAPHER"?"radiographer":"reception";

type Step={label:string;icon:Icon;href?:string;screen?:"M12-S01"|"M12-S02"|"M12-S03"|"M12-S04"|"M12-S06"|"M12-S07";why?:string};
/** The one drawn next step of an order for this role, under the hospital's settings. A step opens its page with this order chosen: its form is open there at once. */
export function nextStep(o:Ord,role:ImagingRole,t:ImagingText,notBuilt:string,vettingRequired=true,walkIns=true,sonographerReports=true):Step|null{
 const rad=role==="radiologist"||role==="head";
 if(o.crit==="Not communicated"&&rad)return {label:t.recordCall,icon:Phone,href:imagingHref("critical-findings")};
 // A held patient waits for the radiologist; nobody else is offered the scan.
 if((o.st==="Review"||isHeld(o)&&o.arrival==="REVIEW")&&rad)return {label:t.reviewScreening,icon:ShieldHalf,screen:"M12-S02"};
 if(o.st==="New"&&rad)return {label:t.vetOrder,icon:ClipboardCheck,href:imagingHref("request-queue")};
 if((o.st==="To schedule"||o.st==="New"||o.st==="No show")&&(role==="reception"||role==="head"))return {label:t.schedule,icon:CalendarPlus,screen:"M12-S03"};
 if(o.st==="Scheduled"&&(role==="reception"||role==="radiographer"&&o.mod!=="US"||role==="sonographer"&&o.mod==="US"))return {label:t.checkIn,icon:DoorOpen,href:imagingHref("arrival-queue")};
 // By appointment only: the scan room books the patient first.
 if(!walkIns&&(o.st==="To schedule"||o.st==="New"&&!vettingRequired)&&(role==="radiographer"&&o.mod!=="US"||role==="sonographer"&&o.mod==="US"))return {label:t.schedule,icon:CalendarPlus,screen:"M12-S03"};
 // A patient without a booking is checked in too, once no radiologist has to accept the order first and the cashier does not hold it.
 if((o.st==="To schedule"||o.st==="New"&&!vettingRequired)&&!o.paymentHolds&&(role==="radiographer"&&o.mod!=="US"||role==="sonographer"&&o.mod==="US"))return {label:t.checkIn,icon:DoorOpen,href:imagingHref("arrival-queue")};
 if(o.st==="Arrived"&&!isHeld(o)&&(role==="radiographer"&&o.mod!=="US"||role==="sonographer"&&o.mod==="US"||role==="head"))return {label:t.recordScan,icon:ScanLine,screen:"M12-S04"};
 if(o.st==="To report"&&(rad||role==="sonographer"&&sonographerReports&&o.mod==="US"))return {label:role==="sonographer"?t.measureDraft:t.writeReport,icon:FilePen,screen:"M12-S06"};
 // An amendment in progress keeps the order "Verified"; for its author the next step is to finish it. Where only the radiologist writes ultrasound
 // reports, the sonographer still finishes a draft of their own; one sent back would need a new version, which the service refuses.
 if((o.st==="Draft"||o.reportOpen&&o.reportByMe)&&(rad||role==="sonographer"&&o.mod==="US"&&(sonographerReports||!!o.reportByMe&&!o.returnReason)))return {label:t.finishReport,icon:FilePen,screen:"M12-S06"};
 if(o.st==="To verify"&&rad)return {label:t.verify,icon:Signature,screen:"M12-S07"};
 if(o.st==="Verified"&&o.crit!=="Not communicated"&&(role==="reception"||rad))return {label:t.release,icon:Send,href:imagingHref("results-to-release")};
 return null;
}
export function StepButton({step,o,primary,row}:{step:Step;o:Ord;primary?:boolean;row?:boolean}){
 if(step.why)return <NotBuilt row={row} primary={primary} icon={step.icon} label={step.label} why={step.why}/>;
 const href=step.href??screenPath(step.screen!);
 return <GoButton row={row} primary={primary} href={href} icon={step.icon} label={step.label} onClick={()=>carry(o.id)}/>;
}
const openHref=(o:Ord)=>recordPath("imagingRequest",o.id)??screenPath("M12-S01");

function useWords(){
 const [raw]=useShellLanguage();useFacilityProfile();useImagingSettings();
 const lang:Lang=raw==="fr"?"fr":"en";
 return {lang,t:T[lang]};
}
/** One meaning per colour (COLOURS.md): crit solid red, urg outlined red, warn amber, ok green, info blue, rou grey. The word stays on the pill. */
const PILL_TONE:Record<string,"critical"|"urgent"|"waiting"|"done"|"info"|"idle">={crit:"critical",urg:"urgent",warn:"waiting",ok:"done",info:"info",rou:"idle"};
export function Pill({tone,children}:{tone:string;children:ReactNode}){return <span className={pillClass(PILL_TONE[tone]??"info")}>{children}</span>;}
function Who({o,who,lang}:{o:Ord;who:PatientIdentity|undefined;lang:Lang}){
 const t=T[lang];
 const sex=who?.sex==="female"||who?.sex==="F"?t.female:who?.sex==="male"||who?.sex==="M"?t.male:t.notRecorded;
 return <span><b>{who?.loading?(lang==="fr"?"Chargement du nom…":"Loading name…"):who?.name??(lang==="fr"?"Nom inconnu":"Name not known")}</b>
  <small className={css.sub}>{recordNumber(o.patientId)} · {sex}{identityAge(who,lang)?" · "+identityAge(who,lang):""}</small></span>;
}
/** On the clock of the hospital, without the name of its time zone. */
const when=(v:string|null|undefined)=>v?showTime(v,{noZone:true}):"-";
const payTone=(o:Ord)=>{const k=paymentKind(o);return k==="paid"?"ok":k==="later"?"info":"warn";};

// ---------------- the order queues ----------------
type QueueDef={source:Source[];rows:(l:Lists)=>Ord[]|null;tabs:(t:ImagingText)=>{key:string;label:string;test?:(o:Ord)=>boolean;unknown?:string}[];
 cols?:"slot"|"images"|"crit";missing?:keyof (typeof MISSING)["en"]};
const reqs=(l:Lists,f:(o:Ord)=>boolean)=>l.requests?l.requests.map(fromRow).filter(f):null;
// The service lists open findings first; read backwards, the open one of an examination is kept, not an older one already acknowledged.
const withAlerts=(rows:Ord[],l:Lists)=>{const open=new Map([...(l.alerts??[])].reverse().map(a=>[a.requestId,a]));return rows.map(o=>{const a=open.get(o.id);return a?{...o,crit:critOf(a),alertId:a.alertId}:o;});};
const QUEUES:Partial<Record<ImagingPage,QueueDef>>={
 "request-queue":{source:["requests"],rows:l=>reqs(l,o=>o.st==="New"||o.st==="Returned"||o.st==="To schedule"&&o.vettingState==="NEW"),tabs:t=>[{key:"new",label:t.new,test:o=>o.st==="New"},{key:"returned",label:t.returnedToDoctor,test:o=>o.st==="Returned"},{key:"urgent",label:t.urgentOrEmergency,test:o=>o.pri!=="Routine"&&(o.st==="New"||o.st==="Returned")}]},
 "screening-review":{source:["screening"],rows:l=>l.screening?l.screening.map(fromRow):null,tabs:t=>[{key:"Emergency",label:t.emergency,test:o=>o.pri==="Emergency"},{key:"Urgent",label:t.urgent,test:o=>o.pri==="Urgent"},{key:"Routine",label:t.routine,test:o=>o.pri==="Routine"}]},
 "arrival-queue":{source:["requests"],rows:l=>reqs(l,o=>o.st==="To schedule"||o.st==="Scheduled"||o.st==="Arrived"||o.st==="New"||o.st==="No show"),tabs:t=>[{key:"ts",label:t.toSchedule,test:o=>o.st==="To schedule"||o.st==="New"||o.st==="No show"},{key:"ex",label:t.expected,test:o=>o.st==="Scheduled"},{key:"ar",label:t.arrived,test:o=>o.st==="Arrived"}]},
 "scanning-queue":{source:["acquisition"],// Arrived and cleared, as drawn; the service decides with the hospital's setting (an older service without the answer lists all).
  rows:l=>l.acquisition?l.acquisition.filter(r=>r.readyToScan!==false).map(r=>({...fromRow(r),st:"Ready" as Drawn})):null,tabs:t=>[{key:"XR",label:t.xray,test:o=>o.mod==="XR"},{key:"CT",label:t.ct,test:o=>o.mod==="CT"},{key:"US",label:t.ultrasound,test:o=>o.mod==="US"}]},
 "reporting-queue":{source:["requests"],// An amendment in progress stays "Verified" everywhere else; here it is a draft to finish.
  rows:l=>reqs(l,o=>o.st==="To report"||!!o.reportOpen)?.map(o=>o.reportOpen?{...o,st:"Draft" as Drawn}:o)??null,tabs:t=>[{key:"tr",label:t.toReport,test:o=>o.st==="To report"},{key:"dr",label:t.myDrafts,test:o=>o.st==="Draft"&&!!o.reportByMe},{key:"US",label:t.ultrasound,test:o=>o.mod==="US"}]},
 "verification-queue":{source:["verification","requests"],rows:l=>{if(!l.verification)return null;const by=new Map((l.requests??[]).map(r=>[r.requestId,r]));
  return l.verification.map(v=>{const r=by.get(v.requestId);const base=r?fromRow(r):{id:v.requestId,acc:v.accessionNumber,patientId:v.patientId??"",exam:v.accessionNumber,mod:"OTHER" as const,pri:"Routine" as const,question:"",screening:"",at:null,version:0,vettingState:"",vettingProtocol:null,arrivedAt:null,releasedAt:null,releasedToCode:null,releaseCollectorName:null,procedureCode:"",requesterId:"",encounterId:""};
   return {...base,st:"To verify" as Drawn,kind:v.kind,critFlag:v.criticalFinding,at:v.submittedAt};});},
  tabs:t=>[{key:"US",label:t.ultrasound,test:o=>o.mod==="US"},{key:"XRCT",label:t.xrayAndCt,test:o=>o.mod==="XR"||o.mod==="CT"},{key:"AM",label:t.amendments,test:o=>o.kind==="AMENDMENT"}]},
 "critical-findings":{source:["alerts"],cols:"crit",rows:l=>l.alerts?l.alerts.map(a=>({row:a.alertId,id:a.requestId,acc:a.accessionNumber,patientId:a.patientId,exam:a.procedureDisplay||a.accessionNumber,mod:modOf(a.modalityCode),pri:"Routine" as Pri,st:"To verify" as Drawn,question:"",screening:"",at:a.raisedAt,crit:critOf(a),finding:a,alertId:a.alertId,version:0,vettingState:"",vettingProtocol:null,arrivedAt:null,releasedAt:null,releasedToCode:null,releaseCollectorName:null,procedureCode:"",requesterId:"",encounterId:""})):null,
  tabs:t=>[{key:"nc",label:t.notCommunicated,test:o=>o.crit==="Not communicated"},{key:"wa",label:t.waitingAck,test:o=>o.crit==="Communicated"},{key:"ak",label:t.acknowledged,test:o=>o.crit==="Acknowledged"}]},
 "results-to-release":{source:["requests","alerts"],rows:l=>{const r=reqs(l,o=>o.st==="Verified"||o.st==="Released");return r&&withAlerts(r,l);},tabs:t=>[{key:"vf",label:t.verified,test:o=>o.st==="Verified"||holdsOlderReport(o)},{key:"rl",label:t.releasedTab,test:o=>o.st==="Released"}]},
 "studies-and-images":{source:["requests"],cols:"images",rows:l=>reqs(l,o=>o.st==="To report"||o.st==="Draft"||o.st==="To verify"||o.st==="Verified"),tabs:t=>[{key:"XR",label:t.xray,test:o=>o.mod==="XR"},{key:"CT",label:t.ct,test:o=>o.mod==="CT"},{key:"US",label:t.ultrasound,test:o=>o.mod==="US"},{key:"ny",label:t.notYetReported,test:o=>o.st==="To report"||o.st==="Draft"}]},
};
const PER_PAGE=8;
/** The booked time of each examination of today, from the room schedule: the order lists do not carry it. Undefined until it was read. */
function useTodaySlots(on:boolean,rows:unknown){
 const [slots,setSlots]=useState<Map<string,string>>();
 useEffect(()=>{if(!on)return;let live=true;
  void imaging<ScheduleGrid>("GET","schedule?day="+facilityToday()).then(r=>{if(live)setSlots(r.ok&&Array.isArray(r.data?.rooms)?new Map(r.data.rooms.flatMap(x=>x.bookings).flatMap(b=>b.requestId&&b.startsAt?[[b.requestId,b.startsAt] as [string,string]]:[])):undefined);});
  return()=>{live=false;};},[on,rows]);
 return slots;
}
/** The service gives at most this many lines of a list, the work still to do first. */
const LIST_CAP=200;
const CUT:Record<Lang,string>={en:"Only 200 lines are shown, the work still to do first. Older finished orders are not in this list.",fr:"Seules 200 lignes sont affichées, le travail à faire d’abord. Les anciennes demandes terminées ne sont pas dans cette liste."};
const HELD:Record<Lang,string>={en:"Held: safety answer needed",fr:"Suspendu : avis de sécurité"};

function OrderQueue({page,role}:{page:ImagingPage;role:ImagingRole}){
 const {vettingRequired,imagingWalkIn,sonographerPreliminaryReports}=useImagingSettings();
 const {lang,t}=useWords();const def=QUEUES[page]!;const [title,sub]=TITLES[lang][page];
 const {lists,gate,load,reading}=useImaging(def.source);
 const slots=useTodaySlots(page==="arrival-queue",lists.requests);
 /** Today's hour of a booked examination; a booking that is not in today's schedule is for another day, shown with its date. */
 const slotOf=(o:Ord)=>!slots||o.st!=="Scheduled"&&o.st!=="Arrived"?"":slots.has(o.id)?clockOf(slots.get(o.id)!):o.st==="Scheduled"?o.bookedAt?when(o.bookedAt):(lang==="fr"?"Un autre jour":"Another day"):"";
 const rows=useMemo(()=>{const r=def.rows(lists);return r&&byPriority(r);},[def,lists]);
 const identities=usePatientIdentities([...new Set((rows??[]).map(o=>o.patientId))]);
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[sort,setSort]=useState(""),[sel,setSel]=useState<string|null>(null);
 /** A row whose button was pressed, here or on the page before: its form in the side panel gets the focus, and a phone scrolls to it. */
 const side=useRef<HTMLElement>(null),[asked,setAsked]=useState("");
 const choose=(id:string)=>{setSel(id);setAsked(id);};
 useEffect(()=>{const id=takeCarried();if(id){setSel(id);setAsked(id);}},[page]);
 const here=!!asked&&!!rows?.some(o=>o.id===asked||rowOf(o)===asked);
 useEffect(()=>{
  if(!here)return;
  const box=side.current,form=box?.querySelector<HTMLElement>("[data-side-form] :is(input,select,textarea):not(:disabled)")??box?.querySelector<HTMLElement>("[data-side-form] button:not(:disabled)");
  box?.scrollIntoView({block:"nearest"});form?.focus();setAsked("");
 },[here,asked]);
 if(gate!=="open")return <ImagingShell><Head variant="imaging" icon={PAGE_ICON[page]} title={title} sub={sub}/><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></ImagingShell>;
 // Paid and not paid, on the two lists where the examination is still to do.
 const pays=page==="arrival-queue"||page==="scanning-queue";
 const tabs=[...def.tabs(t),...(pays?paymentFilters("imaging",lang==="fr").map(x=>({key:x.key as string,label:x.text,test:(o:Ord)=>paymentFilterOf(o)===x.key})):[])] as ReturnType<QueueDef["tabs"]>;const current=tabs.find(x=>x.key===tab);
 const notYet=(k:keyof (typeof MISSING)["en"])=>t.notYet+(MISSING[lang][k]??"");
 const all=rows??[];
 const n=q.trim().toLowerCase();
 const by:SortBy<Ord>=[[t.order,o=>o.acc],[t.patient,o=>identities[o.patientId]?.name??recordNumber(o.patientId)],[t.exam,o=>o.exam],[t.priority,o=>["Emergency","Urgent","Routine"].indexOf(o.pri)],[t.status,o=>STATUS[lang][o.st]]];
 const shown=sorted(current?.unknown?[]:all.filter(o=>(!current?.test||current.test(o))&&(!n||[o.acc,o.exam,identities[o.patientId]?.name??"",recordNumber(o.patientId)].join(" ").toLowerCase().includes(n))),by,sort);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const picked=shown.find(o=>rowOf(o)===sel)??shown.find(o=>o.id===sel)??shown[0];
 // The scanning queue holds orders cleared for acquisition: its drawn action records the scan on the acquisition screen.
 // A patient without a booking is checked in here. An order no radiologist has accepted yet waits for that only where the hospital asks for it.
 const walkIn=(o:Ord)=>page==="arrival-queue"&&(o.st==="To schedule"||o.st==="New"&&!vettingRequired)&&imagingWalkIn;
 const step=(o:Ord):Step|null=>page==="scanning-queue"&&role!=="reception"?{label:t.recordScan,icon:ScanLine,screen:"M12-S04"}:nextStep(o,role,t,t.notBuilt,vettingRequired||imagingWalkIn,imagingWalkIn,sonographerPreliminaryReports);
 // The scan room asks the safety questions once the patient is here; no answer yet is null, a list that does not say is undefined.
 const asksSafety=(o:Ord)=>role!=="reception"&&role!=="radiologist"&&o.arrival===null&&(page==="scanning-queue"||page==="arrival-queue"&&o.st==="Arrived");
  // The drawn steps that live on this page (vet, check in, release, record a critical call) select the row: the form is in the side panel.
  const selectAction=(o:Ord):ReactNode=>{
   const pick=(label:string,Ic:Icon)=><button key="pick" type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>choose(rowOf(o))}><Ic aria-hidden="true"/><span>{label}</span></button>;
   if(page==="request-queue"&&o.st==="New"&&(role==="radiologist"||role==="head"))return pick(t.vetOrder,ClipboardCheck);
   if(page==="request-queue"&&o.st==="Returned"&&o.requestedByMe!==false)return pick(t.resendBtn,Send);
   if(page==="arrival-queue"&&o.st==="Scheduled"||walkIn(o)&&!step(o))return pick(t.checkIn,DoorOpen);
   if(asksSafety(o))return pick(lang==="fr"?"Questions de sécurité":"Safety questions",ShieldHalf);
   if(page==="results-to-release"&&(o.st==="Verified"||holdsOlderReport(o)))return pick(o.st==="Verified"?t.release:lang==="fr"?"Remettre la version corrigée":"Give the corrected report",Send);
   if(page==="critical-findings"&&o.alertId)return pick(t.recordCall,Phone);
   return null;
  };
  /** The step the chosen request is ready for on this page, or nothing. The service checks the state and the right again. */
  const sideForm=(o:Ord):ReactNode=>{
   if(page==="request-queue"&&o.st==="New"&&(role==="radiologist"||role==="head"))return <VetForm requestId={o.id} lang={lang} t={t} onDone={()=>void load()}/>;
   if(page==="request-queue"&&o.st==="Returned"&&o.requestedByMe===false)return <p>{lang==="fr"?"Le médecin demandeur a reçu un message. Lui seul peut répondre et renvoyer la demande.":"The doctor who asked has a message. Only that doctor can answer and send the request again."}</p>;
   if(page==="request-queue"&&o.st==="Returned")return <ResendForm requestId={o.id} lang={lang} t={t} onDone={()=>void load()}/>;
   // A walk-in without a booking is checked in here too; the service refuses it when the hospital does not take walk-ins.
   if(walkIn(o))return <CheckInForm requestId={o.id} payment={o} expectedVersion={o.version} lang={lang} t={t} onDone={()=>void load()}/>;
   if(page==="arrival-queue"&&!imagingWalkIn&&(o.st==="To schedule"||o.st==="New"&&!vettingRequired))return <p>{lang==="fr"?"Cet hôpital fait les examens sur rendez-vous : programmez d’abord cet examen.":"This hospital scans by appointment: book this examination first."}</p>;
   if(page==="arrival-queue"&&o.st==="New")return <p>{lang==="fr"?"Un radiologue accepte d'abord cette demande ; le patient est ensuite enregistré ici.":"A radiologist accepts this order first; the patient is then checked in here."}</p>;
   if(page==="arrival-queue"&&o.st==="Scheduled")return <><CheckInForm requestId={o.id} payment={o} expectedVersion={o.version} lang={lang} t={t} onDone={()=>void load()}/><NoShowForm requestId={o.id} expectedVersion={o.version} lang={lang} t={t} onDone={()=>void load()}/></>;
   if(asksSafety(o))return <SafetyQuestionsForm requestId={o.id} patientId={o.patientId} scan={o.scan} expectedVersion={o.version} lang={lang} t={t} onDone={()=>void load()}/>;
   if(page==="results-to-release"&&o.st==="Verified")return <ReleaseForm requestId={o.id} expectedVersion={o.version} lang={lang} t={t} onDone={()=>void load()}/>;
   // A corrected report is given out again, and one released to the doctor alone can be given to the patient later.
   if(page==="results-to-release"&&canHandOver(o))return <ReleaseForm requestId={o.id} expectedVersion={o.version} again={olderReportWords(o,lang==="fr")} lang={lang} t={t} onDone={()=>void load()}/>;
   if(page==="critical-findings"&&o.alertId){const a=(lists.alerts??[]).find(x=>x.alertId===o.alertId);return a?<CriticalActions alert={{...a,canAcknowledge:a.status==="OPEN"&&a.canAcknowledge!==false}} lang={lang} t={t} onDone={()=>void load()}/>:null;}
   return null;
  };
 const cols=[t.order,t.patient,t.exam,...(def.cols==="crit"?[t.communication]:def.cols==="images"?[t.images]:[t.priority,t.slot]),t.status,t.action];
 const cells=(o:Ord):ReactNode[]=>{const s=step(o);const pick=selectAction(o);return [
  <span key="o"><b>{o.acc}</b><small className={css.sub}>{when(o.at)}</small></span>,
  <Who key="p" o={o} who={identities[o.patientId]} lang={lang}/>,
  <span key="e">{o.exam}<small className={css.sub}>{MODALITY[lang][o.mod]}</small></span>,
  ...(def.cols==="crit"?[<Pill key="c" tone={o.crit==="Acknowledged"?"ok":o.crit==="Communicated"?"warn":"crit"}>{CRIT[lang][o.crit!]}{findingWords(o.finding,lang)&&<small className={css.sub} data-finding-state="">{findingWords(o.finding,lang)}</small>}</Pill>]
   :def.cols==="images"?[typeof o.images==="number"?String(o.images):"—"]:[<Pill key="r" tone={PRIORITY_TONE[o.pri]}>{PRIORITY[lang][o.pri]}</Pill>,slotOf(o)||"—"]),
  <span key="s"><Pill tone={STATUS_TONE[o.st]}>{STATUS[lang][o.st]}</Pill>{isHeld(o)&&<> <Pill tone="crit">{HELD[lang]}</Pill></>}{pays&&paymentKind(o)&&<> <Pill tone={payTone(o)}>{paymentWords(o,"imaging",lang==="fr")}</Pill></>}</span>,
  <span key="a" className={css.actions}>{pick}{(!pick||asksSafety(o))&&s&&<StepButton row step={s} o={o}/>}<GoButton row href={openHref(o)} icon={Eye} label={t.open}/></span>];};
 /** The rows the page is narrowed to, on paper: emergencies, findings not yet told and held patients in their colour. */
 const printLines:PrintLine[]=rows===null||def.missing?[]:shown.map(o=>{const held=isHeld(o),found=findingWords(o.finding,lang),last=def.cols==="images"?5:def.cols==="crit"?5:6;
  return {key:rowOf(o),cells:[o.acc,when(o.at),(identities[o.patientId]?.name??"—")+" · "+recordNumber(o.patientId),o.exam+" · "+MODALITY[lang][o.mod],
   ...(def.cols==="crit"?[CRIT[lang][o.crit!]+(found?" · "+found:"")]:def.cols==="images"?[typeof o.images==="number"?String(o.images):"—"]:[PRIORITY[lang][o.pri],slotOf(o)||"—"]),STATUS[lang][o.st]+(held?" · "+HELD[lang]:"")],
   tones:{...(def.cols==="crit"?{4:o.crit==="Acknowledged"?"done" as const:o.crit==="Communicated"?"attention" as const:"critical" as const}:def.cols!=="images"&&o.pri==="Emergency"?{4:"critical" as const}:def.cols!=="images"&&o.pri==="Urgent"?{4:"urgent" as const}:{}),...(held?{[last]:"critical" as const}:{})}};});
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON[page]} title={title} sub={sub} actions={<ImagingPrintDoc lang={lang} label={["Print list","Imprimer la liste"][lang==="fr"?1:0]} title={title} filters={[current?.label??"",q.trim()].filter(Boolean)} head={[t.order,t.date,t.patient,t.exam,...(def.cols==="crit"?[t.communication]:def.cols==="images"?[t.images]:[t.priority,t.slot]),t.status]} lines={printLines} note={def.source.some(s=>(lists[s]?.length??0)>=LIST_CAP)?CUT[lang]:undefined}/>}/>
  <Tabs label={t.status} active={tab} onChange={k=>{setTab(k);setPg(1);setSel(null);}} items={[{key:"all",label:t.all,count:rows?all.length:undefined},...tabs.map(x=>({key:x.key,label:x.label,count:rows&&!x.unknown&&x.test?all.filter(x.test).length:undefined}))]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/><SortSelect lang={lang} sort={sort} onSort={s=>{setSort(s);setPg(1);}} labels={by.map(x=>x[0])}/></div>
  <div className={css.split}>
   <div className={cx(css.card,css.flush)}>
    {def.missing?<><Table caption={title} cols={cols} rows={[]}/><Empty>{notYet(def.missing)}</Empty></>
     :rows===null?unreadLine(lang,t,()=>void load(),reading)
     :current?.unknown?<><Table caption={title} cols={cols} rows={[]}/><Empty>{notYet(current.unknown as keyof (typeof MISSING)["en"])}</Empty></>
     :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:t.nothingWaiting}</Empty></>
     :<Table caption={title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(o=>({key:o.id+(o.alertId??""),cells:cells(o)}))}/>}
    <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
   </div>
   <aside ref={side} className={cx(css.card,css.side)} aria-label={t.firstInLine}>{picked?<OrderSide o={picked} who={identities[picked.patientId]} lang={lang} step={step(picked)} slot={slotOf(picked)} onPick={setSel} options={[...new Set([picked,...shown.slice((at-1)*PER_PAGE,at*PER_PAGE)])]} form={sideForm(picked)}/>:<p>{t.selectRow}</p>}</aside>
  </div>
   {def.source.some(s=>(lists[s]?.length??0)>=LIST_CAP)&&<Line>{CUT[lang]}</Line>}
   {rows&&rows.length>0&&<div className={css.grid}>
   <Card id={page+"-mod"} icon={ChartColumn} title={t.byModality}><Bars label={t.byModality} data={count(rows,o=>MODALITY[lang][o.mod])}/></Card>
   <Card id={page+"-pri"} icon={ChartColumn} title={t.byPriority}><Bars label={t.byPriority} data={count(rows,o=>PRIORITY[lang][o.pri])}/></Card>
  </div>}
 </ImagingShell>;
}
const count=<T,>(rows:T[],f:(r:T)=>string):[string,number][]=>{const m=new Map<string,number>();rows.forEach(r=>{const k=f(r);m.set(k,(m.get(k)??0)+1);});return [...m];};

/** The drawn side panel of a list: the selected order, its facts and its actions. */
function OrderSide({o,who,lang,step,slot,onPick,options,form}:{o:Ord;who:PatientIdentity|undefined;lang:Lang;step:Step|null;slot?:string;onPick:(id:string)=>void;options:Ord[];form?:ReactNode}){
 const t=T[lang];
 return <div className={css.col}>
  {options.length>1&&<label className={css.filter}><span className="visually-hidden">{t.order}</span><select className={css.select} value={rowOf(o)} onChange={e=>onPick(e.target.value)}>{options.map(x=><option key={rowOf(x)} value={rowOf(x)}>{x.acc}</option>)}</select></label>}
  <h2>{who?.name??recordNumber(o.patientId)}</h2>
  <p>{o.acc} · {o.exam}</p>
  <p className={css.pills}><Pill tone={STATUS_TONE[o.st]}>{STATUS[lang][o.st]}</Pill><Pill tone={PRIORITY_TONE[o.pri]}>{PRIORITY[lang][o.pri]}</Pill>{isHeld(o)&&<Pill tone="crit">{HELD[lang]}</Pill>}</p>
  {o.crit&&o.crit!=="Acknowledged"&&<div className={css.crit}><TriangleAlert aria-hidden="true"/>{t.criticalShort}: {CRIT[lang][o.crit].toLowerCase()}</div>}
  <dl className={css.kv}>
   <div><dt>{t.question}</dt><dd>{o.question||"—"}</dd></div>
   <div><dt>{t.orderedBy}</dt><dd>{o.requesterName||(lang==="fr"?"Nom non enregistré":"Name not registered")}</dd></div>
   <div><dt>{t.slot}</dt><dd>{o.st==="To schedule"||o.st==="New"||o.st==="No show"?t.notScheduled:o.st==="Arrived"?when(o.arrivedAt):slot||"—"}</dd></div>
     {(o.noShowCount??0)>0&&<div><dt>{t.missedCount}</dt><dd>{o.noShowCount}</dd></div>}
    {o.returnReason&&<div><dt>{t.returnedBecause}</dt><dd>{stateLabel(o.returnReason,lang)}</dd></div>}
    {o.vettingProtocol&&<div><dt>{t.protocol}</dt><dd>{o.vettingProtocol}</dd></div>}
    {o.releasedAt&&<div><dt>{t.releasedTab}</dt><dd>{when(o.releasedAt)}{o.releaseCollectorName?" · "+o.releaseCollectorName:""}</dd></div>}
    {holdsOlderReport(o)&&<div><dt>{t.verified}</dt><dd><strong>{olderReportWords(o,lang==="fr")}</strong></dd></div>}
   <div><dt>{t.safety}</dt><dd>{o.screening==="PENDING_REVIEW"?t.needsReview:o.screening==="CLEARED"||o.screening==="REVIEW_APPROVED"?t.cleared:o.screening?t.notScreened:"—"}</dd></div>
   <div><dt>{t.payment}</dt><dd>{paymentKind(o)?paymentWords(o,"imaging",lang==="fr"):t.notRead}</dd></div>
  </dl>
  {/* A form belongs to one order: ticks made for one patient never stay for the next. */}
  <div data-side-form="" style={{display:"contents"}}><Fragment key={rowOf(o)}>{form}</Fragment></div>
   {(!form||o.st==="To schedule"||o.st==="New"||o.st==="Ready"||o.st==="Arrived")&&step&&<StepButton step={step} o={o} primary/>}
  <GoButton href={openHref(o)} icon={Eye} label={t.open} primary={!step}/>
 </div>;
}

// ---------------- pages built from the requests list ----------------
type SchedBooking={startsAt?:string;endsAt?:string;bookingId?:string;requestId?:string;accessionNumber?:string;patientId?:string;procedureDisplay?:string;modalityCode?:string;priority?:string};
/** The hour on the clock of the hospital; the text of the service until its time zone is read. */
const clockOf=(v:string)=>facilityClock(v)||v.slice(11,16);
type ScheduleGrid={day?:string;zone?:string;rooms:{resourceRef:string;bookings:SchedBooking[]}[];unbooked?:Row[]};
function Schedule(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].schedule;
 const {lists,gate,load,reading}=useImaging(["requests"]);
 const [day,setDay]=useState(()=>facilityToday());
 const [grid,setGrid]=useState<ScheduleGrid|null|undefined>(undefined);
 const loadGrid=useCallback(async()=>{const r=await imaging<ScheduleGrid>("GET","schedule?day="+day);setGrid(r.ok?r.data:null);},[day]);
 useEffect(()=>{void loadGrid();},[loadGrid]);
 const [places,setPlaces]=useState<SchedulingRow[]|null>(null);
 useEffect(()=>{let live=true;void scheduling<SchedulingRow[]>("GET","resources",{query:{limit:100}}).then(r=>{if(live&&r.ok&&Array.isArray(r.data))setPlaces(r.data);});return()=>{live=false;};},[]);
 const waiting=lists.requests?byPriority(lists.requests.map(fromRow).filter(o=>o.st==="To schedule"||o.st==="New"||o.st==="No show")):null;
 const gridIds=[...(grid?.rooms??[]).flatMap(r=>r.bookings.flatMap(b=>b.patientId?[b.patientId]:[])),...((grid?.unbooked??[]) as Row[]).map(b=>b.patientId)];
 const identities=usePatientIdentities([...new Set([...(waiting??[]).map(o=>o.patientId),...gridIds])]);
 if(gate!=="open")return <ImagingShell><Head variant="imaging" icon={CalendarDays} title={title} sub={sub}/><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></ImagingShell>;
 const rooms=grid?.rooms??[];
 const hours=[...new Set(rooms.flatMap(r=>r.bookings.flatMap(b=>b.startsAt?[clockOf(b.startsAt)]:[])))].sort();
 // The grid names a room by its scheduling id. Its name is in the scheduling list; a room that list does not give keeps a plain word and a number, never the id.
 const roomName=(r:{resourceRef:string})=>{const found=places?.find(x=>x.id===r.resourceRef);return found?serviceName(found,lang):/^[0-9a-f]{8}-/i.test(r.resourceRef)?(lang==="fr"?"Salle ":"Room ")+(rooms.findIndex(x=>x.resourceRef===r.resourceRef)+1):r.resourceRef;};
 const atHour=(room:ScheduleGrid["rooms"][number],h:string)=>room.bookings.filter(b=>!!b.startsAt&&clockOf(b.startsAt)===h);
 return <ImagingShell>
  <Head variant="imaging" icon={CalendarDays} title={title} sub={sub} actions={<><label className={css.filter}><span style={{whiteSpace:"nowrap"}}>{t.day}</span><DateInput className={css.select} type="date" value={day} onChange={e=>setDay(e.target.value)} aria-label={t.day}/></label>
   <ImagingPrintDoc lang={lang} label={["Print list","Imprimer la liste"][lang==="fr"?1:0]} title={title} period={hospitalTime(day+"T12:00:00Z",{part:"date"})} head={[t.time,t.roomLabel,t.order,t.exam,t.patient]} lines={rooms.flatMap(room=>room.bookings.map(b=>({key:b.bookingId??room.resourceRef+(b.startsAt??"")+(b.accessionNumber??""),
    cells:[b.startsAt?clockOf(b.startsAt):"—",roomName(room),b.accessionNumber??"—",b.procedureDisplay??"—",b.patientId?(identities[b.patientId]?.name??"—")+" · "+recordNumber(b.patientId):"—"]}))).sort((a,b)=>a.cells[0].localeCompare(b.cells[0]))}/></>}/>
  <div className={cx(css.card,css.flush)}>
   {grid===undefined?<Line>{t.loading}</Line>
    :grid===null?<StateMessage kind="unavailable" lang={lang} message={t.retryList} onRetry={()=>void loadGrid()}/>
    :rooms.length===0?<><Table caption={title} cols={[t.time]} rows={[]}/><Empty>{lang==="fr"?"Aucune salle n’est encore ouverte aux rendez-vous. Le chef du service l’ajoute dans Approbations. Un patient présent peut être reçu sans rendez-vous depuis la file des arrivées, si l’hôpital le permet.":"No room is open for bookings yet. The head of the department adds it under Approvals. A patient who is here can be checked in without a booking from the arrival queue, if the hospital allows it."}</Empty></>
    :hours.length===0?<><Table caption={title} cols={[t.time,...rooms.map(roomName)]} rows={[]}/><Empty>{t.nothingWaiting}</Empty></>
    :<Table caption={title} cols={[t.time,...rooms.map(roomName)]} rows={hours.map(h=>({key:h,cells:[h,...rooms.map(room=>{const bs=atHour(room,h);return bs.length?<span key={room.resourceRef}>{bs.map(b=><span key={b.bookingId??b.accessionNumber}><b>{b.accessionNumber??""}</b> {b.procedureDisplay??""}<small className={css.sub}>{b.patientId?(identities[b.patientId]?.name??recordNumber(b.patientId)):""}</small>{b.requestId&&<GoButton row href={recordPath("imagingRequest",b.requestId)??screenPath("M12-S01")} icon={Eye} label={t.open}/>}</span>)}</span>:"—";})]}))}/>}
  </div>
  <div className={css.grid2}>
   <Card id="sched-wait" title={t.waitingToSchedule}>{waiting===null?<Line>{reading?t.loading:lang==="fr"?"Cette liste n'a pas pu être lue.":"This list could not be read."}</Line>:waiting.length===0?<Line>{t.nothingWaiting}</Line>:
    <Table caption={t.waitingToSchedule} cols={[t.patient,t.exam,t.priority,""]} rows={waiting.map(o=>({key:o.id,cells:[<Who key="w" o={o} who={identities[o.patientId]} lang={lang}/>,o.exam,
     <Pill key="p" tone={PRIORITY_TONE[o.pri]}>{PRIORITY[lang][o.pri]}</Pill>,<GoButton key="s" row href={screenPath("M12-S03")} onClick={()=>carry(o.id)} icon={CalendarPlus} label={t.schedule}/>]}))}/>}</Card>
   <Card id="sched-booked" title={t.bookedByMachine}>{grid===undefined?<Line>{t.loading}</Line>:grid===null?<Line>{t.retryList}</Line>:rooms.length===0?<Line>{t.noData}</Line>:<Bars label={t.bookedByMachine} data={rooms.map(r=>[roomName(r),r.bookings.length])}/>}</Card>
  </div>
 </ImagingShell>;
}

function NewOrder(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang]["new-order"],mayRequest=useMayRead("imagingRequest");
 return <ImagingShell>
  <Head variant="imaging" icon={FilePlus} title={title} sub={sub}/>
  <Card id="how-orders" title={t.howOrdersArrive}>{mayRequest?<><p>{t.howOrdersArriveText}</p>
   <GoButton primary href={screenPath("M12-S02")} icon={FilePlus} label={t.registerOrder}/></>
    :<><p>{lang==="fr"?"La demande du médecin arrive de la consultation directement dans la file. Votre poste n’enregistre pas de demande : pour une demande papier, adressez-vous à un médecin.":"A doctor's order from the consultation reaches the request queue directly. Your job does not register orders: for a paper request, ask a doctor."}</p>
   <GoButton href={imagingHref("request-queue")} icon={Inbox} label={TITLES[lang]["request-queue"][0]}/></>}</Card>
 </ImagingShell>;
}

/** Imaging patients: the requests grouped by patient, with their dose records. */
function Patients(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].patients;
 const {lists,gate,load,reading}=useImaging(["requests","dose"]);
 const orders=lists.requests?lists.requests.map(fromRow):null;
 const people=useMemo(()=>{if(!orders)return null;const m=new Map<string,Ord[]>();orders.forEach(o=>m.set(o.patientId,[...(m.get(o.patientId)??[]),o]));return [...m];},[orders]);
 const identities=usePatientIdentities((people??[]).map(([id])=>id));
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[sort,setSort]=useState("");
 /** The patient whose examinations are shown under the list. */
 const [openId,setOpenId]=useState(""),cards=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(openId){cards.current?.scrollIntoView({block:"start"});cards.current?.focus();}},[openId]);
 if(gate!=="open")return <ImagingShell><Head variant="imaging" icon={Users} title={title} sub={sub}/><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></ImagingShell>;
 const sexOf=(id:string)=>{const s=identities[id]?.sex;return s==="female"||s==="F"?"F":s==="male"||s==="M"?"M":"";};
 const all=people??[];const n=q.trim().toLowerCase();
 const by:SortBy<[string,Ord[]]>=[[t.patient,([id])=>identities[id]?.name??recordNumber(id)],[t.sex,([id])=>sexOf(id)],[t.age,([id])=>identities[id]?.age],[t.orders,([,os])=>os.length]];
 const shown=sorted(tab==="ins"?[]:all.filter(([id])=>(tab==="all"||sexOf(id)===tab)&&(!n||[(identities[id]?.name??""),recordNumber(id)].join(" ").toLowerCase().includes(n))),by,sort);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const shownPatient=n&&shown.length===1?shown[0]:all.find(([id])=>id===openId);
 return <ImagingShell>
  <Head variant="imaging" icon={Users} title={title} sub={sub} actions={<ImagingPrintDoc lang={lang} label={["Print list","Imprimer la liste"][lang==="fr"?1:0]} title={title} filters={[tab==="F"?t.female:tab==="M"?t.male:"",q.trim()].filter(Boolean)} head={[t.patient,lang==="fr"?"Numéro":"Number",t.sex,t.age,t.orders]} lines={shown.map(([id,os])=>({key:id,
   cells:[identities[id]?.name??"—",recordNumber(id),sexOf(id)==="F"?t.female:sexOf(id)==="M"?t.male:t.notRecorded,identityAge(identities[id],lang)||"—",String(os.length)]}))}/>}/>
  <Tabs label={t.sex} active={tab} onChange={k=>{setTab(k);setPg(1);}} items={[{key:"all",label:t.all,count:people?all.length:undefined},{key:"F",label:t.female,count:people?all.filter(([id])=>sexOf(id)==="F").length:undefined},{key:"M",label:t.male,count:people?all.filter(([id])=>sexOf(id)==="M").length:undefined},{key:"ins",label:t.insured}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/><SortSelect lang={lang} sort={sort} onSort={s=>{setSort(s);setPg(1);}} labels={by.map(x=>x[0])}/></div>
  <div className={cx(css.card,css.flush)}>
   {people===null?unreadLine(lang,t,()=>void load(),reading)
    :tab==="ins"?<><Table caption={title} cols={[t.patient,t.sex,t.age,t.cover,t.orders,t.action]} rows={[]}/><Empty>{lang==="fr"?"La prise en charge se lit par demande dans Paiement et prise en charge.":"Cover is read per order in Payment and cover."}</Empty><GoButton href={imagingHref("payment-and-cover")} icon={Banknote} label={t.readPayment}/></>
    :shown.length===0?<><Table caption={title} cols={[t.patient,t.sex,t.age,t.cover,t.orders,t.action]} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:t.nothingWaiting}</Empty></>
    :<Table caption={title} cols={[t.patient,t.sex,t.age,t.cover,t.orders,t.action]} numeric={[2,4]} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(([id,os])=>({key:id,cells:[
     <span key="n"><b>{identities[id]?.name??"—"}</b><small className={css.sub}>{recordNumber(id)}</small></span>,
     sexOf(id)==="F"?t.female:sexOf(id)==="M"?t.male:t.notRecorded,identityAge(identities[id],lang)||"—","—",os.length,pickButton(t.open,Eye,()=>{setOpenId(id);if(openId===id)cards.current?.scrollIntoView({block:"start"});},"o")]}))}/>}
   <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
  </div>
  {/* Drawing order: the patient list first; the per-patient cards follow it (visual pass 19 Dec). */}
  <div ref={cards} tabIndex={-1} role="group" aria-label={t.patient}><PatientExtras lang={lang} patient={shownPatient?(()=>{const [id,os]=shownPatient;const dose=lists.dose?lists.dose.filter(d=>d.patientId===id):null;
   return {name:identities[id]?.name??"—",number:recordNumber(id),sexAge:(sexOf(id)==="F"?t.female:sexOf(id)==="M"?t.male:t.notRecorded)+(identityAge(identities[id],lang)?" · "+identityAge(identities[id],lang):""),
    orders:os.map(o=>({id:o.id,acc:o.acc,exam:o.exam,status:STATUS[lang][o.st],at:o.at,href:openHref(o)})),
    radiating:dose?dose.filter(d=>d.modalityCode!=="US").length:null,ultrasound:dose?dose.filter(d=>d.modalityCode==="US").length:null};})():null}/></div>
 </ImagingShell>;
}

// ---------------- read-only money reads, joined to the orders (M19 through its own BFF) ----------------
type PayRow={o:Ord;account:BillingAccount|null;clearance:ClearanceRead|null;clearanceFailure:string|null;price:string;accountFailure:string|null};
async function buildPaymentRows(orders:Ord[],tariffs:TariffRead|null,lang:Lang):Promise<PayRow[]>{
 const {accounts,failure}=await readBillingAccounts();
 const byPatient=new Map<string,BillingAccount[]>();
 (accounts??[]).forEach(a=>byPatient.set(a.patientRef,[...(byPatient.get(a.patientRef)??[]),a]));
 // The account of the visit of this order only: another visit of the patient says nothing about this examination.
 const match=(o:Ord)=>(byPatient.get(o.patientId)??[]).find(a=>a.encounterRef&&o.encounterId&&a.encounterRef===o.encounterId)??null;
 const ids=[...new Set(orders.map(o=>match(o)?.accountId).filter((x):x is string=>!!x))];
 const clears=new Map<string,{clearance:ClearanceRead|null;failure:string|null}>();
 await Promise.all(ids.map(async id=>{clears.set(id,await readClearance(id));}));
 const decimals=tariffs?.decimals??{};
 return orders.map(o=>{
  const account=match(o),cl=account?clears.get(account.accountId):undefined;
  const line=(tariffs?.lines??[]).find(x=>x.sourceCode===o.procedureCode);
  return {o,account,clearance:cl?.clearance??null,clearanceFailure:cl?.failure??null,price:line?formatMinor(line.minor,line.currency,decimals,lang):"—",accountFailure:failure};
 });
}
function useTariffs(){
 const [tariffs,setTariffs]=useState<TariffRead|undefined>(undefined);
 const load=useCallback(async()=>{setTariffs(await readImagingTariffs());},[]);
 useEffect(()=>{void load();},[load]);
 return {tariffs,load};
}
function usePaymentRows(orders:Ord[]|null,tariffs:TariffRead|null|undefined,lang:Lang){
 const [rows,setRows]=useState<PayRow[]|null>(null);
 // What the order says of its payment is part of the key: once the cashier is paid, the row changes with the next refresh.
 const key=orders?orders.map(o=>[o.id,o.paymentState,o.paysLater,o.version].join(":")).join(","):"";
 useEffect(()=>{let live=true;if(!orders){setRows(null);return;}
  void buildPaymentRows(orders,tariffs??null,lang).then(r=>{if(live)setRows(r);});return()=>{live=false;};
 },[key,tariffs,lang]); // eslint-disable-next-line react-hooks/exhaustive-deps -- the orders and their payment are the invalidation key
 return rows;
}
/** What is said of the payment of an order: what the order itself says, as its list does; the account of the same visit only when
 * the order carries nothing. */
const payText=(r:PayRow,lang:Lang,t:ImagingText)=>paymentKind(r.o)?paymentWords(r.o,"imaging",lang==="fr"):r.clearance?stateLabel(r.clearance.state,lang):r.account?t.notRead
 :r.accountFailure===MONEY_NOT_FOR_JOB?(lang==="fr"?"Non montré à votre poste":"Not shown to your job"):t.noAccountLine;
/** Settled or not, by the same source as payText; null when nobody said. Covered: an insurer, a credit or an exemption carries it. */
const paySettled=(r:PayRow)=>{const k=paymentKind(r.o);return k?k==="paid":r.clearance?r.clearance.cleared:null;};
const payCovered=(r:PayRow)=>paymentKind(r.o)?["INSURED","EXEMPT"].includes(String(r.o.paymentState)):r.clearance?.state==="INSURED"||(r.clearance?.insuredMinor??0)>0;
const payPaid=(r:PayRow)=>paymentKind(r.o)?paySettled(r)===true&&!payCovered(r):r.clearance?.state==="PAID";
const doseText=(r:DoseRow,lang:Lang)=>[r.ctdiVolMgy&&"CTDIvol "+r.ctdiVolMgy+" mGy",r.dlpMgyCm&&"DLP "+r.dlpMgyCm+" mGy·cm",r.dapGyCm2&&"DAP "+r.dapGyCm2+" Gy·cm²",r.fluoroSeconds?"fluoro "+r.fluoroSeconds+" s":""].filter(Boolean).join(", ")||"—";
const contrastText=(r:DoseRow,lang:Lang)=>r.contrastGiven===true?[r.contrastAgent,r.contrastVolumeMl&&r.contrastVolumeMl+" mL"].filter(Boolean).join(" "):r.contrastGiven===false?(lang==="fr"?"aucun produit":"no contrast"):"—";
function doseLines(rows:DoseRow[],patientOf:(id:string)=>string,lang:Lang,t:ImagingText):PrintLine[]{
 return rows.map(r=>({key:r.acquisitionId??r.requestId,cells:[when(r.performedAt),r.accessionNumber,patientOf(r.patientId),r.procedureDisplay,doseText(r,lang),contrastText(r,lang)]}));
}
function GateHead({page,lang,t,gate,onRetry,actions}:{page:ImagingPage;lang:Lang;t:ImagingText;gate:Gate;onRetry:()=>void;actions?:ReactNode}){
 if(gate==="open")return null;
 const [title,sub]=TITLES[lang][page];
 return <ImagingShell><Head variant="imaging" icon={PAGE_ICON[page]} title={title} sub={sub} actions={actions}/><GateMessage gate={gate} lang={lang} onRetry={onRetry}/></ImagingShell>;
}
const unreadLine=(lang:Lang,t:ImagingText,onRetry:()=>void,reading=false)=>reading?<StateMessage kind="loading" lang={lang} message={t.loading}/>:<StateMessage kind="unavailable" lang={lang} message={t.retryList} onRetry={onRetry}/>;
const pickButton=(label:string,Ic:Icon,onClick:()=>void,key="pick")=><button key={key} type="button" className={cx("button-secondary",css.rowBtn)} onClick={onClick}><Ic aria-hidden="true"/><span>{label}</span></button>;

// ---------------- dose log, repeat and reject, machines, maintenance, badges, stock ----------------
/** The person who did or wrote down the work, as drawn: not the doctor who asked for it. */
const BY:Record<Lang,string>={en:"By",fr:"Par"};
/** A row button of these lists opens the form of that row in the side panel: the panel comes into view (a phone shows it below the list) and its form gets the focus. */
function useSidePanel(pick:(id:string)=>void){
 const side=useRef<HTMLElement>(null),[asked,setAsked]=useState("");
 useEffect(()=>{if(!asked)return;
  const box=side.current;box?.scrollIntoView({block:"nearest"});
  (box?.querySelector<HTMLElement>("form :is(input,select,textarea):not(:disabled)")??box?.querySelector<HTMLElement>("a[href],button:not(:disabled)"))?.focus();setAsked("");
 },[asked]);
 return {side,choose:(id:string)=>{pick(id);setAsked(id);}};
}
function DoseLogPage(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang]["radiation-dose-log"];
 const {lists,gate,load,reading}=useImaging(["dose"]);
 const staff=useStaffNames();
 const rows=lists.dose??null;
 const ids=[...new Set((rows??[]).map(r=>r.patientId))];const identities=usePatientIdentities(ids);
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[sort,setSort]=useState("");
 const gatePage=<GateHead page="radiation-dose-log" lang={lang} t={t} gate={gate} onRetry={()=>void load()}/>;
 if(gate!=="open")return gatePage;
 const all=rows??[];const n=q.trim().toLowerCase();
 const test=(r:DoseRow)=>tab==="all"||(tab==="XR"&&modOf(r.modalityCode)==="XR")||(tab==="CT"&&modOf(r.modalityCode)==="CT");
 const nameOf=(id:string)=>identities[id]?.name??recordNumber(id);
 const by:SortBy<DoseRow>=[[t.order,r=>r.accessionNumber],[t.patient,r=>nameOf(r.patientId)],[t.exam,r=>r.procedureDisplay],[t.doseLabel,r=>doseText(r,lang)],[BY[lang],r=>(r.performedName||staffName(staff,r.performedBy,lang))]];
 const shown=sorted(all.filter(r=>test(r)&&(!n||[r.accessionNumber,r.procedureDisplay,nameOf(r.patientId)].join(" ").toLowerCase().includes(n))),by,sort);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 // Drawing columns (8-imaging INTEGRATION): Order · Patient · Examination · Dose · By · Action. The date sits under the order and the contrast under the dose.
 const cols=[t.order,t.patient,t.exam,t.doseLabel,BY[lang],t.action];
 const printLines=doseLines(shown,nameOf,lang,t);
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON["radiation-dose-log"]} title={title} sub={sub} actions={<ImagingPrintDoc lang={lang} label={lang==="fr"?"Imprimer le registre des doses":"Print dose register"} title={lang==="fr"?"Registre des doses":"Dose register"} head={[t.date,t.order,t.patient,t.exam,t.doseLabel,t.contrastAgentWord]} lines={printLines}/>}/>
  <Tabs label={t.modalityLabel} active={tab} onChange={k=>{setTab(k);setPg(1);}} items={[{key:"all",label:t.all,count:rows?all.length:undefined},{key:"XR",label:t.xray,count:rows?all.filter(r=>modOf(r.modalityCode)==="XR").length:undefined},{key:"CT",label:t.ct,count:rows?all.filter(r=>modOf(r.modalityCode)==="CT").length:undefined}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/><SortSelect lang={lang} sort={sort} onSort={s=>{setSort(s);setPg(1);}} labels={by.map(x=>x[0])}/></div>
  <div className={cx(css.card,css.flush)}>
   {rows===null?unreadLine(lang,t,()=>void load(),reading)
    :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:(lang==="fr"?"Rien n’est encore enregistré.":"Nothing is recorded yet.")}</Empty></>
    :<Table caption={title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(r=>({key:r.acquisitionId??r.requestId,cells:[
      <span key="o"><b>{r.accessionNumber}</b><small className={css.sub}>{when(r.performedAt)}</small></span>,
      <span key="p"><b>{nameOf(r.patientId)}</b><small className={css.sub}>{recordNumber(r.patientId)}</small></span>,r.procedureDisplay,
      <span key="d">{doseText(r,lang)}<small className={css.sub}>{contrastText(r,lang)}</small></span>,(r.performedName||staffName(staff,r.performedBy,lang)),
      <GoButton key="a" row href={recordPath("imagingRequest",r.requestId)??screenPath("M12-S01")} icon={Eye} label={t.open}/>]}))}/>}
   <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
  </div>
  {all.length>0&&<Card id="dose-by-type" icon={ChartColumn} title={t.ordersByExam}><Bars label={t.ordersByExam} data={count(all,r=>r.procedureDisplay)}/></Card>}
 </ImagingShell>;
}
/** Repeated and rejected pictures, set against the examinations done. */
function RepeatRejectPage(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang]["repeat-and-reject"];
 const {lists,gate,load,reading}=useImaging(["repeats","requests"]);
 const staff=useStaffNames();
 // A repeat belongs to a scan that was done: the scanning queue holds the scans still to do, which the service refuses here.
 const rows=lists.repeats??null,acquired=lists.requests?lists.requests.filter(r=>!r.cancelledAt&&["ACQUIRED","REPORTED","VERIFIED"].includes(r.lifecycleState)):null;
 const ids=[...new Set([...(rows??[]).map(r=>r.patientId),...(acquired??[]).map(r=>r.patientId)])];const identities=usePatientIdentities(ids);
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[sort,setSort]=useState(""),[selReq,setSelReq]=useState("");
 if(gate!=="open")return <GateHead page="repeat-and-reject" lang={lang} t={t} gate={gate} onRetry={()=>void load()}/>;
 const all=rows??[];const n=q.trim().toLowerCase();
 const test=(r:RepeatRow)=>tab==="all"||(tab==="XR"&&modOf(r.modalityCode)==="XR")||(tab==="CT"&&modOf(r.modalityCode)==="CT")||(tab==="US"&&modOf(r.modalityCode)==="US");
 const nameOf=(id:string)=>identities[id]?.name??recordNumber(id);
 const by:SortBy<RepeatRow>=[[lang==="fr"?"Entrée":"Entry",r=>r.recordedAt],[t.order,r=>r.accessionNumber],[t.modalityLabel,r=>MODALITY[lang][modOf(r.modalityCode)]],[t.reasonLabel,r=>stateLabel(r.reasonCode,lang)],[BY[lang],r=>(r.recordedName||staffName(staff,r.recordedBy,lang))]];
 const shown=sorted(all.filter(r=>test(r)&&(!n||[r.accessionNumber,r.procedureDisplay,stateLabel(r.reasonCode,lang),nameOf(r.patientId)].join(" ").toLowerCase().includes(n))),by,sort);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 // Drawing columns: Entry · Order · Modality · Reason · By · Action. The entry is dated; the rejected count sits under the reason.
 const cols=[lang==="fr"?"Entrée":"Entry",t.order,t.modalityLabel,t.reasonLabel,BY[lang],t.action];
 const printLines=shown.map(r=>({key:r.repeatId,cells:[when(r.recordedAt),r.accessionNumber,MODALITY[lang][modOf(r.modalityCode)],stateLabel(r.reasonCode,lang),String(r.rejectedCount),(r.recordedName||staffName(staff,r.recordedBy,lang))]}));
 const chosen=selReq||acquired?.[0]?.requestId||"";
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON["repeat-and-reject"]} title={title} sub={sub} actions={<><ImagingPrintDoc lang={lang} label={lang==="fr"?"Imprimer l'analyse":"Print analysis"} title={lang==="fr"?"Analyse des reprises et rejets":"Repeat and reject analysis"} head={[t.date,t.order,t.modalityLabel,t.reasonLabel,t.countLabel,BY[lang]]} lines={printLines}/>
   <FormButton lang={lang} label={["Log repeat or reject","Noter une reprise ou un rejet"]} icon={Repeat}>
   {acquired===null?<Line>{lists.requests===undefined?t.loading:t.retryList}</Line>:acquired.length===0?<Line>{lang==="fr"?"Aucun examen n’a encore été réalisé : il n’y a rien à reprendre.":"No examination has been done yet, so there is nothing to repeat."}</Line>:<>
    <label className={css.filter}>{t.repeatOrder}<select className={css.select} value={chosen} onChange={e=>setSelReq(e.target.value)}>{acquired.map(r=><option key={r.requestId} value={r.requestId}>{r.accessionNumber} · {r.procedureDisplay}</option>)}</select></label>
    {chosen&&<RepeatForm key={chosen} requestId={chosen} lang={lang} t={t} onDone={()=>void load()}/>}
   </>}</FormButton></>}/>
  <Tabs label={t.modalityLabel} active={tab} onChange={k=>{setTab(k);setPg(1);}} items={[{key:"all",label:t.all,count:rows?all.length:undefined},{key:"XR",label:t.xray,count:rows?all.filter(r=>modOf(r.modalityCode)==="XR").length:undefined},{key:"CT",label:t.ct,count:rows?all.filter(r=>modOf(r.modalityCode)==="CT").length:undefined},{key:"US",label:t.ultrasound,count:rows?all.filter(r=>modOf(r.modalityCode)==="US").length:undefined}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/><SortSelect lang={lang} sort={sort} onSort={s=>{setSort(s);setPg(1);}} labels={by.map(x=>x[0])}/></div>
  <div className={cx(css.card,css.flush)}>
   {rows===null?unreadLine(lang,t,()=>void load(),reading)
    :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:(lang==="fr"?"Rien n’est encore enregistré.":"Nothing is recorded yet.")}</Empty></>
    :<Table caption={title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(r=>({key:r.repeatId,cells:[
      when(r.recordedAt),<span key="o"><b>{r.accessionNumber}</b><small className={css.sub}>{nameOf(r.patientId)}</small></span>,MODALITY[lang][modOf(r.modalityCode)],
      <span key="r">{stateLabel(r.reasonCode,lang)}<small className={css.sub}>{t.countLabel}: {r.rejectedCount}</small></span>,(r.recordedName||staffName(staff,r.recordedBy,lang)),
      <GoButton key="a" row href={recordPath("imagingRequest",r.requestId)??screenPath("M12-S01")} icon={Eye} label={t.open}/>]}))}/>}
   <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
  </div>
  {all.length>0&&<div className={css.grid}>
   <Card id="repeat-reason" icon={ChartColumn} title={t.byReason}><Bars label={t.byReason} data={count(all,r=>stateLabel(r.reasonCode,lang))}/></Card>
   <Card id="repeat-by" icon={ChartColumn} title={t.byRadiographer}><Bars label={t.byRadiographer} data={count(all,r=>(r.recordedName||staffName(staff,r.recordedBy,lang)))}/></Card>
  </div>}
 </ImagingShell>;
}
const machineStateTone=(s:string):"ok"|"warn"|"urg"|"rou"=>s==="IN_SERVICE"?"ok":s==="RESTRICTED"?"warn":s==="OUT_OF_SERVICE"?"urg":"rou";
const machineStateWord=(s:string,t:ImagingText)=>s==="IN_SERVICE"?t.inService:s==="RESTRICTED"?t.restricted:s==="OUT_OF_SERVICE"?t.outOfService:stateLabel(s,t===T.fr?"fr":"en");
function MachinesPage(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang]["rooms-and-machines"];
 const {lists,gate,load,reading}=useImaging(["machines","maintenance"]);
 const rows=lists.machines??null;
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[sort,setSort]=useState(""),[sel,setSel]=useState<string|null>(null);
 const {side,choose}=useSidePanel(setSel),mayAdd=useMayRead("imagingDraft"),mayChange=useMayRead("imagingApprove");
 if(gate!=="open")return <GateHead page="rooms-and-machines" lang={lang} t={t} gate={gate} onRetry={()=>void load()}/>;
 const all=rows??[];const n=q.trim().toLowerCase();
 const by:SortBy<(typeof all)[number]>=[[t.machineWord,m=>m.name],[t.roomLabel,m=>m.room],["Type",m=>m.modalityCode],[lang==="fr"?"Prochain entretien":"Next service",m=>m.nextServiceDate],[t.stateLabel,m=>machineStateWord(m.stateCode,t)]];
 const shown=sorted(all.filter(m=>(tab==="all"||m.stateCode===tab)&&(!n||[m.name,m.code,m.room,m.modalityCode].join(" ").toLowerCase().includes(n))),by,sort);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const picked=shown.find(m=>m.machineId===sel)??shown[0];
 const work=picked&&lists.maintenance?lists.maintenance.filter(r=>r.machineId===picked.machineId&&["OPEN","PLANNED","DUE"].includes(r.stateCode)):null;
 const cols=[t.machineWord,t.roomLabel,"Type",lang==="fr"?"Prochain entretien":"Next service",t.stateLabel,t.action];
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON["rooms-and-machines"]} title={title} sub={sub} actions={<><PrintListLink list="imaging-rooms-machines" className={cx("button-secondary",css.btn)}/>{mayAdd?<FormButton primary lang={lang} label={["Add machine","Ajouter un appareil"]} icon={Plus}><MachineForm lang={lang} t={t} onDone={()=>void load()}/></FormButton>:null}</>}/>
  <Tabs label={t.stateLabel} active={tab} onChange={k=>{setTab(k);setPg(1);setSel(null);}} items={[{key:"all",label:t.all,count:rows?all.length:undefined},{key:"IN_SERVICE",label:t.inService,count:rows?all.filter(m=>m.stateCode==="IN_SERVICE").length:undefined},{key:"RESTRICTED",label:t.restricted,count:rows?all.filter(m=>m.stateCode==="RESTRICTED").length:undefined},{key:"OUT_OF_SERVICE",label:t.outOfService,count:rows?all.filter(m=>m.stateCode==="OUT_OF_SERVICE").length:undefined}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/><SortSelect lang={lang} sort={sort} onSort={s=>{setSort(s);setPg(1);}} labels={by.map(x=>x[0])}/></div>
  <div className={css.split}>
   <div className={cx(css.card,css.flush)}>
    {rows===null?unreadLine(lang,t,()=>void load(),reading)
     :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:(lang==="fr"?"Aucun appareil n’est encore enregistré. Un radiologue ou le chef du service l’ajoute dans Salles et appareils.":"No machine is registered yet. A radiologist or the head of the department adds it on Rooms and machines.")}</Empty></>
     :<Table caption={title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(m=>({key:m.machineId,cells:[
       <span key="m"><b>{m.name}</b><small className={css.sub}>{m.code}{m.model?" · "+m.model:""}</small></span>,m.room,
       <span key="t">{MODALITY[lang][modOf(m.modalityCode)]}<small className={css.sub}>{m.modalityCode}</small></span>,serviceDay(m.nextServiceDate),
       <Pill key="s" tone={machineStateTone(m.stateCode)}>{machineStateWord(m.stateCode,t)}</Pill>,
       pickButton(mayChange?t.changeState:t.open,mayChange?Wrench:Eye,()=>choose(m.machineId),"c")]}))}/>}
    <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
   </div>
   <aside ref={side} className={cx(css.card,css.side)} aria-label={t.machineWord}>{picked?<>
    <h2>{picked.name}</h2><p>{picked.code} · {picked.room}</p>
    <dl className={css.kv}>
     <div><dt>{t.modalityWord}</dt><dd>{picked.modalityCode}</dd></div>
     <div><dt>{t.modelLabel}</dt><dd>{picked.model||"—"}</dd></div>
     <div><dt>{t.serialLabel}</dt><dd>{picked.serialNumber||"—"}</dd></div>
     <div><dt>{t.nextService}</dt><dd>{serviceDay(picked.nextServiceDate)}</dd></div>
     <div><dt>{lang==="fr"?"Travaux et contrôles ouverts":"Open work and checks"}</dt><dd>{work===null?(lists.maintenance===undefined?t.loading:t.notRead):work.length===0?(lang==="fr"?"Aucun":"None"):work.map(r=><span key={r.recordId}>{r.title}<small className={css.sub}>{stateLabel(r.stateCode,lang)}{r.dueDate?" · "+r.dueDate:""}</small></span>)}</dd></div>
    </dl>
    {mayChange?<MachineStateForm key={picked.machineId} machineId={picked.machineId} lang={lang} t={t} onDone={()=>void load()}/>
     :<p>{lang==="fr"?"Le chef du service change l’état. En signalant une panne, l’appareil peut être retiré du service aussitôt.":"The head of the department changes the state. When you report a fault, the machine can be withdrawn at once."}</p>}
    <FormButton key={"fault"+picked.machineId} lang={lang} label={["Report a fault","Signaler une panne"]} icon={CircleAlert}><MaintenanceForm chosen={picked.machineId} machines={all.map(m=>({machineId:m.machineId,name:m.name,code:m.code,room:m.room}))} lang={lang} t={t} onDone={()=>void load()}/></FormButton>
   </>:<p>{t.selectRow}</p>}</aside>
  </div>
 </ImagingShell>;
}
const maintTone=(s:string):"ok"|"warn"|"urg"|"rou"=>s==="FAILED"?"urg":s==="PASSED"?"ok":s==="OPEN"||s==="DUE"?"warn":"rou";
function MaintenancePage(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang]["maintenance-and-qc"];
 const {lists,gate,load,reading}=useImaging(["maintenance","machines"]);
 const rows=lists.maintenance??null,machines=lists.machines??[];
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[sort,setSort]=useState(""),[sel,setSel]=useState<string|null>(null);
 const {side,choose}=useSidePanel(setSel);
 if(gate!=="open")return <GateHead page="maintenance-and-qc" lang={lang} t={t} gate={gate} onRetry={()=>void load()}/>;
 const all=rows??[];const n=q.trim().toLowerCase();
 const test=(r:MaintRow)=>tab==="all"||(tab==="open"&&r.kind==="WORK_ORDER"&&(r.stateCode==="OPEN"||r.stateCode==="PLANNED"))||(tab==="qc"&&r.kind==="QC_CHECK"&&r.stateCode==="DUE")||(tab==="done"&&(r.stateCode==="CLOSED"||r.stateCode==="PASSED"))||(tab==="failed"&&r.stateCode==="FAILED");
 const by:SortBy<MaintRow>=[[lang==="fr"?"Fiche":"Record",r=>r.reportedAt],[t.machineWord,r=>r.machineName],[lang==="fr"?"Objet":"What",r=>r.title],["Date",r=>r.dueDate],[t.stateLabel,r=>stateLabel(r.stateCode,lang)]];
 const shown=sorted(all.filter(r=>test(r)&&(!n||[r.title,r.machineName??"",stateLabel(r.stateCode,lang)].join(" ").toLowerCase().includes(n))),by,sort);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const picked=shown.find(r=>r.recordId===sel)??shown[0];
 const terminal=(r:MaintRow)=>r.stateCode==="CLOSED"||r.stateCode==="PASSED"||r.stateCode==="FAILED";
 const cols=[lang==="fr"?"Fiche":"Record",t.machineWord,lang==="fr"?"Objet":"What","Date",t.stateLabel,t.action];
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON["maintenance-and-qc"]} title={title} sub={sub} actions={<><ImagingPrintDoc lang={lang} label={["Print list","Imprimer la liste"][lang==="fr"?1:0]} title={title} filters={[tab==="open"?(lang==="fr"?"Bons de travail ouverts":"Work orders open"):tab==="qc"?(lang==="fr"?"Contrôles à faire":"QC due"):tab==="done"?t.doneWord:tab==="failed"?(lang==="fr"?"Échoué":"Failed"):"",q.trim()].filter(Boolean)} head={[cols[0],lang==="fr"?"Signalé le":"Recorded",t.machineWord,cols[2],cols[3],t.resultValue,t.stateLabel]} lines={shown.map(r=>({key:r.recordId,
   cells:[r.kind==="QC_CHECK"?t.qcCheck:t.workOrder,when(r.reportedAt),[r.machineName??"—",r.machineRoom].filter(Boolean).join(" · "),r.title,r.dueDate??"—",r.resultValue||"—",stateLabel(r.stateCode,lang)],tones:r.stateCode==="FAILED"?{6:"critical" as const}:r.stateCode==="OPEN"||r.stateCode==="DUE"?{6:"attention" as const}:undefined}))}/><FormButton primary lang={lang} label={["Report a fault","Signaler une panne"]} icon={CircleAlert}>{/* A fault belongs to a registered machine: without one the form could not be sent. */}{!machines.length?<Line>{lists.machines?(lang==="fr"?"Aucun appareil n’est encore enregistré. Un radiologue ou le chef du service l’ajoute dans Salles et appareils.":"No machine is registered yet. A radiologist or the head of the department adds it on Rooms and machines."):lists.machines===undefined?t.loading:t.retryList}</Line>:<MaintenanceForm machines={machines.map(m=>({machineId:m.machineId,name:m.name,code:m.code,room:m.room}))} lang={lang} t={t} onDone={()=>void load()}/>}</FormButton></>}/>
  <Tabs label={t.stateLabel} active={tab} onChange={k=>{setTab(k);setPg(1);setSel(null);}} items={[
   {key:"all",label:t.all,count:rows?all.length:undefined},
   {key:"open",label:lang==="fr"?"Bons de travail ouverts":"Work orders open",count:rows?all.filter(r=>r.kind==="WORK_ORDER"&&(r.stateCode==="OPEN"||r.stateCode==="PLANNED")).length:undefined},
   {key:"qc",label:lang==="fr"?"Contrôles à faire":"QC due",count:rows?all.filter(r=>r.kind==="QC_CHECK"&&r.stateCode==="DUE").length:undefined},
   {key:"done",label:t.doneWord,count:rows?all.filter(r=>r.stateCode==="CLOSED"||r.stateCode==="PASSED").length:undefined},
   {key:"failed",label:lang==="fr"?"Échoué":"Failed",count:rows?all.filter(r=>r.stateCode==="FAILED").length:undefined}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/><SortSelect lang={lang} sort={sort} onSort={s=>{setSort(s);setPg(1);}} labels={by.map(x=>x[0])}/></div>
  <div className={css.split}>
   <div className={cx(css.card,css.flush)}>
    {rows===null?unreadLine(lang,t,()=>void load(),reading)
     :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:lists.machines?.length===0?(lang==="fr"?"Aucun appareil n’est encore enregistré. Un radiologue ou le chef du service l’ajoute dans Salles et appareils.":"No machine is registered yet. A radiologist or the head of the department adds it on Rooms and machines."):(lang==="fr"?"Rien n’est encore enregistré.":"Nothing is recorded yet.")}</Empty></>
     :<Table caption={title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(r=>({key:r.recordId,cells:[
       <span key="t"><b>{r.kind==="QC_CHECK"?t.qcCheck:t.workOrder}</b><small className={css.sub}>{when(r.reportedAt)}</small></span>,
       <span key="m">{r.machineName??"—"}<small className={css.sub}>{r.machineCode??""}{r.machineRoom?" · "+r.machineRoom:""}</small></span>,
       r.title,r.dueDate??"—",
       <Pill key="s" tone={maintTone(r.stateCode)}>{stateLabel(r.stateCode,lang)}</Pill>,
       terminal(r)?"—":pickButton(t.updateRecord,Wrench,()=>choose(r.recordId),"u")]}))}/>}
    <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
   </div>
   <aside ref={side} className={cx(css.card,css.side)} aria-label={t.updateRecord}>{picked?<>
    <h2>{picked.kind==="QC_CHECK"?t.qcCheck+(lang==="fr"?" : ":": ")+picked.title:picked.title}</h2><p>{picked.machineName??"—"} · {picked.kind==="QC_CHECK"?t.qcCheck:t.workOrder}</p>
    <dl className={css.kv}>
     <div><dt>{t.stateLabel}</dt><dd>{stateLabel(picked.stateCode,lang)}</dd></div>
     <div><dt>{t.resultValue}</dt><dd>{picked.resultValue||"—"}</dd></div>
     <div><dt>{t.noteOptional}</dt><dd>{picked.note||"—"}</dd></div>
    </dl>
    {!terminal(picked)&&<MaintenanceUpdateForm key={picked.recordId} recordId={picked.recordId} kind={picked.kind} lang={lang} t={t} onDone={()=>void load()}/>}
   </>:<p>{t.selectRow}</p>}</aside>
  </div>
  {all.length>0&&<div className={css.grid}>
   <Card id="maint-state" icon={ChartColumn} title={t.byState}><Bars label={t.byState} data={count(all,r=>stateLabel(r.stateCode,lang))}/></Card>
   <Card id="maint-machine" icon={ChartColumn} title={t.byMachine}><Bars label={t.byMachine} data={count(all,r=>r.machineName??r.machineCode??"—")}/></Card>
  </div>}
 </ImagingShell>;
}
function BadgesPage(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang]["staff-dose-badges"];
 const {lists,gate,load,reading}=useImaging(["badges"]);
 const staff=useStaffNames();const post=useImagingPost();
 const rows=lists.badges??null;
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[sort,setSort]=useState(""),[busyId,setBusyId]=useState(""),[notice,setNotice]=useState("");
 const mayEnter=useMayRead("imagingApprove");
 if(gate!=="open")return <GateHead page="staff-dose-badges" lang={lang} t={t} gate={gate} onRetry={()=>void load()}/>;
 const all=rows??[];const n=q.trim().toLowerCase();
 const by:SortBy<BadgeRow>=[[lang==="fr"?"Dosimètre":"Badge",b=>b.badgeCode],[t.wearer,b=>(b.wearerName||staffName(staff,b.wearerId,lang))],[t.periodLabel,b=>b.periodLabel],[t.monthMsv,b=>b.monthMsv],[t.yearMsv,b=>b.yearMsv],[t.stateLabel,b=>b.stateCode]];
 const shown=sorted(all.filter(b=>(tab==="all"||b.stateCode===tab)&&(!n||[b.badgeCode,b.periodLabel,(b.wearerName||staffName(staff,b.wearerId,lang))].join(" ").toLowerCase().includes(n))),by,sort);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const cols=[lang==="fr"?"Dosimètre":"Badge",t.wearer,t.periodLabel,t.monthMsv,t.yearMsv,t.stateLabel,t.action];
 const send=async(b:BadgeRow)=>{if(busyId)return;setBusyId(b.badgeId);setNotice("");
  const r=await post("badges/"+b.badgeId+"/send-for-reading",{});setBusyId("");
  setNotice(r.ok?t.saved:refusedWith(t.refused,r.error,refusalText(r.error,lang)));if(r.ok)void load();};
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON["staff-dose-badges"]} title={title} sub={sub} actions={<>{mayEnter&&<FormButton primary lang={lang} label={["Enter readings","Saisir les lectures"]} icon={Plus}><BadgeForm lang={lang} t={t} onDone={()=>void load()}/></FormButton>}
   <ImagingPrintDoc lang={lang} label={lang==="fr"?"Imprimer le relevé":"Print statement"} title={lang==="fr"?"Relevé des dosimètres":"Badge statement"} head={[t.badgeCode,t.wearer,t.periodLabel,t.monthMsv,t.yearMsv,t.stateLabel]} lines={all.map(b=>({key:b.badgeId,cells:[b.badgeCode,(b.wearerName||staffName(staff,b.wearerId,lang)),b.periodLabel,String(b.monthMsv??"—"),String(b.yearMsv??"—"),b.stateCode==="WORN"?t.worn:t.sentForReading]}))}/></>}/>
  <Line>{t.badgeNote}</Line>
  {notice&&<p role="status" className={css.line}>{notice}</p>}
  <Tabs label={t.stateLabel} active={tab} onChange={k=>{setTab(k);setPg(1);}} items={[{key:"all",label:t.all,count:rows?all.length:undefined},{key:"WORN",label:t.worn,count:rows?all.filter(b=>b.stateCode==="WORN").length:undefined},{key:"SENT_FOR_READING",label:t.sentForReading,count:rows?all.filter(b=>b.stateCode==="SENT_FOR_READING").length:undefined}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/><SortSelect lang={lang} sort={sort} onSort={s=>{setSort(s);setPg(1);}} labels={by.map(x=>x[0])}/></div>
  <div className={cx(css.card,css.flush)}>
   {rows===null?unreadLine(lang,t,()=>void load(),reading)
    :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:(lang==="fr"?"Rien n’est encore enregistré.":"Nothing is recorded yet.")}</Empty></>
    :<Table caption={title} cols={cols} numeric={[3,4]} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(b=>({key:b.badgeId,cells:[
      <span key="b"><b>{b.badgeCode}</b><small className={css.sub}>{b.periodLabel}</small></span>,(b.wearerName||staffName(staff,b.wearerId,lang)),b.periodLabel,
      b.monthMsv??"—",b.yearMsv??"—",
      <Pill key="s" tone={b.stateCode==="WORN"?"ok":"warn"}>{b.stateCode==="WORN"?t.worn:t.sentForReading}</Pill>,
      b.stateCode==="WORN"&&mayEnter?pickButton(t.sendForReading,Send,()=>void send(b),"s"):"—"]}))}/>}
   <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
  </div>
  {all.length>0&&<Card id="badge-year" icon={ChartColumn} title={t.yearMsv}><Bars label={t.yearMsv} data={[...new Map(all.map(b=>[b.wearerId,[(b.wearerName||staffName(staff,b.wearerId,lang)),Number(b.yearMsv)||0] as [string,number]])).values()]}/></Card>}
 </ImagingShell>;
}
function ContrastPage(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang]["contrast-and-consumables"];
 const {lists,gate,load,reading}=useImaging(["stock"]);
 const rows=lists.stock??null;
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[sort,setSort]=useState(""),[sel,setSel]=useState<string|null>(null);
 const {side,choose}=useSidePanel(setSel),mayAdd=useMayRead("imagingDraft");
 if(gate!=="open")return <GateHead page="contrast-and-consumables" lang={lang} t={t} gate={gate} onRetry={()=>void load()}/>;
 const all=rows??[];const n=q.trim().toLowerCase();
 const low=(s:StockRow)=>s.onHand<=s.minimum;
 const expired=lotExpired;
 const stockState=(s:StockRow)=>expired(s)?(lang==="fr"?"Périmé":"Expired"):low(s)?t.lowStock:"OK";
 const by:SortBy<StockRow>=[[t.itemName,s=>s.name],[t.itemKind,s=>s.kind],[t.onHandLabel,s=>s.onHand],[t.minimumLabel,s=>s.minimum],[lang==="fr"?"Lot et expiration":"Lot and expiry",s=>s.expiryDate],[t.stateLabel,s=>expired(s)?0:low(s)?1:2]];
 const shown=sorted(all.filter(s=>(tab==="all"||s.kind===tab||(tab==="LOW"&&low(s)))&&(!n||[s.name,s.kind,s.lot].join(" ").toLowerCase().includes(n))),by,sort);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const picked=shown.find(s=>s.itemId===sel)??shown[0];
 const cols=[t.itemName,t.itemKind,t.onHandLabel,t.minimumLabel,lang==="fr"?"Lot et expiration":"Lot and expiry",t.stateLabel,t.action];
 const printLines:PrintLine[]=all.map((s):PrintLine=>({key:s.itemId,cells:[s.name,s.kind==="CONTRAST"?t.contrastAgentWord:t.consumableWord,String(s.onHand),String(s.minimum),s.lot+(s.expiryDate?" · "+s.expiryDate:""),stockState(s)],tones:expired(s)?{4:"critical" as const,5:"critical" as const}:low(s)?{5:"attention" as const}:undefined}));
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON["contrast-and-consumables"]} title={title} sub={sub} actions={<><PrintListLink list="imaging-stock" className={cx("button-secondary",css.btn)}/><FormButton primary lang={lang} label={["Record use or count","Enregistrer une utilisation ou un comptage"]} icon={Minus}>{picked?<>
    <label className={css.filter}>{t.itemName}<select className={css.select} value={picked.itemId} onChange={e=>{setTab("all");setQ("");setSel(e.target.value);}}>{all.map(s=><option key={s.itemId} value={s.itemId}>{s.name} · {s.lot}</option>)}</select></label>
    <StockMovementForm key={picked.itemId} itemId={picked.itemId} lang={lang} t={t} onDone={()=>void load()}/></>:<p>{rows?.length===0?(lang==="fr"?"Aucun article n’est encore enregistré. Un radiologue ou le chef du service l’ajoute avec « Ajouter un article au stock ».":"No item is recorded yet. A radiologist or the head of the department adds it with “Add a stock item”."):rows===null&&!reading?t.retryList:rows===null?t.loading:t.noMatch}</p>}</FormButton>
    {/* Page actions stand in the page head, never under the list. */}
    {mayAdd&&<FormButton lang={lang} label={["Add a stock item","Ajouter un article au stock"]} icon={Plus}><StockItemForm lang={lang} t={t} onDone={()=>void load()}/></FormButton>}</>}/>
  <Line>{t.movementNote}</Line>
  <Tabs label={t.itemKind} active={tab} onChange={k=>{setTab(k);setPg(1);setSel(null);}} items={[{key:"all",label:t.all,count:rows?all.length:undefined},{key:"CONTRAST",label:t.contrastAgentWord,count:rows?all.filter(s=>s.kind==="CONTRAST").length:undefined},{key:"CONSUMABLE",label:t.consumableWord,count:rows?all.filter(s=>s.kind==="CONSUMABLE").length:undefined},{key:"LOW",label:t.lowStock,count:rows?all.filter(low).length:undefined}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/><SortSelect lang={lang} sort={sort} onSort={s=>{setSort(s);setPg(1);}} labels={by.map(x=>x[0])}/></div>
  <div className={css.split}>
   <div className={cx(css.card,css.flush)}>
    {rows===null?unreadLine(lang,t,()=>void load(),reading)
     :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:(lang==="fr"?"Aucun article n’est encore enregistré. Un radiologue ou le chef du service l’ajoute avec « Ajouter un article au stock ».":"No item is recorded yet. A radiologist or the head of the department adds it with “Add a stock item”.")}</Empty></>
     :<Table caption={title} cols={cols} numeric={[2,3]} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(s=>({key:s.itemId,cells:[
       <span key="i"><b>{s.name}</b><small className={css.sub}>{s.lot}</small></span>,s.kind==="CONTRAST"?t.contrastAgentWord:t.consumableWord,s.onHand,s.minimum,
       <span key="e">{s.lot}{s.expiryDate&&<small className={css.sub}>{s.expiryDate}</small>}</span>,
       <Pill key="s" tone={expired(s)?"crit":low(s)?"warn":"ok"}>{stockState(s)}</Pill>,
       pickButton(t.recordMovement,Droplet,()=>choose(s.itemId),"m")]}))}/>}
    <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
   </div>
   <aside ref={side} className={cx(css.card,css.side)} aria-label={t.recordMovement}>{picked?<>
    <h2>{picked.name}</h2><p>{picked.lot}{picked.expiryDate?" · "+picked.expiryDate:""}</p>
    <dl className={css.kv}><div><dt>{t.onHandLabel}</dt><dd>{picked.onHand}</dd></div><div><dt>{t.minimumLabel}</dt><dd>{picked.minimum}</dd></div></dl>
    {expired(picked)&&<p role="alert">{lang==="fr"?"Ce lot est périmé. Ne le donnez à aucun patient : enregistrez-le comme perdu.":"This lot has expired. Do not give it to a patient: record it as wasted."}</p>}
    <StockMovementForm key={picked.itemId} itemId={picked.itemId} lang={lang} t={t} onDone={()=>void load()}/>
   </>:<p>{t.selectRow}</p>}</aside>
  </div>
  <div className="row"><ImagingPrintDoc lang={lang} label={lang==="fr"?"Imprimer la fiche de stock":"Print stock sheet"} title={lang==="fr"?"Fiche de stock des produits de contraste":"Contrast stock sheet"} head={[t.itemName,t.itemKind,t.onHandLabel,t.minimumLabel,t.lotLabel,t.stateLabel]} lines={printLines}/></div>
  {all.length>0&&<Card id="stock-onhand" icon={ChartColumn} title={t.onHandLabel}><Bars label={t.onHandLabel} data={all.map(s=>[s.name,s.onHand])}/></Card>}
 </ImagingShell>;
}

// ---------------- money: tariffs and payment/cover (read-only, from M19) ----------------
function tariffLines(tariffs:TariffRead,lang:Lang,t:ImagingText):PrintLine[]{
 return (tariffs.lines??[]).map((l,i)=>({key:l.chargeCode+"-"+i,cells:[l.sourceCode,l.name,"—",formatMinor(l.minor,l.currency,tariffs.decimals,lang),"—"]}));
}
function TariffsPage(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].tariffs;
 const {tariffs,load}=useTariffs();
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[ask,setAsk]=useState<TariffLine|null>(null),postPrice=useImagingPost();
 const all=tariffs?.lines??null;const n=q.trim().toLowerCase();
 const shown=(all??[]).filter(l=>(tab==="all"||(tab==="with"&&l.minor!==null)||(tab==="without"&&l.minor===null))&&(!n||[l.sourceCode,l.chargeCode,l.name].join(" ").toLowerCase().includes(n)));
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const cols=[t.examCode,t.exam,t.tariffGroup,t.cashPrice,t.insurancePrice,t.action];
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON.tariffs} title={title} sub={sub} actions={tariffs?<ImagingPrintDoc lang={lang} label={lang==="fr"?"Imprimer les tarifs":"Print tariff list"} title={lang==="fr"?"Liste des tarifs":"Tariff list"} head={[t.examCode,t.exam,t.tariffGroup,t.cashPrice,t.insurancePrice]} lines={tariffLines(tariffs,lang,t)}/>:undefined}/>
  <Line>{t.onePriceNote}</Line>
  <Tabs label={t.tariffGroup} active={tab} onChange={k=>{setTab(k);setPg(1);}} items={[{key:"all",label:t.all,count:all?all.length:undefined},{key:"with",label:t.withPrice,count:all?all.filter(l=>l.minor!==null).length:undefined},{key:"without",label:t.noPriceYet,count:all?all.filter(l=>l.minor===null).length:undefined}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/></div>
  <div className={cx(css.card,css.flush)}>
   {tariffs===undefined?<Line>{t.loading}</Line>
    :tariffs.lines===null?<StateMessage kind={tariffs.failure===MONEY_NOT_FOR_JOB?"denied":"unavailable"} lang={lang} message={moneyFailure(tariffs.failure,lang,t)} onRetry={tariffs.failure===MONEY_NOT_FOR_JOB?undefined:()=>void load()}/>
    :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:lang==="fr"?"Aucun prix n’est encore relié à un examen d’imagerie. Les finances l’ajoutent dans la liste des prix.":"No price is linked to an imaging examination yet. Finance adds it to the price list."}</Empty></>
    :<Table caption={title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map((l,i)=>({key:l.chargeCode+"-"+i,cells:[
      <span key="c"><b>{l.sourceCode}</b><small className={css.sub}>{l.chargeCode}</small></span>,l.name,"—",formatMinor(l.minor,l.currency,tariffs.decimals,lang),"—",<button key="a" type="button" className="b s" aria-haspopup="dialog" onClick={()=>setAsk(l)}><MessageSquare aria-hidden="true"/>{lang==="fr"?"Demander un changement aux finances":"Ask finance for a change"}</button>]}))}/>}
   <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
  </div>
  {ask&&<FormDialog title={(lang==="fr"?"Demander aux finances un changement de prix":"Ask finance for a price change")+" · "+ask.name} ok={lang==="fr"?"Envoyer":"Send"} lang={lang} close={lang==="fr"?"Fermer":"Close"}
   fields={[{name:"p",label:(lang==="fr"?"Prix comptant proposé":"Proposed cash price")+" ("+(facilityCurrencyCode()??"—")+")",type:"number",required:true,min:0},{name:"why",label:lang==="fr"?"Motif":"Reason",type:"textarea",required:true}]}
   onSubmit={async v=>{
    const price=toMinor(v.p??"",decimalsFor(tariffs?.decimals,ask.currency)),why=(v.why??"").trim();
    if(!price.ok&&price.reason==="too_many_decimals")return AMOUNT_WORDS[lang];
    if(!price.ok||!why)return lang==="fr"?"Vérifiez le prix et le motif.":"Check the price and the reason.";
    const r=await postPrice("price-requests",{chargeCode:ask.chargeCode,proposedMinor:price.minor,reason:why.slice(0,1000)});
    if(!r.ok)return refusedWith(t.refused,r.error,refusalText(r.error,lang));
    setAsk(null);return null;}} onClose={()=>setAsk(null)}/>}
 </ImagingShell>;
}
function paymentLines(rows:PayRow[],lang:Lang,t:ImagingText,nameOf:(id:string)=>string):PrintLine[]{
 return rows.map(r=>({key:r.o.id,cells:[when(r.o.at),r.o.acc,nameOf(r.o.patientId),r.o.exam,r.price,
  payText(r,lang,t)]}));
}
function PaymentPage(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang]["payment-and-cover"];
 const {lists,gate,load,reading}=useImaging(["requests"]);
 const {tariffs}=useTariffs();
 const orders=useMemo(()=>lists.requests?lists.requests.map(fromRow):null,[lists.requests]);
 const payRows=usePaymentRows(orders,tariffs,lang);
 const identities=usePatientIdentities((orders??[]).map(o=>o.patientId));
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[sel,setSel]=useState<string|null>(null);
 const {side,choose}=useSidePanel(setSel);
 if(gate!=="open")return <GateHead page="payment-and-cover" lang={lang} t={t} gate={gate} onRetry={()=>void load()}/>;
 const all=payRows??[];const n=q.trim().toLowerCase();
 const nameOf=(id:string)=>identities[id]?.name??recordNumber(id);
 const test=(r:PayRow)=>tab==="all"||(tab==="paid"&&payPaid(r))||(tab==="ins"&&payCovered(r))||(tab==="notpaid"&&paySettled(r)===false)||(tab==="none"&&!r.account);
 const shown=all.filter(r=>test(r)&&(!n||[r.o.acc,r.o.exam,nameOf(r.o.patientId),r.o.procedureCode].join(" ").toLowerCase().includes(n)));
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const picked=shown.find(r=>r.o.id===sel)??shown[0];
 const decimals=tariffs?.decimals??{};
 const cols=[t.order,t.patient,t.exam,t.priceLabel,t.payment,t.action];
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON["payment-and-cover"]} title={title} sub={sub} actions={payRows?<ImagingPrintDoc lang={lang} label={t.print} title={lang==="fr"?"État du paiement et de la prise en charge":"Payment and cover status"} head={[t.date,t.order,t.patient,t.exam,t.priceLabel,t.payment]} lines={paymentLines(payRows,lang,t,nameOf)}/>:undefined}/>
  <Tabs label={t.payment} active={tab} onChange={k=>{setTab(k);setPg(1);setSel(null);}} items={[
   {key:"all",label:t.all,count:payRows?all.length:undefined},
   {key:"paid",label:t.paymentSettled,count:payRows?all.filter(payPaid).length:undefined},
   {key:"ins",label:t.coverWord,count:payRows?all.filter(payCovered).length:undefined},
   {key:"notpaid",label:t.paymentOutstanding,count:payRows?all.filter(r=>paySettled(r)===false).length:undefined},
   {key:"none",label:t.accountWord,count:payRows?all.filter(r=>!r.account).length:undefined}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/></div>
  <div className={css.split}>
   <div className={cx(css.card,css.flush)}>
    {orders===null?unreadLine(lang,t,()=>void load(),reading)
     :payRows===null?<Line>{t.loading}</Line>
     :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:t.nothingWaiting}</Empty></>
     :<Table caption={title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(r=>({key:r.o.id,cells:[
       <span key="o"><b>{r.o.acc}</b><small className={css.sub}>{when(r.o.at)}</small></span>,
       <Who key="p" o={r.o} who={identities[r.o.patientId]} lang={lang}/>,r.o.exam,r.price,
       paySettled(r)!==null?<Pill key="s" tone={paymentKind(r.o)?payTone(r.o):r.clearance?.cleared?"ok":"warn"}>{payText(r,lang,t)}</Pill>:payText(r,lang,t),
       pickButton(t.readPayment,Banknote,()=>choose(r.o.id),"r")]}))}/>}
    <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
   </div>
   <aside ref={side} className={cx(css.card,css.side)} aria-label={t.readPayment}>{picked?<>
    <h2>{nameOf(picked.o.patientId)}</h2><p>{picked.o.acc} · {picked.o.exam}</p>
    <dl className={css.kv}>
     <div><dt>{t.priceLabel}</dt><dd>{picked.price}{picked.price==="—"?" · "+t.notInTariff:""}</dd></div>
     <div><dt>{t.accountWord}</dt><dd>{picked.account?stateLabel(picked.account.status,lang)+" · "+formatMinor(picked.account.chargedMinor,picked.account.currency,decimals,lang):t.noAccountLine}</dd></div>
     {picked.account&&<div><dt>{t.chargedWord}</dt><dd>{formatMinor(picked.account.chargedMinor,picked.account.currency,decimals,lang)}</dd></div>}
     {paySettled(picked)!==null&&<div><dt>{t.payment}</dt><dd>{payText(picked,lang,t)}</dd></div>}
     {picked.clearance&&<>
      <div><dt>{t.chargedWord}</dt><dd>{formatMinor(picked.clearance.obligationMinor,picked.clearance.currency,decimals,lang)}</dd></div>
      <div><dt>{t.outstandingWord}</dt><dd>{formatMinor(picked.clearance.outstandingMinor,picked.clearance.currency,decimals,lang)}</dd></div>
      <div><dt>{t.coverWord}</dt><dd>{formatMinor(picked.clearance.insuredMinor,picked.clearance.currency,decimals,lang)}{picked.clearance.coverages?" · "+picked.clearance.coverages:""}</dd></div>
     </>}
     {picked.clearanceFailure&&<div><dt>{t.accountWord}</dt><dd>{t.refused+refusalText(picked.clearanceFailure,lang)}</dd></div>}
     {picked.accountFailure&&!picked.account&&<div><dt>{t.accountWord}</dt><dd>{moneyFailure(picked.accountFailure,lang,t)}</dd></div>}
    </dl>
    <GoButton href={recordPath("imagingRequest",picked.o.id)??screenPath("M12-S01")} icon={Eye} label={t.open}/>
   </>:<p>{t.selectRow}</p>}</aside>
  </div>
  {/* Drawn chart "Value of orders by payment status": the finance tariff price of each order read here, summed per M19 clearance state.
      An order without a tariff price is left out, never counted as zero money. */}
  {payRows&&<Card id="pay-value" icon={ChartColumn} title={lang==="fr"?"Valeur des demandes par état du paiement":"Value of orders by payment status"}>{(()=>{
   const m=new Map<string,number>();
   for(const r of all){const line=(tariffs?.lines??[]).find(x=>x.sourceCode===r.o.procedureCode);const d=line?decimalsFor(decimals,line.currency):null;
    if(!line||line.minor===null||d===null)continue;
    const k=payText(r,lang,t)+" ("+currencyNameNow(line.currency,lang)+")";m.set(k,(m.get(k)??0)+line.minor/10**d);}
   const data=[...m.entries()];
   return data.length?<Bars label={lang==="fr"?"Valeur des demandes par état du paiement":"Value of orders by payment status"} data={data}/>:<Line>{lang==="fr"?"Aucune demande avec un prix au tarif.":"No order with a tariff price."}</Line>;})()}</Card>}
 </ImagingShell>;
}

// ---------------- approvals, audit trail, settings ----------------
type ConfigRowT={configId:string;configKind:string;configKey:string;version:number;status:string;draftedBy?:string|null;draftedName?:string|null;draftedByMe?:boolean;ownProposalAllowed?:boolean;approvedBy?:string|null};
/** Imaging settings of every kind that wait for a decision. A kind that could not be read is counted and said. */
function ApprovalsPage(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].approvals;
 const staff=useStaffNames(),mayDraft=useMayRead("imagingDraft"),mayDecide=useMayChange(IMAGING_RULES_RIGHT);
 const [rows,setRows]=useState<ConfigRowT[]|null>(null),[failures,setFailures]=useState(0),[dark,setDark]=useState(false),[tab,setTab]=useState("all"),
  [q,setQ]=useState(""),[pg,setPg]=useState(1),[busyId,setBusyId]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  const found=await Promise.all(CONFIG_KINDS.map(k=>imaging<{items:ConfigRowT[]}>("GET","config/"+k.route)));
  let fail=0;const all:ConfigRowT[]=[];
  found.forEach((r,i)=>{if(r.ok&&Array.isArray(r.data?.items))all.push(...r.data.items.map(x=>({...x,configKind:CONFIG_KINDS[i].kind})));else fail++;});
  setFailures(fail);setDark(found.length>0&&found.every(r=>!r.ok&&r.error==="module_not_authorized"));setRows(found.some(r=>r.ok)?all:null);
 },[]);
 useEffect(()=>{void load();},[load]);
 if(dark)return <ImagingShell><Head variant="imaging" icon={PAGE_ICON.approvals} title={title} sub={sub}/><GateMessage gate="dark" lang={lang} onRetry={()=>void load()}/></ImagingShell>;
 const all=rows??[];const n=q.trim().toLowerCase();
 const shown=all.filter(x=>(tab==="all"||x.status===tab)&&(!n||[x.configKey,configKindWord(x.configKind,lang),stateLabel(x.status,lang)].join(" ").toLowerCase().includes(n)));
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const cols=[t.examCode,t.kindLabel,t.versionWord,t.stateLabel,t.draftedBy,t.action];
 /** What a retired setting stops, in the words of the department (ImagingJdbc reads only the active version). */
 const stops=(x:ConfigRowT)=>x.status==="DRAFT"?(lang==="fr"?"Cette proposition est abandonnée. Ce qui est en service le reste.":"This proposal is dropped. What is in use stays in use.")
  :({SCREENING_PROTOCOL:["Safety questions can no longer be answered for this type of examination until another version is approved.","On ne peut plus répondre aux questions de sécurité pour ce type d’examen tant qu’une autre version n’est pas approuvée."],
   REPORT_TEMPLATE:["No report can be written for this type of examination until another template is approved.","Aucun compte rendu ne peut être rédigé pour ce type d’examen tant qu’un autre modèle n’est pas approuvé."],
   CRITICAL_FINDING_DEFINITION:["This critical finding can no longer be chosen.","Cette découverte critique ne peut plus être choisie."],
   SCHEDULING_RESOURCE:["The room leaves the imaging schedule and can no longer be booked there.","La salle quitte le planning de l’imagerie et ne peut plus y être réservée."],
   PACS_CONNECTION:["The image system is no longer connected: work lists and images stop.","Le système d’images n’est plus connecté : les listes de travail et les images s’arrêtent."]} as Record<string,[string,string]>)[x.configKind]?.[lang==="fr"?1:0]
   ??(lang==="fr"?"Elle n’est plus utilisée.":"It is no longer used.");
 /** The room by its name: its key here is only a record number. */
 const nameOf=async(x:ConfigRowT)=>{
  const room=uuid.test(x.configKey)?await scheduling<SchedulingRow[]>("GET","resources",{query:{limit:100}}):null;
  const found=room?.ok&&Array.isArray(room.data)?room.data.find(r=>r.id===x.configKey):undefined;
  return [configKindWord(x.configKind,lang),found?serviceName(found,lang):uuid.test(x.configKey)?"":x.configKey,t.versionWord+" "+x.version].filter(Boolean).join(" · ");};
 const act=async(x:ConfigRowT,op:"approve"|"retire")=>{if(busyId)return;
  if(op==="retire"&&!await confirmEnding(lang,t.retireBtn,await nameOf(x),stops(x)))return;
  setBusyId(x.configId);setNotice("");
  const r=await postImagingEmpty("config/"+x.configId+"/"+op);setBusyId("");
  setNotice(r.ok?t.saved:refusedWith(t.refused,r.error,refusalText(r.error,lang)));if(r.ok)void load();};
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON.approvals} title={title} sub={sub} actions={<><ImagingPrintDoc lang={lang} label={["Print list","Imprimer la liste"][lang==="fr"?1:0]} title={title} filters={[tab==="all"?"":stateLabel(tab,lang),q.trim()].filter(Boolean)} head={cols.slice(0,5)} lines={shown.map(x=>({key:x.configId,
   cells:[uuid.test(x.configKey)?"—":x.configKey,configKindWord(x.configKind,lang),String(x.version),stateLabel(x.status,lang),x.draftedName||staffName(staff,x.draftedBy,lang)]}))}/><PrintListLink list="imaging-safety-questions" className={cx("button-secondary",css.btn)} label={["Print safety questions","Imprimer les questions de sécurité"]}/></>}/>
  <Line>{t.approvalsNote}</Line>
  {notice&&<p role="status" className={css.line}>{notice}</p>}
  {failures>0&&rows!==null&&<Line>{lang==="fr"?"Une partie de cette liste n’a pas pu être lue ; le reste est affiché.":"Part of this list could not be read; the rest is shown."}</Line>}
  <Tabs label={t.stateLabel} active={tab} onChange={k=>{setTab(k);setPg(1);}} items={[{key:"all",label:t.all,count:rows?all.length:undefined},{key:"DRAFT",label:lang==="fr"?"En attente d'approbation":"Waiting approval",count:rows?all.filter(x=>x.status==="DRAFT").length:undefined},{key:"ACTIVE",label:lang==="fr"?"Actif":"Active",count:rows?all.filter(x=>x.status==="ACTIVE").length:undefined},{key:"RETIRED",label:lang==="fr"?"Retirées":"Retired",count:rows?all.filter(x=>x.status==="RETIRED").length:undefined}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/></div>
  <div className={cx(css.card,css.flush)}>
   {rows===null&&failures===0?<Line>{t.loading}</Line>
    :rows===null?unreadLine(lang,t,()=>void load())
    :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:failures?t.retryList:(lang==="fr"?"Rien n’est encore préparé : ni questions de sécurité, ni modèle de compte rendu, ni salle. Un radiologue les propose sur la page Mise en service clinique ; le chef du service les approuve.":"Nothing is prepared yet: no safety questions, report template or room. A radiologist proposes them on First-day clinical set-up; the head of the department approves them.")}</Empty>{all.length===0&&!failures&&mayDraft&&<FirstDayLink lang={lang}/>}</>
    :<Table caption={title} cols={cols} numeric={[2]} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(x=>({key:x.configId,cells:[
      <span key="k">{/* The key of a bookings room is a long record number: the kind under it says what it is. */}{!uuid.test(x.configKey)&&<b>{x.configKey}</b>}<small className={css.sub}>{configKindWord(x.configKind,lang)}</small></span>,configKindWord(x.configKind,lang),x.version,
      <Pill key="s" tone={x.status==="ACTIVE"?"ok":"rou"}>{stateLabel(x.status,lang)}</Pill>,
      (x.draftedName||staffName(staff,x.draftedBy,lang)),
      <span key="a" className={css.actions}>
       {mayDecide&&x.status==="DRAFT"&&(!x.draftedByMe||x.ownProposalAllowed===true)&&pickButton(t.approveBtn,CheckCheck,()=>void act(x,"approve"),"ap")}
       {mayDecide&&x.status!=="RETIRED"&&pickButton(t.retireBtn,Archive,()=>void act(x,"retire"),"re")}
      </span>]}))}/>}
   <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
  </div>
  <div className="row"><FormButton lang={lang} label={["Draft a configuration version","Rédiger une version de configuration"]} icon={FilePen}><ConfigDraftForm lang={lang} t={t} onDone={()=>void load()}/></FormButton></div>
 </ImagingShell>;
}
function AuditPage(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang]["audit-trail"];
 const {lists,gate,load,reading}=useImaging(["audit"]);
 const staff=useStaffNames();
 const rows=lists.audit??null;
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1);
 if(gate!=="open")return <GateHead page="audit-trail" lang={lang} t={t} gate={gate} onRetry={()=>void load()}/>;
 const all=rows??[];const n=q.trim().toLowerCase();
 const shown=all.filter(a=>(tab==="all"||(tab==="orders"&&!!a.requestId)||(tab==="other"&&!a.requestId))&&(!n||[a.eventType,a.accessionNumber??"",(a.actorName||staffName(staff,a.actorId,lang))].join(" ").toLowerCase().includes(n)));
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const cols=[t.date,t.who,t.action,t.order,t.action];
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON["audit-trail"]} title={title} sub={sub} actions={<ImagingPrintDoc lang={lang} label={["Print list","Imprimer la liste"][lang==="fr"?1:0]} title={title} filters={[tab==="orders"?t.order:tab==="other"?(lang==="fr"?"Autre":"Other"):"",q.trim()].filter(Boolean)} head={cols.slice(0,4)} lines={shown.map(a=>({key:String(a.seq)+a.eventType,
   cells:[when(a.occurredAt),a.actorName||staffName(staff,a.actorId,lang),stateLabel(a.eventType,lang),a.accessionNumber??"—"]}))}/>}/>
  <Tabs label={t.status} active={tab} onChange={k=>{setTab(k);setPg(1);}} items={[{key:"all",label:t.all,count:rows?all.length:undefined},{key:"orders",label:t.order,count:rows?all.filter(a=>a.requestId).length:undefined},{key:"other",label:lang==="fr"?"Autre":"Other",count:rows?all.filter(a=>!a.requestId).length:undefined}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/></div>
  <div className={cx(css.card,css.flush)}>
   {rows===null?unreadLine(lang,t,()=>void load(),reading)
    :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:(lang==="fr"?"Rien n’est encore enregistré.":"Nothing is recorded yet.")}</Empty></>
    :<Table caption={title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(a=>({key:String(a.seq)+a.eventType,cells:[
      when(a.occurredAt),(a.actorName||staffName(staff,a.actorId,lang)),stateLabel(a.eventType,lang),a.accessionNumber??"—",
      a.requestId?<GoButton key="o" row href={recordPath("imagingRequest",a.requestId)??screenPath("M12-S01")} icon={Eye} label={t.open}/>:"—"]}))}/>}
   <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
  </div>
 </ImagingShell>;
}
type SettingsView={version:number;ackMinutes:number;escalateToRoleCode:string|null;vettingRequired:boolean;changedBy?:string|null;changedAt?:string|null;reasonCode?:string|null;imagingWalkIn?:boolean;riskyScreeningSecondPerson?:boolean;onlyOrderingDoctorAcknowledges?:boolean;paymentBeforeScan?:boolean;sonographerPreliminaryReports?:boolean;scanAfterArrival?:boolean;arrivalQuestionsRequired?:boolean;machineRequired?:boolean;mriImplantNoteRequired?:boolean;dateLocale?:string;unreportedAlertMinutes?:number;unreportedLookBackDays?:number};
function SettingsPage(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].settings;
 const staff=useStaffNames();
 const [settings,setSettings]=useState<SettingsView|null|undefined>(undefined),[dark,setDark]=useState(false),
  [counts,setCounts]=useState<Record<string,number|null>>({});
 const load=useCallback(async()=>{
  const r=await imaging<SettingsView>("GET","settings");
  if(r.ok){setSettings(r.data);adoptImagingSettings(r.data);setDark(false);}else{setSettings(null);setDark(r.error==="module_not_authorized");}
  const kinds:Record<string,string>={"pacs-connections":"pacs","scheduling-resources":"rooms","screening-protocols":"screening"};
  const found=await Promise.all(Object.keys(kinds).map(k=>imaging<{items:unknown[]}>("GET","config/"+k)));
  const next:Record<string,number|null>={};Object.keys(kinds).forEach((k,i)=>{next[kinds[k]]=found[i].ok&&Array.isArray(found[i].data?.items)?(found[i].data!.items as {status?:string}[]).filter(x=>x.status==="ACTIVE").length:null;});
  setCounts(next);
 },[]);
 useEffect(()=>{void load();},[load]);
 if(dark)return <ImagingShell><Head variant="imaging" icon={PAGE_ICON.settings} title={title} sub={sub}/><GateMessage gate="dark" lang={lang} onRetry={()=>void load()}/></ImagingShell>;
 const yesNo=(v:boolean|undefined)=>v===undefined?"—":v?(lang==="fr"?"Oui":"Yes"):(lang==="fr"?"Non":"No");
 return <ImagingShell>
  <Head variant="imaging" icon={PAGE_ICON.settings} title={title} sub={sub}/>
  {settings===undefined?<Line>{t.loading}</Line>
   :settings===null?unreadLine(lang,t,()=>void load())
   :<>
   <FirstDayLink lang={lang}/>
   <SettingsExtras lang={lang} values={settings}/>
   <Card id="set-workflow" icon={Settings} title={t.workflowRules}>
    <dl className={css.kv}>
     <div><dt>{t.currentVersion}</dt><dd>{settings.version}</dd></div>
     <div><dt>{t.walkInFact}</dt><dd>{yesNo(settings.imagingWalkIn)}</dd></div>
     <div><dt>{t.settingsReason}</dt><dd>{settings.reasonCode?stateLabel(settings.reasonCode,lang):"—"}</dd></div>
     <div><dt>{t.changedBy}</dt><dd>{settings.changedBy?staffName(staff,settings.changedBy,lang):"—"}{settings.changedAt?" · "+when(settings.changedAt):""}</dd></div>
    </dl>
    <SettingsForm key={settings.version} initial={settings} lang={lang} t={t} onDone={()=>void load()}/>
   </Card>
   <div className={css.grid2}>
    <Card id="set-pacs" icon={Monitor} title={lang==="fr"?"Système d'images (PACS) et appareils":"Image system (PACS) and scanners"}>
     <Line>{counts.pacs===null||counts.pacs===undefined?t.notRead:counts.pacs} · {lang==="fr"?"versions de connexion actives":"active connection versions"}</Line>
     <GoButton href={screenPath("M12-S05")+"?view=settings"} icon={Settings} label={lang==="fr"?"Ouvrir les réglages PACS existants":"Open the existing PACS settings"}/>
    </Card>
    <Card id="set-rooms" icon={DoorOpen} title={lang==="fr"?"Salles, protocoles, modèles et questionnaires de sécurité":"Rooms, protocols, templates and screening questions"}>
     <dl className={css.kv}>
      <div><dt>{t.roomLabel}</dt><dd>{counts.rooms===null||counts.rooms===undefined?"—":counts.rooms}</dd></div>
      <div><dt>{t.protocol}</dt><dd>{counts.screening===null||counts.screening===undefined?"—":counts.screening}</dd></div>
     </dl>
     <GoButton href={imagingHref("approvals")} icon={CheckCheck} label={lang==="fr"?"Approuver et rédiger":"Approve and draft"}/>
    </Card>
   </div>
   </>}
 </ImagingShell>;
}

// ---------------- registers and reports, computed only from worklists already read ----------------
const hoursBetween=(a?:string|null,b?:string|null)=>{if(!a||!b)return null;const d=(Date.parse(b)-Date.parse(a))/3600000;return Number.isFinite(d)&&d>=0?d:null;};
const fmtHours=(h:number|null)=>h===null?"—":h.toFixed(1);
const median=(xs:number[])=>{if(!xs.length)return null;const s=[...xs].sort((a,b)=>a-b);const mid=Math.floor(s.length/2);return s.length%2?s[mid]:(s[mid-1]+s[mid])/2;};
/** The day on the clock of the hospital, not of Greenwich. */
/** The day of the next service as the hospital writes dates, never "2027-03-01" (noon keeps the day in every time zone). */
const serviceDay=(v:string|null|undefined)=>v?hospitalTime(v.slice(0,10)+"T12:00:00Z",{part:"date"}):"—";
const dayOf=(v:string|null|undefined)=>v?facilityDayOf(v)??v.slice(0,10):"—";
function turnaroundOf(events:AuditRow[]|null|undefined,orders:Ord[]){
 const byReq=new Map<string,{req?:string;acq?:string;ver?:string}>();
 (events??[]).forEach(e=>{if(!e.requestId||!e.occurredAt)return;const m=byReq.get(e.requestId)??{};
  if(e.eventType==="REQUESTED")m.req=e.occurredAt;else if(e.eventType==="ACQUIRED")m.acq=e.occurredAt;else if(e.eventType==="REPORT_VERIFIED")m.ver=e.occurredAt;
  byReq.set(e.requestId,m);});
 return orders.flatMap(o=>{const m=byReq.get(o.id);if(!m||(!m.acq&&!m.ver))return[];return [{o,scan:hoursBetween(m.req,m.acq),report:hoursBetween(m.acq,m.ver),total:hoursBetween(m.req,m.ver)}];});
}
/** Turnaround comes from the audit events: when they were not read, that is said, never an empty list. Null when they were read. */
const turnaroundUnread=(events:AuditRow[]|null|undefined,lang:Lang)=>events?null:!mayRead("imagingAudit")
 ?(lang==="fr"?"Les délais viennent du journal d’audit, qui n’est pas montré à votre poste.":"Turnaround comes from the audit history, which is not shown to your job.")
 :(lang==="fr"?"Les délais n’ont pas pu être lus.":"Turnaround could not be read.");
function dailyActivity(orders:Ord[]){
 const m=new Map<string,{n:number;scans:number;verified:number}>();
 orders.forEach(o=>{const d=dayOf(o.at);const r=m.get(d)??{n:0,scans:0,verified:0};r.n++;
  if(["To report","Draft","To verify","Verified","Released"].includes(o.st))r.scans++;if(o.st==="Verified"||o.st==="Released")r.verified++;m.set(d,r);});
 return [...m.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
}
type DocRow={key:string;cells:ReactNode[];line:string[];search:string};
type Doc={head:string[];printHead:string[];rows:DocRow[];note?:string};

/** A written date (23/12/2026 05:07) as year, month, day, so that a register sorts by time and not by day number. */
const dayFirst=(v:string|undefined)=>(v??"").replace(/^(\d{2})\/(\d{2})\/(\d{4})/,"$3-$2-$1");
function Registers(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].registers;
 const {lists,gate,load,reading}=useImaging(["requests","dose","repeats","badges","stock","machines","maintenance","audit","alerts","screening"]);
 const staff=useStaffNames();
 const {tariffs}=useTariffs();
 const orders=lists.requests?lists.requests.map(fromRow):null;
 const payRows=usePaymentRows(orders,tariffs,lang);
 const identities=usePatientIdentities([...new Set([...(orders??[]).map(o=>o.patientId),...(lists.dose??[]).map(r=>r.patientId),...(lists.repeats??[]).map(r=>r.patientId)])]);
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[book,setBook]=useState(1),[sort,setSort]=useState("");
 if(gate!=="open")return <ImagingShell><Head variant="imaging" icon={BookOpen} title={title} sub={sub}/><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></ImagingShell>;
 const nameOf=(id:string)=>identities[id]?.name??recordNumber(id);
 const kindName=t.registerKindsFull[book]??t.registerKindsFull[0];
 const todayKey=facilityToday();
 const tests:Record<string,(o:Ord)=>boolean>={today:o=>!!o.at&&dayOf(o.at)===todayKey,XR:o=>o.mod==="XR",CT:o=>o.mod==="CT",US:o=>o.mod==="US"};
 const all=orders??[];const n=q.trim().toLowerCase();
 const filteredOrders=all.filter(o=>(tab==="all"||tests[tab](o))&&(!n||[o.acc,o.exam,nameOf(o.patientId)].join(" ").toLowerCase().includes(n)));
 const orderDoc=(cols:string[],cells:(o:Ord)=>ReactNode[],line:(o:Ord)=>string[]):Doc=>({
  head:cols,printHead:cols.slice(0,-1),
  rows:filteredOrders.map(o=>({key:o.id,cells:[...cells(o),<GoButton key="o" row href={openHref(o)} icon={Eye} label={t.open}/>],line:line(o),search:[o.acc,o.exam,nameOf(o.patientId)].join(" ").toLowerCase()}))});
 const buildDoc=():Doc|null=>{
  switch(book){
   case 0:return {head:[t.date,t.orders,t.reportTiles[1],t.verified],printHead:[t.date,t.orders,t.reportTiles[1],t.verified],
    rows:dailyActivity(filteredOrders).map(([d,r],i)=>({key:d+i,cells:[d,r.n,r.scans,r.verified],line:[d,String(r.n),String(r.scans),String(r.verified)],search:d}))};
   case 2:return orderDoc([t.date,t.order,t.patient,t.exam,t.priority,t.safety,t.status,t.action],
    o=>[when(o.at),o.acc,<Who key="w" o={o} who={identities[o.patientId]} lang={lang}/>,o.exam,<Pill key="p" tone={PRIORITY_TONE[o.pri]}>{PRIORITY[lang][o.pri]}</Pill>,stateLabel(o.screening,lang),<Pill key="s" tone={STATUS_TONE[o.st]}>{STATUS[lang][o.st]}</Pill>],
    o=>[when(o.at),o.acc,nameOf(o.patientId),o.exam,PRIORITY[lang][o.pri],stateLabel(o.screening,lang),STATUS[lang][o.st]]);
   case 3:{const ta=turnaroundOf(lists.audit,filteredOrders);
    return {head:[t.order,t.patient,t.exam,t.requestedWord,t.scanWord,t.reportWord,t.totalWord,t.action],printHead:[t.order,t.patient,t.exam,t.requestedWord,t.scanWord,t.reportWord,t.totalWord],
     note:turnaroundUnread(lists.audit,lang)??(lang==="fr"?"Délais calculés depuis les événements d'audit lus (200 derniers).":"Turnaround computed from the audit events read (latest 200)."),
     rows:ta.map(r=>({key:r.o.id,cells:[r.o.acc,<Who key="w" o={r.o} who={identities[r.o.patientId]} lang={lang}/>,r.o.exam,when(r.o.at),fmtHours(r.scan),fmtHours(r.report),fmtHours(r.total),<GoButton key="o" row href={openHref(r.o)} icon={Eye} label={t.open}/>],
      line:[r.o.acc,nameOf(r.o.patientId),r.o.exam,when(r.o.at),fmtHours(r.scan),fmtHours(r.report),fmtHours(r.total)],search:[r.o.acc,r.o.exam,nameOf(r.o.patientId)].join(" ").toLowerCase()}))};}
   case 4:{const rel=filteredOrders.filter(o=>o.releasedAt);
    return {head:[t.date,t.order,t.patient,t.exam,t.releaseRegisterTo,t.collectorWord,t.action],printHead:[t.date,t.order,t.patient,t.exam,t.releaseRegisterTo,t.collectorWord],
     rows:rel.map(o=>({key:o.id,cells:[when(o.releasedAt),o.acc,<Who key="w" o={o} who={identities[o.patientId]} lang={lang}/>,o.exam,stateLabel(o.releasedToCode,lang),o.releaseCollectorName||"—",<GoButton key="o" row href={openHref(o)} icon={Eye} label={t.open}/>],
      line:[when(o.releasedAt),o.acc,nameOf(o.patientId),o.exam,stateLabel(o.releasedToCode,lang),o.releaseCollectorName||"—"],search:[o.acc,nameOf(o.patientId)].join(" ").toLowerCase()}))};}
   case 5:{const rs=(lists.repeats??[]).filter(r=>!n||[r.accessionNumber,stateLabel(r.reasonCode,lang)].join(" ").toLowerCase().includes(n));
    return {head:[t.date,t.order,t.modalityLabel,t.reasonLabel,t.countLabel,BY[lang],t.action],printHead:[t.date,t.order,t.modalityLabel,t.reasonLabel,t.countLabel,BY[lang]],
     rows:rs.map(r=>({key:r.repeatId,cells:[when(r.recordedAt),r.accessionNumber,MODALITY[lang][modOf(r.modalityCode)],stateLabel(r.reasonCode,lang),r.rejectedCount,(r.recordedName||staffName(staff,r.recordedBy,lang)),<GoButton key="o" row href={recordPath("imagingRequest",r.requestId)??screenPath("M12-S01")} icon={Eye} label={t.open}/>],
      line:[when(r.recordedAt),r.accessionNumber,MODALITY[lang][modOf(r.modalityCode)],stateLabel(r.reasonCode,lang),String(r.rejectedCount),(r.recordedName||staffName(staff,r.recordedBy,lang))],search:r.accessionNumber}))};}
   case 6:{const als=(lists.alerts??[]).filter(a=>!n||[a.accessionNumber,a.procedureDisplay].join(" ").toLowerCase().includes(n));
    return {head:[t.date,t.order,t.patient,t.exam,t.communication,t.attemptWord,t.dueBy],printHead:[t.date,t.order,t.patient,t.exam,t.communication,t.attemptWord,t.dueBy],
     rows:als.map(a=>({key:a.alertId,cells:[when(a.raisedAt),a.accessionNumber,nameOf(a.patientId),a.procedureDisplay,CRIT[lang][critOf(a)],a.attempts.length,when(a.dueAt)],
      line:[when(a.raisedAt),a.accessionNumber,nameOf(a.patientId),a.procedureDisplay,CRIT[lang][critOf(a)],String(a.attempts.length),when(a.dueAt)],search:a.accessionNumber.toLowerCase()}))};}
   case 7:{const ms=lists.machines??[];const maint=lists.maintenance??[];
    return {head:[t.machineWord,t.roomLabel,t.modalityWord,t.stateLabel,t.nextService,t.recordsWord,t.openWord],printHead:[t.machineWord,t.roomLabel,t.modalityWord,t.stateLabel,t.nextService,t.recordsWord,t.openWord],
     rows:ms.map(m=>{const recs=maint.filter(x=>x.machineId===m.machineId);const open=recs.filter(x=>["OPEN","PLANNED","DUE"].includes(x.stateCode)).length;
      return {key:m.machineId,cells:[<span key="m"><b>{m.name}</b><small className={css.sub}>{m.code}</small></span>,m.room,m.modalityCode,<Pill key="s" tone={machineStateTone(m.stateCode)}>{machineStateWord(m.stateCode,t)}</Pill>,serviceDay(m.nextServiceDate),recs.length,open],
       line:[m.name,m.room,m.modalityCode,machineStateWord(m.stateCode,t),serviceDay(m.nextServiceDate),String(recs.length),String(open)],search:[m.name,m.code,m.room].join(" ").toLowerCase()};})};}
   case 8:{const ds=doseLines(lists.dose??[],nameOf,lang,t);
    return {head:[t.date,t.order,t.patient,t.exam,t.doseLabel,t.contrastAgentWord],printHead:[t.date,t.order,t.patient,t.exam,t.doseLabel,t.contrastAgentWord],
     rows:ds.map((l,i)=>({key:l.key,cells:l.cells,line:l.cells,search:l.cells.join(" ").toLowerCase()}))};}
   case 9:{const bs=lists.badges??[];
    return {head:[t.wearer,t.badgeCode,t.periodLabel,t.monthMsv,t.yearMsv,t.stateLabel],printHead:[t.wearer,t.badgeCode,t.periodLabel,t.monthMsv,t.yearMsv,t.stateLabel],
     rows:bs.map(b=>({key:b.badgeId,cells:[(b.wearerName||staffName(staff,b.wearerId,lang)),b.badgeCode,b.periodLabel,b.monthMsv??"—",b.yearMsv??"—",b.stateCode==="WORN"?t.worn:t.sentForReading],
      line:[(b.wearerName||staffName(staff,b.wearerId,lang)),b.badgeCode,b.periodLabel,b.monthMsv??"—",b.yearMsv??"—",b.stateCode==="WORN"?t.worn:t.sentForReading],search:[b.badgeCode,b.periodLabel].join(" ").toLowerCase()}))};}
   case 10:
   case 11:{const ss=(lists.stock??[]).filter(s=>(book===11||s.kind==="CONTRAST")&&(!n||[s.name,s.lot].join(" ").toLowerCase().includes(n)));
    const state=(s:StockRow)=>lotExpired(s)?(lang==="fr"?"Périmé":"Expired"):s.onHand<=s.minimum?t.lowStock:"OK";
    return {head:[t.itemName,t.lotLabel,t.expiryLabel,t.onHandLabel,t.minimumLabel,t.stateLabel],printHead:[t.itemName,t.lotLabel,t.expiryLabel,t.onHandLabel,t.minimumLabel,t.stateLabel],
     note:t.movementNote,
     rows:ss.map(s=>({key:s.itemId,cells:[s.name,s.lot,s.expiryDate||"—",s.onHand,s.minimum,state(s)],
      line:[s.name,s.lot,s.expiryDate||"—",String(s.onHand),String(s.minimum),state(s)],search:[s.name,s.lot].join(" ").toLowerCase()}))};}
   case 12:{if(tariffs===undefined)return {head:[t.examCode,t.exam,t.cashPrice],printHead:[t.examCode,t.exam,t.cashPrice],rows:[]};
    if(tariffs.lines===null)return {head:[t.examCode,t.exam,t.cashPrice],printHead:[t.examCode,t.exam,t.cashPrice],rows:[],note:moneyFailure(tariffs.failure,lang,t)};
    return {head:[t.examCode,t.exam,t.cashPrice,t.insurancePrice],printHead:[t.examCode,t.exam,t.cashPrice,t.insurancePrice],note:t.onePriceNote,
     rows:tariffLines(tariffs,lang,t).map((l,i)=>({key:l.key,cells:l.cells,line:l.cells,search:l.cells.join(" ").toLowerCase()}))};}
   case 13:{const pr=payRows??[];
    return {head:[t.date,t.order,t.patient,t.exam,t.priceLabel,t.payment,t.action],printHead:[t.date,t.order,t.patient,t.exam,t.priceLabel,t.payment],
     rows:pr.map(r=>({key:r.o.id,cells:[when(r.o.at),r.o.acc,<Who key="w" o={r.o} who={identities[r.o.patientId]} lang={lang}/>,r.o.exam,r.price,payText(r,lang,t),<GoButton key="o" row href={openHref(r.o)} icon={Eye} label={t.open}/>],
      line:[when(r.o.at),r.o.acc,nameOf(r.o.patientId),r.o.exam,r.price,payText(r,lang,t)],search:[r.o.acc,nameOf(r.o.patientId)].join(" ").toLowerCase()}))};}
   default:return orderDoc([t.date,t.order,t.patient,t.exam,t.status,t.action],
    o=>[when(o.at),o.acc,<Who key="w" o={o} who={identities[o.patientId]} lang={lang}/>,o.exam,<Pill key="s" tone={STATUS_TONE[o.st]}>{STATUS[lang][o.st]}</Pill>],
    o=>[when(o.at),o.acc,nameOf(o.patientId),o.exam,STATUS[lang][o.st]]);
  }
 };
 const doc=buildDoc();
 // The list a register is made of. The service sends at most 200 rows of it: a full list is said, on the page and on the paper.
 const read=book===5?lists.repeats:book===6?lists.alerts:book===7?lists.machines:book===8?lists.dose:book===9?lists.badges:book===10||book===11?lists.stock:book===12?[]:orders;
 if(doc&&read&&read.length>=200)doc.note=[doc.note,lang==="fr"?"La liste lue est pleine (200 lignes) : des lignes plus anciennes peuvent manquer.":"The list that was read is full (200 rows): older lines may be missing."].filter(Boolean).join(" ");
 const printLines:PrintLine[]=sorted(doc?.rows??[],(doc?.printHead??[]).map((h,i)=>[String(h),r=>dayFirst(r.line[i])]),sort).map(r=>({key:r.key,cells:r.line}));
 const orderKind=book===0||book===1||book===2;
 const by:SortBy<{line:string[]}>=(doc?.printHead??[]).map((h,i)=>[String(h),r=>dayFirst(r.line[i])]);
 const shownRows=sorted(doc?.rows??[],by,sort);
 const pages=Math.max(1,Math.ceil(shownRows.length/PER_PAGE)),at=Math.min(pg,pages);
 const anyNull=!read||(book===7&&!lists.maintenance)||orders===null||(book===5&&lists.repeats===null)||(book===8&&lists.dose===null)||(book===9&&lists.badges===null)||(book===10||book===11)&&lists.stock===null||(book===7&&(lists.machines===null||lists.maintenance===null))||(book===6&&lists.alerts===null);
 return <ImagingShell>
  <Head variant="imaging" icon={BookOpen} title={title} sub={sub} actions={doc&&!anyNull?<ImagingPrintDoc lang={lang} label={t.print+" "+(lang==="fr"?": ":"")+kindName[0].toLowerCase()+kindName.slice(1)} title={kindName} head={doc.printHead} lines={printLines} note={doc.note}/>:undefined}/>
  {orderKind&&<Tabs label={t.status} active={tab} onChange={k=>{setTab(k);setPg(1);}} items={[{key:"all",label:t.all,count:orders?all.length:undefined},
   {key:"today",label:t.today,count:orders?all.filter(tests.today).length:undefined},{key:"XR",label:t.xray,count:orders?all.filter(tests.XR).length:undefined},
   {key:"CT",label:t.ct,count:orders?all.filter(tests.CT).length:undefined},{key:"US",label:t.ultrasound,count:orders?all.filter(tests.US).length:undefined}]}/>}
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/>
   <label className={css.filter}><span style={{whiteSpace:"nowrap"}}>{t.register}</span><select className={css.select} value={book} onChange={e=>{setBook(+e.target.value);setTab("all");setPg(1);setQ("");setSort("");}}>{t.registerKindsFull.map((k,i)=><option key={k} value={i}>{k}</option>)}</select></label>
   <SortSelect lang={lang} sort={sort} onSort={s=>{setSort(s);setPg(1);}} labels={by.map(x=>x[0])}/></div>
  {doc?.note&&<Line>{doc.note}</Line>}
  <div className={cx(css.card,css.flush)}>
   {anyNull?unreadLine(lang,t,()=>void load(),reading)
    :!doc?<Line>{t.loading}</Line>
    :shownRows.length===0?<><Table caption={kindName} cols={doc.head} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:t.nothingWaiting}</Empty></>
    :<Table caption={kindName} cols={doc.head} rows={shownRows.slice((at-1)*PER_PAGE,at*PER_PAGE).map(r=>({key:r.key,cells:r.cells}))}/>}
   <Pager lang={lang} page={at} pages={pages} total={shownRows.length} shown={shownRows.length?[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shownRows.length)]:[0,0]} onPage={setPg}/>
  </div>
  {/* Drawing order: the register list first, then the extra cards (visual pass 19 Dec). */}
  <RegisterExtras lang={lang}/>
 </ImagingShell>;
}

/** The report tab each document stands under, in the order of docs (8-imaging.html). */
const TAB_OF_DOC=[0,0,0,0,1,2,3,4,4];
/**
 * Reports of drawing 8. Since 27 December 2026 the page has a period: an order counts on the day it was asked for, a reject, a critical result, a
 * dose or a quality check on the day it was recorded. The key figures, the charts, the documents and the detail table all follow it, with the
 * period before beside the figures. The bar, the figures, the table, the print and the export come from components/reports.
 */
function Reports(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].reports;
 const period=useReportPeriod({start:"month",all:true}),{range,before}=period;const [mod,setMod]=useState("");
 const {lists:every,gate,load,reading}=useImaging(["requests","audit","repeats","dose","alerts","screening","maintenance"]);
 const staff=useStaffNames();
 const {tariffs}=useTariffs();
 // The place of the tab, not its word: the word changes when the language of the session is known.
 const [tabAt,setTabAt]=useState(0),tab=t.reportTabs[tabAt];
 const inside=(at:string|null|undefined,p:Range|"all"|null=range)=>inPeriod(at?facilityDayOf(at):null,p);
 // The service sends at most 200 rows of a list, open work first. A full list may leave out finished work: it is said, and nothing is compared.
 const full=(rows:unknown[]|null|undefined)=>!!rows&&rows.length>=200;
 const allOrders=every.requests?every.requests.map(fromRow):null,ofMod=(o:Ord)=>!mod||o.mod===mod;
 const orders=allOrders?allOrders.filter(o=>ofMod(o)&&inside(o.at)):null,earlier=allOrders&&before&&!full(every.requests)?allOrders.filter(o=>ofMod(o)&&inside(o.at,before)):null;
 // Every list, cut to the period and the chosen type of examination.
 const cut=<T extends {modalityCode?:string}>(rows:T[]|null|undefined,at:(r:T)=>string|null|undefined,p:Range|"all"|null=range)=>rows?rows.filter(r=>inside(at(r),p)&&(!mod||(r.modalityCode!==undefined&&modOf(r.modalityCode)===mod))):rows;
 const mine=new Set((orders??[]).map(o=>o.id));
 const lists:Lists={...every,repeats:cut(every.repeats,r=>r.recordedAt),alerts:cut(every.alerts,r=>r.raisedAt),dose:cut(every.dose,r=>r.performedAt),screening:every.screening?every.screening.filter(r=>mine.has(r.requestId)):every.screening,
  maintenance:every.maintenance?every.maintenance.filter(r=>inside(r.reportedAt??r.updatedAt)):every.maintenance};
 const payRows=usePaymentRows(orders,tariffs,lang);
 const identities=usePatientIdentities([...new Set([...(orders??[]).map(o=>o.patientId),...(lists.dose??[]).map(r=>r.patientId),...(lists.repeats??[]).map(r=>r.patientId)])]);
 if(gate!=="open")return <ImagingShell><Head variant="imaging" icon={ChartColumn} title={title} sub={sub}/><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></ImagingShell>;
 const nameOf=(id:string)=>identities[id]?.name??recordNumber(id);
 const SCANNED=["To report","Draft","To verify","Verified","Released"],many=(list:Ord[]|null,...st:string[])=>list?list.filter(o=>!st.length||st.includes(o.st)).length:null;
 const unreadText=(x:unknown)=>x===undefined?t.loading:lang==="fr"?"Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.":"This list could not be read. This does not mean it is empty.";
 const daily=dailyActivity(orders??[]);
 const monthly=(()=>{const days=new Map<string,{n:number;scans:number;ver:number;rej:number;crit:number}>();
   (orders??[]).forEach(o=>{const d=dayOf(o.at);const r=days.get(d)??{n:0,scans:0,ver:0,rej:0,crit:0};r.n++;if(["To report","Draft","To verify","Verified","Released"].includes(o.st))r.scans++;if(o.st==="Verified"||o.st==="Released")r.ver++;days.set(d,r);});
   (lists.repeats??[]).forEach(r=>{const d=dayOf(r.recordedAt);const x=days.get(d)??{n:0,scans:0,ver:0,rej:0,crit:0};x.rej++;days.set(d,x);});
   (lists.alerts??[]).forEach(a=>{const d=dayOf(a.raisedAt);const x=days.get(d)??{n:0,scans:0,ver:0,rej:0,crit:0};x.crit++;days.set(d,x);});
   return [...days.entries()].sort((a,b)=>a[0].localeCompare(b[0]));})();
 const ta=turnaroundOf(lists.audit,orders??[]);
 const docs:{name:string;head:string[];lines:PrintLine[];note?:string}[]=[
  {name:t.docNamesFull[0],head:[t.date,t.orders,t.reportTiles[1],t.verified],lines:daily.map(([d,r],i)=>({key:d+i,cells:[d,String(r.n),String(r.scans),String(r.verified)]}))},
  {name:t.docNamesFull[1],head:[t.date,t.order,t.patient,t.exam,t.status],lines:(orders??[]).map(o=>({key:o.id,cells:[when(o.at),o.acc,nameOf(o.patientId),o.exam,STATUS[lang][o.st]]}))},
  {name:t.docNamesFull[2],head:[t.date,t.order,t.patient,t.exam,t.priority,t.safety,t.status],lines:(orders??[]).map(o=>({key:o.id,cells:[when(o.at),o.acc,nameOf(o.patientId),o.exam,PRIORITY[lang][o.pri],stateLabel(o.screening,lang),STATUS[lang][o.st]]}))},
  {name:t.docNamesFull[3],head:[t.date,t.orders,t.reportTiles[1],t.verified,t.rejectsWord,t.criticalShort],lines:monthly.map(([d,r],i)=>({key:d+i,cells:[d,String(r.n),String(r.scans),String(r.ver),String(r.rej),String(r.crit)]}))},
  {name:t.docNamesFull[4],head:[t.order,t.patient,t.exam,t.scanWord,t.reportWord,t.totalWord],note:turnaroundUnread(lists.audit,lang)??(lang==="fr"?"Délais calculés depuis les événements d'audit lus (200 derniers).":"Turnaround computed from the audit events read (latest 200)."),
   lines:ta.map(r=>({key:r.o.id,cells:[r.o.acc,nameOf(r.o.patientId),r.o.exam,fmtHours(r.scan),fmtHours(r.report),fmtHours(r.total)]}))},
  {name:t.docNamesFull[5],head:[t.date,t.order,t.modalityLabel,t.reasonLabel,t.countLabel,BY[lang]],lines:(lists.repeats??[]).map(r=>({key:r.repeatId,cells:[when(r.recordedAt),r.accessionNumber,MODALITY[lang][modOf(r.modalityCode)],stateLabel(r.reasonCode,lang),String(r.rejectedCount),(r.recordedName||staffName(staff,r.recordedBy,lang))]}))},
  {name:t.docNamesFull[6],head:[t.date,t.order,t.patient,t.exam,t.doseLabel,t.contrastAgentWord],lines:doseLines(lists.dose??[],nameOf,lang,t)},
  {name:t.docNamesFull[7],head:[t.examCode,t.exam,t.cashPrice,t.insurancePrice],note:t.onePriceNote,lines:tariffs&&tariffs.lines?tariffLines(tariffs,lang,t):[]},
  {name:t.docNamesFull[8],head:[t.date,t.order,t.patient,t.exam,t.priceLabel,t.payment],lines:payRows?paymentLines(payRows,lang,t,nameOf):[]},
 ];
 // A document whose list could not be read, or was read only in part, says so on the paper: an empty table would read as "nothing happened".
 const madeOf:(unknown[]|null|undefined)[]=[every.requests,every.requests,every.requests,every.requests,every.requests,every.repeats,every.dose,[],every.requests];
 docs.forEach((d,i)=>{const extra=!madeOf[i]?unreadText(madeOf[i]):full(madeOf[i])?(lang==="fr"?"La liste lue est pleine (200 lignes) : des lignes peuvent manquer.":"The list that was read is full (200 rows): lines may be missing."):"";
  if(extra)d.note=[d.note,extra].filter(Boolean).join(" ");});
 const rep=(p:Range|"all"|null)=>cut(every.repeats,r=>r.recordedAt,p)?.length??null,crit=(p:Range|"all"|null)=>cut(every.alerts,r=>r.raisedAt,p)?.length??null;
 const mods=[...new Map((allOrders??[]).map(o=>[o.mod as string,MODALITY[lang][o.mod]])).entries()];
 const dayRows=monthly.map(([d,r])=>[d==="—"?d:showDate(d+"T12:00:00Z",lang),String(r.n),String(r.scans),String(r.ver),String(r.rej),String(r.crit)]);
 const noOrders=orders===null?unreadText(every.requests):undefined;
 const cutNote=full(every.requests)||full(every.repeats)||full(every.alerts)?lang==="fr"?"La liste lue est pleine (200 lignes) : des examens terminés peuvent manquer, ces chiffres sont donc un minimum et ne sont pas comparés à la période précédente."
  :"The list that was read is full (200 rows): finished examinations may be missing, so these figures are a minimum and are not compared with the period before.":null;
 const report:ReportDoc={title:lang==="fr"?"Rapport d’imagerie":"Imaging report",period:period.words+(mod?" · "+(mods.find(x=>x[0]===mod)?.[1]??""):""),before:period.beforeWords,file:"imaging",
  figures:[{key:"o",label:t.reportTiles[0],value:many(orders),before:many(earlier)},{key:"s",label:t.reportTiles[1],value:many(orders,...SCANNED),before:many(earlier,...SCANNED)},
   {key:"v",label:t.reportTiles[2],value:many(orders,"Verified","Released"),before:many(earlier,"Verified","Released")},{key:"r",label:t.reportTiles[3],value:rep(range),before:before&&!full(every.repeats)?rep(before):null},{key:"c",label:t.criticalShort,value:crit(range),before:before&&!full(every.alerts)?crit(before):null}],
  charts:[{key:"exam",title:t.ordersByExam,rows:count(orders??[],o=>o.exam),unread:noOrders},{key:"mod",title:t.ordersByModality,rows:count(orders??[],o=>MODALITY[lang][o.mod]),unread:noOrders},{key:"st",title:t.ordersByStatus,rows:count(orders??[],o=>STATUS[lang][o.st]),unread:noOrders}],
  detail:{title:t.byDay,head:[t.date,t.orders,t.reportTiles[1],t.verified,t.rejectsWord,t.criticalShort],numeric:[1,2,3,4,5],rows:dayRows,total:dayRows.length?totalRow(dayRows,[1,2,3,4,5],lang):undefined,unread:noOrders},
  notes:cutNote?[cutNote]:undefined};
 const medScan=median(ta.flatMap(r=>r.scan!==null?[r.scan]:[])),medReport=median(ta.flatMap(r=>r.report!==null?[r.report]:[]));
 return <ImagingShell>
  <Head variant="imaging" icon={ChartColumn} title={title} sub={sub}/>
  <ReportBar lang={lang} period={period} doc={report} off={orders===null}><ReportFilter label={t.modalityLabel} value={mod} onChange={setMod} options={[["",lang==="fr"?"Tous les types":"All types"],...mods]}/></ReportBar>
  {cutNote&&<Line>{cutNote}</Line>}
  <ReportFigures lang={lang} figures={report.figures}/>
  <Tabs label={title} active={tab} onChange={k=>setTabAt(Math.max(0,t.reportTabs.indexOf(k)))} items={t.reportTabs.map(k=>({key:k,label:k}))}/>
  <Card id="rep-docs" icon={Printer} title={t.documents}><div className="row">{docs.map((d,i)=>TAB_OF_DOC[i]!==t.reportTabs.indexOf(tab)?null:
   <ImagingPrintDoc key={d.name} opens lang={lang} buttonClass="button-secondary b" label={d.name} title={d.name} period={period.words+(mod?" · "+(mods.find(x=>x[0]===mod)?.[1]??""):"")} head={d.head} lines={d.lines} note={d.note}/>)}</div></Card>
  {orders===null?unreadLine(lang,t,()=>void load(),reading)
   :tab===t.reportTabs[1]?<div className={css.grid}>
    <ChartExtras part="turnaround" lang={lang} orders={orders} screening={lists.screening??null} dose={lists.dose??null}/>
    <Card id="rep-ta-scan" icon={ChartColumn} title={t.scanWord}><Line>{medScan===null?"—":fmtHours(medScan)+" h"} · {t.medianWord}</Line></Card>
    <Card id="rep-ta-report" icon={ChartColumn} title={t.reportWord}><Line>{medReport===null?"—":fmtHours(medReport)+" h"} · {t.medianWord}</Line></Card>
    <Card id="rep-ta-days" icon={ChartColumn} title={t.byDay}><Bars label={t.byDay} data={daily.map(([d,r])=>[d,r.verified])}/></Card>
   </div>
   :tab===t.reportTabs[2]?<div className={css.grid}>
    <Card id="rep-q-reason" icon={ChartColumn} title={t.byReason}>{lists.repeats?<Bars label={t.byReason} data={count(lists.repeats,r=>stateLabel(r.reasonCode,lang))}/>:<Line>{lists.repeats===undefined?t.loading:t.retryList}</Line>}</Card>
    {/* Drawn "Quality checks": the QC records of the maintenance register (GET worklists/maintenance-records), counted by result. */}
    <Card id="rep-qc" icon={Wrench} title={lang==="fr"?"Contrôles qualité":"Quality checks"}>{lists.maintenance?(()=>{const qc=lists.maintenance.filter(r=>r.kind==="QC_CHECK");
     return qc.length?<Bars label={lang==="fr"?"Contrôles qualité":"Quality checks"} data={count(qc,r=>stateLabel(r.stateCode,lang))}/>:<Line>{lang==="fr"?"Aucune ligne.":"No rows."}</Line>;})()
     :<Line>{lang==="fr"?"Non lu.":"Not read."}</Line>}</Card>
    <Card id="rep-q-by" icon={ChartColumn} title={t.byRadiographer}>{lists.repeats?<Bars label={t.byRadiographer} data={count(lists.repeats,r=>(r.recordedName||staffName(staff,r.recordedBy,lang)))}/>:<Line>{lists.repeats===undefined?t.loading:t.retryList}</Line>}</Card>
   </div>
   :tab===t.reportTabs[3]?<div className={css.grid}>
    <ChartExtras part="safety" lang={lang} orders={orders} screening={lists.screening??null} dose={lists.dose??null}/>
    <Card id="rep-s-dose" icon={ChartColumn} title={t.doseLabel}>{lists.dose?<Bars label={t.doseLabel} data={count(lists.dose,r=>MODALITY[lang][modOf(r.modalityCode)])}/>:<Line>{lists.dose===undefined?t.loading:t.retryList}</Line>}</Card>
    <Card id="rep-s-crit" icon={ChartColumn} title={t.criticalShort}>{lists.alerts?<Cols label={t.criticalShort} data={count(lists.alerts,a=>CRIT[lang][critOf(a)])}/>:<Line>{lists.alerts===undefined?t.loading:t.retryList}</Line>}</Card>
   </div>
   :tab===t.reportTabs[4]?<div className={css.grid}>
    <ChartExtras part="money" lang={lang} orders={orders} screening={lists.screening??null} dose={lists.dose??null}/>
    <Card id="rep-m-pay" icon={ChartColumn} title={t.payment}>{payRows?<Bars label={t.payment} data={count(payRows,r=>payText(r,lang,t))}/>:<Line>{t.loading}</Line>}</Card>
    <Card id="rep-m-tariff" icon={ChartColumn} title={t.tariffsWord}><Line>{tariffs?.lines?tariffs.lines.filter(l=>l.minor!==null).length+" / "+tariffs.lines.length:"—"}</Line></Card>
   </div>
   :<div className={css.grid}>
    <Card id="rep-exam" icon={ChartColumn} title={t.ordersByExam}>{orders.length?<Bars label={t.ordersByExam} data={count(orders,o=>o.exam)}/>:<Line>{lang==="fr"?"Aucune demande sur cette période.":"No orders in this period."}</Line>}</Card>
    <Card id="rep-mod" icon={ChartColumn} title={t.ordersByModality}>{orders.length?<Bars label={t.ordersByModality} data={count(orders,o=>MODALITY[lang][o.mod])}/>:<Line>{lang==="fr"?"Aucune demande sur cette période.":"No orders in this period."}</Line>}</Card>
    <Card id="rep-st" icon={ChartColumn} title={t.ordersByStatus}>{orders.length?<div className={stageCss.stage}><Cols label={t.ordersByStatus} data={count(orders,o=>STATUS[lang][o.st])}/></div>:<Line>{lang==="fr"?"Aucune demande sur cette période.":"No orders in this period."}</Line>}</Card>
   </div>}
  {/* The same numbers as the charts, day by day, with their total. */}
  <ReportTable key={report.period} lang={lang} detail={report.detail!}/>
 </ImagingShell>;
}


function Help({role}:{role:ImagingRole}){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].help;
 return <ImagingShell>
  <Head variant="imaging" icon={CircleHelp} title={title} sub={sub}/>
  <Card id="help-chain" title={t.chain}><Table caption={t.chain} cols={[t.step,t.who,t.where]} rows={t.chainRows.map(r=>({key:r[0],cells:r}))}/></Card>
  {/* The radiologist has no Settings page in the drawn menu: Help is their way to the first-day set-up. */}
  {role==="radiologist"&&<FirstDayLink lang={lang}/>}
  <Card id="help-not" title={t.notBuiltYet}><p>{t.notBuiltList}</p></Card>
 </ImagingShell>;
}

/** One drawn imaging page. */
export function ImagingDrawnPage({page,profile}:{page:ImagingPage;profile?:string|null}){
 const {lang,t}=useWords();const role=imagingRole(profile);
 if(QUEUES[page])return <OrderQueue page={page} role={role}/>;
 switch(page){
  case "schedule":return <Schedule/>;
  case "new-order":return <NewOrder/>;
  case "patients":return <Patients/>;
  case "registers":return <Registers/>;
  case "reports":return <Reports/>;
   case "radiation-dose-log":return <DoseLogPage/>;
   case "repeat-and-reject":return <RepeatRejectPage/>;
   case "rooms-and-machines":return <MachinesPage/>;
   case "maintenance-and-qc":return <MaintenancePage/>;
   case "staff-dose-badges":return <BadgesPage/>;
   case "contrast-and-consumables":return <ContrastPage/>;
   case "payment-and-cover":return <PaymentPage/>;
   case "tariffs":return <TariffsPage/>;
   case "approvals":return <ApprovalsPage/>;
   case "audit-trail":return <AuditPage/>;
   case "settings":return <SettingsPage/>;
  case "help":return <Help role={role}/>;
  default:{
   const [title,sub]=TITLES[lang][page];const spec=SPEC_TEXT[lang][page]??{};
   const other=SPEC_TEXT[lang==="fr"?"en":"fr"][page]??{};
   const text={title,sub,missing:MISSING[lang][page]??"",...spec};
   const otherText={title:TITLES[lang==="fr"?"en":"fr"][page][0],sub:TITLES[lang==="fr"?"en":"fr"][page][1],missing:MISSING[lang==="fr"?"en":"fr"][page]??"",...other};
   return <ImagingShell><SpecPage variant="imaging" lang={lang} notBuilt={t.notBuilt} spec={{icon:PAGE_ICON[page],actionIcons:[Printer],en:lang==="en"?text:otherText,fr:lang==="fr"?text:otherText}}/></ImagingShell>;
  }
 }
}

// ---------------- the role home (My work) ----------------
const HOME_QUEUES:Record<ImagingRole,ImagingPage[]>={reception:["request-queue","arrival-queue","results-to-release"],radiographer:["arrival-queue","scanning-queue"],
 sonographer:["arrival-queue","scanning-queue","reporting-queue"],radiologist:["request-queue","screening-review","reporting-queue","verification-queue","critical-findings"],
 head:["request-queue","screening-review","arrival-queue","scanning-queue","reporting-queue","verification-queue","critical-findings","results-to-release"]};
const ROLE_TITLE:Record<Lang,Record<ImagingRole,string>>={en:{reception:"Imaging reception",radiographer:"Radiographer",sonographer:"Sonographer",radiologist:"Radiologist",head:"Head of imaging"},
 fr:{reception:"Accueil imagerie",radiographer:"Manipulateur en radiologie",sonographer:"Échographiste",radiologist:"Radiologue",head:"Chef du service d'imagerie"}};

export function ImagingHome({user,profile}:{user:string|null;profile:string|null}){
 const seal=useHomeSeal();
 const {lang,t}=useWords();const role=imagingRole(profile),{dateLocale,vettingRequired,imagingWalkIn,sonographerPreliminaryReports}=useImagingSettings();
 const stepOf=useCallback((o:Ord)=>nextStep(o,role,t,t.notBuilt,vettingRequired,imagingWalkIn,sonographerPreliminaryReports),[role,t,vettingRequired,imagingWalkIn,sonographerPreliminaryReports]);
 const {lists,gate,load,reading}=useImaging(["requests","screening","acquisition","verification","alerts","audit"]);
 const mayAudit=useMayRead("imagingAudit");
 const [totals,setTotals]=useState<Record<string,number>|null>(null);
 useEffect(()=>{let live=true;void imaging<{items:{queue:string;count:number}[]}>("GET","worklists/summary").then(r=>{if(live)setTotals(r.ok&&Array.isArray(r.data?.items)?Object.fromEntries(r.data.items.map(x=>[x.queue.replace(/[A-Z]/g,c=>"_"+c.toLowerCase()),x.count])):null);});return()=>{live=false;};},[lists]);
 const orders=useMemo(()=>lists.requests?withAlerts(lists.requests.map(fromRow),lists):null,[lists]);
 const work=useMemo(()=>orders?byPriority(orders.filter(o=>stepOf(o))).sort((a,b)=>Number(b.crit==="Not communicated")-Number(a.crit==="Not communicated")):null,[orders,stepOf]);
 const identities=usePatientIdentities((orders??[]).map(o=>o.patientId));
 // Drawn "Find a patient or order": the orders this session may read, matched on name, patient number, order number or examination.
 const [findOpen,setFindOpen]=useState(false),[found,setFound]=useState<{q:string;hits:Ord[]}|null>(null);
 const runFind=(q:string)=>{const n=q.trim().toLowerCase();if(!n)return lang==="fr"?"Saisissez un nom ou un numéro.":"Type a name or a number.";
  if(!orders&&lists.requests===undefined)return t.loading;
  if(!orders)return lang==="fr"?"La liste des demandes n'a pas pu être lue.":"The order list could not be read.";
  setFound({q:q.trim(),hits:orders.filter(o=>[o.acc,o.exam,recordNumber(o.patientId),identities[o.patientId]?.name??""].join(" ").toLowerCase().includes(n))});setFindOpen(false);return null;};
 const facilityZone=useFacilityProfile().timeZone;
 const today=useMemo(()=>new Intl.DateTimeFormat(wordsLocale(dateLocale,lang),{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:facilityZone||undefined}).format(new Date()),[lang,facilityZone,dateLocale]);
 if(gate!=="open")return <ImagingShell><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></ImagingShell>;
 const counted:Partial<Record<ImagingPage,number|null>>={
  "request-queue":orders?orders.filter(o=>o.st==="New"||o.st==="Returned").length:null,"screening-review":lists.screening?.length??null,"arrival-queue":orders?orders.filter(o=>o.st==="To schedule"||o.st==="Scheduled"||o.st==="No show"||o.st==="New"&&!vettingRequired).length:null,
  "scanning-queue":lists.acquisition?.filter(r=>r.readyToScan!==false).length??null,"reporting-queue":orders?orders.filter(o=>o.st==="To report"||!!o.reportOpen).length:null,"verification-queue":lists.verification?.length??null,
  "critical-findings":lists.alerts?lists.alerts.filter(a=>a.status!=="ACKNOWLEDGED").length:null,"results-to-release":orders?orders.filter(o=>o.st==="Verified").length:null};
 /** What the database counted; a queue it does not count keeps the count of the rows on this page. */
 const of=(...q:string[])=>totals&&q.every(x=>typeof totals[x]==="number")?q.reduce((n,x)=>n+totals[x],0):undefined;
 const counts:Partial<Record<ImagingPage,number|null>>={...counted,"request-queue":of("to_vet","returned_orders")??counted["request-queue"],"screening-review":of("screening")??counted["screening-review"],
  "verification-queue":of("verification")??counted["verification-queue"],"results-to-release":of("to_release")??counted["results-to-release"]};
 const last=recordPath("imagingRequest",lastOpenedRequest());
 const first=work?.[0];const firstStep=first?stepOf(first):null;
 const critOpen=(lists.alerts??[]).some(a=>a.status!=="ACKNOWLEDGED"&&critOf(a)==="Not communicated");
 const stages:Drawn[]=["New","To schedule","Scheduled","Arrived","To report","Draft","To verify","Verified","Released"];
 return <div className={seal.on?glassClass:undefined} style={seal.style}><ImagingShell><div data-imaging-home={role}>
  <h1 id="my-work" className="visually-hidden">{lang==="fr"?"Mon travail":"My work"}</h1>
  <div className={css.homeTop}>
   <div className={css.welcome} style={{lineHeight:"normal"}}><span>{t.welcome}</span><b>{user??""}</b><small>{ROLE_TITLE[lang][role]} · {t.imaging} · {today}</small></div>
   {first&&firstStep&&!firstStep.why?<Link className={cx("button-primary",css.big)} href={firstStep.href??screenPath(firstStep.screen!)} onClick={()=>carry(first.id)}><Play aria-hidden="true"/>{role==="reception"?t.attendNext:t.takeNext}</Link>
    :<button type="button" className={cx("button-primary",css.big)} disabled aria-describedby={work?"im-next-why":undefined}><Play aria-hidden="true"/>{role==="reception"?t.attendNext:t.takeNext}</button>}
   <button type="button" className={cx("button-secondary",css.big)} onClick={()=>setFindOpen(true)}><Search aria-hidden="true"/>{t.find}</button>
   {last?<Link className={cx("button-secondary",css.big)} href={last}><RotateCcw aria-hidden="true"/>{t.resume}</Link>
    :<button type="button" className={cx("button-secondary",css.big)} disabled title={lang==="fr"?"Rien à reprendre : ouvrez d'abord un dossier.":"Nothing to resume yet: open a record first."}><RotateCcw aria-hidden="true"/>{t.resume}</button>}
   {work&&!(first&&firstStep&&!firstStep.why)&&<p id="im-next-why" role="status" className={firstStep?.why?undefined:"visually-hidden"}>{firstStep?.why??t.nothingForYou}</p>}
  </div>
  {critOpen&&<div className={css.crit} role="alert"><TriangleAlert aria-hidden="true"/>{t.critWaiting}<GoButton row href={imagingHref("critical-findings")} icon={Eye} label={t.open}/></div>}
  {findOpen&&<FormDialog title={lang==="fr"?"Trouver un patient ou une demande":"Find a patient or order"} lang={lang} ok={t.find} close={lang==="fr"?"Fermer":"Close"}
   fields={[{name:"q",label:lang==="fr"?"Nom, numéro du patient ou numéro de demande":"Name, patient number or order number",required:true}]}
   onSubmit={v=>runFind(v.q??"")} onClose={()=>setFindOpen(false)}/>}
  {found&&<DrawnDialog wide label={(lang==="fr"?"Résultats pour « ":"Results for “")+found.q+(lang==="fr"?" »":"”")} onClose={()=>setFound(null)}>
   <div className="ch"><h2>{(lang==="fr"?"Résultats pour « ":"Results for “")+found.q+(lang==="fr"?" »":"”")}</h2></div>
   {found.hits.length===0?<p>{lang==="fr"?"Aucune demande ne correspond.":"No order matches."}</p>
    :<Table caption={t.find} cols={[t.patient,t.exam,t.status,""]} rows={found.hits.slice(0,50).map(o=>({key:o.id,cells:[<Who key="w" o={o} who={identities[o.patientId]} lang={lang}/>,
     <span key="e">{o.exam}<small className={css.sub}>{o.acc}</small></span>,<Pill key="s" tone={STATUS_TONE[o.st]}>{STATUS[lang][o.st]}</Pill>,
     <GoButton key="o" row href={recordPath("imagingRequest",o.id)??screenPath("M12-S01")} icon={Eye} label={t.open}/>]}))}/>}
  </DrawnDialog>}
  <Tiles label={t.myQueue} items={HOME_QUEUES[role].map(p=>({key:p,icon:PAGE_ICON[p],label:TITLES[lang][p][0],value:counts[p]??"—",href:imagingHref(p)}))}/>
  <div className={css.split}>
   <Card flush id="home-queue" icon={ClipboardCheck} title={t.myQueue}>
    {work===null?unreadLine(lang,t,()=>void load(),lists.requests===undefined)
     :work.length===0?<Empty>{t.nothingForYou}</Empty>
     :<Table caption={t.myQueue} cols={[t.patient,t.exam,t.priority,t.status,t.nextStep]} rows={work.slice(0,10).map(o=>{const s=stepOf(o)!;return {key:o.id,cells:[
      <Who key="w" o={o} who={identities[o.patientId]} lang={lang}/>,<span key="e">{o.exam}<small className={css.sub}>{o.acc}</small></span>,
      <Pill key="p" tone={PRIORITY_TONE[o.pri]}>{PRIORITY[lang][o.pri]}</Pill>,<Pill key="s" tone={STATUS_TONE[o.st]}>{STATUS[lang][o.st]}</Pill>,<StepButton key="n" row step={s} o={o}/>]};})}/>}
   </Card>
   <aside className={cx(css.card,css.side)} aria-label={t.firstInLine}>{first?<><small className={css.sub}>{t.firstInLine}</small><OrderSide o={first} who={identities[first.patientId]} lang={lang} step={firstStep} onPick={()=>undefined} options={[]}/></>
    :work===null?<p>{lists.requests===undefined?t.loading:lang==="fr"?"Cette liste n'a pas pu être lue. Cela ne signifie pas qu'elle est vide.":"This list could not be read. This does not mean it is empty."}</p>
    :<><h2><CircleCheck size={18} aria-hidden="true" style={{verticalAlign:"text-bottom",marginInlineEnd:6}}/>{t.allClear}</h2><p>{t.nothingForYou}</p></>}</aside>
  </div>
  <div className={css.grid}>
   <Card id="home-stage" icon={ChartColumn} title={t.byStage}>{orders?<div className={stageCss.stage}><Cols label={t.byStage} data={stages.map(s=>[STATUS[lang][s],orders.filter(o=>o.st===s).length])}/></div>:<Line>{lists.requests===undefined?t.loading:lang==="fr"?"Non lu.":"Not read."}</Line>}</Card>
   <Card id="home-mod" icon={ChartColumn} title={t.ordersByModality}>{orders?(orders.length?<Bars label={t.ordersByModality} data={count(orders,o=>MODALITY[lang][o.mod])}/>:<Line>{lang==="fr"?"Aucune demande pour l’instant.":"No orders yet."}</Line>):<Line>{lists.requests===undefined?t.loading:lang==="fr"?"Non lu.":"Not read."}</Line>}</Card>
   <Card id="home-latest" icon={History} title={t.latest}>{lists.audit?lists.audit.length===0?<Line>{lang==="fr"?"Rien d’enregistré pour l’instant.":"Nothing recorded yet."}</Line>:<ul className={css.timeline}>{lists.audit.slice(0,5).map((a,i)=><li key={String(a.seq)+i}><b>{stateLabel(a.eventType,lang)}</b><small>{when(a.occurredAt)}{a.accessionNumber?" · "+a.accessionNumber:""}</small></li>)}</ul>:<Line>{lists.audit===undefined?t.loading:!mayAudit?(lang==="fr"?"Le journal n’est pas montré à votre poste.":"The history is not shown to your job."):lang==="fr"?"Non lu.":"Not read."}</Line>}</Card>
  </div>
  <HomeExtras lang={lang} reports={role==="radiologist"||role==="sonographer"&&sonographerPreliminaryReports||role==="head"} money={role==="reception"}/>
   </div></ImagingShell></div>;
}
