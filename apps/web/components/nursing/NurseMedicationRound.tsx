"use client";
/**
 * The nurse's Medication round exactly as drawn (3-nurse.html, 13 Dec 2026, "<DOSE>" block): the round list, one page per patient with the
 * patient card, the allergy and identity checks, one card per dose with its Give form (amount, time, batch, expiry, site, late reason,
 * controlled-medicine witness), Not given with its reasons, the record with Add a correction note, and the toast line. It replaces every
 * M09 screen for a nurse (owner, 13 Dec: total replacement); other roles keep DoseAdministrationWorkbench.
 *
 * Safety (AGENTS.md section 5, not settings): "Record as given" runs the server's pre-administration check first (identity, the five rights,
 * allergy and dose safety from the approved policy); a refusal is shown in the one CriticalAlert and nothing is recorded. A controlled medicine
 * needs a second person: they type their staff ID and PIN here (verb witnessPin: the web server has the sign-in service check the PIN and only
 * its signed proof reaches the clinical service), or they confirm from their own list (Witness requests) when the hospital's policy switches the
 * bedside PIN off or the check is not available. "Ask pharmacy / Ask the doctor" opens the drawn question form and sends it through the
 * M37 compose command (POST /api/operations/proxy/connectors/M37/compose, one message to one chosen staff member).
 * The PIN is read once from an uncontrolled field, cleared at once, never kept in React state, storage, the command key or the offline queue
 * (medicationCall refuses offline), and never shown in a message. Dose records are only added to: a correction is a linked record.
 *
 * No medicine, dose, unit, site or reason is written here: they come from the order, the MAR and the hospital's approved lists. The route codes
 * below only choose which drawn fields are shown (site, rate); they decide nothing about the dose.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {sendSave} from "../../lib/answer-lost";
import {SavedNotice,useSavedNotice} from "../ui/SavedNotice";
import {BedMark} from "../ui/BedMark";
import "../drawn/Dw3";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {ArrowLeft,ArrowRight,Check,Clock,HelpCircle,Pencil,Phone,Pill,Play,RefreshCw,ScanLine,Send,SquareUser,TriangleAlert,UserCheck,Users,X} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {intentIds,keptCommands,uuidV4} from "../../lib/uuid";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {refusedMessage,refusedWith,serverMessage} from "../../lib/clinical/server-message";
import {DOCTOR_REPORT_TEXT,doseIsReported} from "./nurse-doctor-report";
import {NurseSheetButton} from "./NursePrintSheet";
import {medicationCall} from "../../lib/dose-administration/client";
import {routeUse as routeUseOf} from "../../lib/dose-administration/route-use.mjs";
import {missingWords} from "../dose-administration/missing-details";
import {medicationCall as orderCall} from "../../lib/medication/client";
import {nursingCall} from "../../lib/nursing/client";
import {allergyCall} from "../../lib/allergies/client";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {takeContext} from "../../lib/dose-administration/task-context";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {routeWords} from "../../lib/medication/route-words.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {isRefusalCode,refusalKind} from "../../lib/app-shell/module-status.mjs";
import {RefusalState} from "../app-shell/RefusalState";
import {cachedGetJson} from "../../lib/request-cache.mjs";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {DateInput} from "../ui/DateInput";
import {givenDay} from "../../lib/dose-administration/given-day.mjs";
import {facilityDayOf,facilityInstant,facilityToday,showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {CheckField,CriticalAlert,CriticalAlerts,StateMessage,confirmAccessible,facilityInputToIso,type AllergyState} from "../dashboards/kit";
import {SubstancePicker,type Substance} from "../allergies/SubstancePicker";
import {errorText} from "../dose-administration/dose-administration-i18n";
import {WardStockUse} from "./WardStockUse";
import {ChartCard,ChartGrid,DRAWN_TEXT,DrawnHead,ListFoot,ListTools,PrintRow,SortHead,headAction,listClass,listIn,usePages} from "./NurseKit";
import {Dw3Page} from "./Dw3Page";
import {Cols,Ring,type ChartRow} from "../dashboards/nurse/NurseCharts";
import {useHospitalWords} from "../../lib/triage/use-hospital-words";
import {MED_ROUND_TEXT,type Lang,type MedKey} from "./nurse-medication-round-i18n";
import css from "./nurse-medication-round.module.css";

/** Contract PatientOnRound and DoseOnRound: null or absent is shown as a dash. */
type Place={recordNumber?:string|null;ward?:string|null;bed?:string|null;weight?:string|null};
type OnRound={lastGivenAt?:string|null;lastGivenLate?:boolean;reason?:string|null;prescriberId?:string|null;pharmacyState?:"AWAITING"|"RELEASED"|"HANDED_OVER"|"DEPARTMENT_STOCK"|null;witnessRequired?:boolean|null;controlled?:boolean|null};
type Due=Place&OnRound&{doseId:string;patientId:string;encounterId?:string|null;orderId?:string;medicationDisplay:string|null;scheduledAt:string|null;overdue:boolean;doseValue?:string|null;unit?:string|null;route?:string|null};
/** A signed order of a patient in a bed with no dose to come: no times yet, times ended, or to be given when needed. */
type NoTimes=Place&{orderId:string;patientId:string;prescriberId:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null;frequency:string|null;need:"NO_TIMES"|"TIMES_ENDED"|"AS_NEEDED";lastGivenAt:string|null;againFrom?:string|null};
type Worklist={items:Due[];total:number;overdue:number;withoutTimes?:NoTimes[];withoutTimesTruncated?:boolean};
type Dose=OnRound&{doseId:string;orderId?:string;orderVersion:number;medication:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null;scheduledAt:string|null;status:string;late:boolean;record:{occurredAt:string;givenLate?:boolean}|null};
type Mar=Place&{patientId:string;doses:Dose[]};
type Hist={record:Record<string,unknown>;corrections:Record<string,unknown>[]};
type PickLists={identityMethods:{code:string;manual:boolean}[];reasonCodes:Record<"OMITTED"|"REFUSED"|"HELD"|"LATE"|"CORRECTION",string[]>;escalationRequiredOutcomes:string[];correctionWitnessRequired:boolean;labels:Record<string,{en?:string;fr?:string}>;
 administrationSites?:{system:string;code:string;en:string;fr:string;uses:("VEIN"|"INJECTION")[]}[];bedsideWitnessPin?:boolean;manualDoseSecondPerson?:boolean;batchAndExpiryRequired?:boolean;mayRecordDoses?:boolean};
type WitnessRequest={checkId:string;doseId:string;patientId:string;checkedBy:string;validUntil:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null};
type Check={checkId:string;safetyRevision:number;witnessRequired:boolean;orderVersion:number;givenAt?:string};
type Ident={method:string;scanRef:string;scanReason:string};
const SCAN_REASONS=["SCANNER_UNAVAILABLE","WRISTBAND_UNREADABLE","PRODUCT_CODE_UNREADABLE","VERIFICATION_SERVICE_UNAVAILABLE"] as const;
const DONE=new Set(["ADMINISTERED","HELD","REFUSED","OMITTED"]);
/** "Try again later (stays due)": drawn reasons that write nothing, because a held dose is final. They live only on this screen. */
const LATER=["absent","fasting"] as const;
const NOT_GIVEN=["REFUSED","OMITTED","HELD"] as const;
/** An answer, although it comes with status 503: the scanned code could not be verified and nothing was recorded. */
const SCAN_REFUSED="bedside_verification_unavailable";
/** No answer about this step: the line, the web server or the service was away. Everything else is an answer, also a witness check that is not in use. */
const noAnswer=(status:number,code:string)=>(status===0||status>=500)&&refusalKind(status,code)==="unreachable"&&code!=="witness_pin_unavailable"&&code!==SCAN_REFUSED&&/^(offline|invalid_response|request_failed|internal_error)$|_unavailable$|_answer_lost$/.test(code);
/** The job may not do this one step: said beside the dose. The round itself stays, for a page that turns empty explains nothing. */
const stepOnly=(status:number,code:string)=>refusalKind(status,code)==="role";
/** Answers that say nothing about the dose itself (no connection, a busy service, an amount typed wrongly): the nurse may simply press again. */
const TRY_AGAIN=/^(offline|aborted|wrong_dose|given_in_future|given_before_prescription|invalid_\w+|lock_timeout|request_failed|medication_\w*(unavailable|error|too_large))$/;
/** Which drawn fields a route needs, from its code: a drip or vein, another injection, neither, or not known (then the fields are offered, not required). */
const routeUse=(route:string|null|undefined)=>routeUseOf(codeOf(route));
/** Drawn "month/year" (06/2027) to the contract's YYYY-MM, or "" when it is not one. */
const expiryOf=(v:string)=>{const m=/^(0[1-9]|1[0-2])\/(20\d\d)$/.exec(v.trim());return m?m[2]+"-"+m[1]:"";};
const showExpiry=(v:string)=>{const m=/^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(v);return m?(m[3]?m[3]+"/":"")+m[2]+"/"+m[1]:v;};
/** The next time the hospital clock shows HH:MM, for a review by the doctor. */
const nextAt=(hhmm:string)=>{const iso=todayAt(hhmm),at=iso?Date.parse(iso):NaN;return Number.isFinite(at)?new Date(at<Date.now()?at+86400000:at).toISOString().replace(/\.\d{3}Z$/,"Z"):"";};
const EMPTY_FORM={amt:"",tm:"",day:"",dayMine:"",lot:"",exp:"",site:"",rate:"",pain:"",lr:"",wid:"",waste:"",com:"",sup:"HOSPITAL",why:"",tryAt:"",det:"",esc:"",rev:"",hold:"",nk:"",nkr:""};
const newCommand=()=>uuidV4().toLowerCase();
const codeOf=(v:string|null|undefined)=>v?(v.includes(" | ")?v.slice(v.lastIndexOf(" | ")+3):v):"";
const coded=(v:string|null|undefined)=>{if(!v)return undefined;const i=v.indexOf(" | ");return i>0?{system:v.slice(0,i),code:v.slice(i+3)}:undefined;};
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));
const nowHHMM=()=>{const v=showTime(Date.now(),{part:"time"});return /^\d{2}:\d{2}$/.test(v)?v:"";};
const todayAt=(hhmm:string)=>/^\d{2}:\d{2}$/.test(hhmm)?facilityInputToIso(facilityToday()+"T"+hhmm):"";
/** A time on a hospital day, on the hospital's own clock. */
const instantAt=(day:string,hhmm:string)=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&/^\d{2}:\d{2}$/.test(hhmm)?(facilityInstant(day,hhmm)??facilityInputToIso(day+"T"+hhmm)).replace(/\.\d{3}Z$/,"Z"):"";
const nearestDay=(hhmm:string,due:string|null|undefined)=>givenDay(hhmm,due,Date.now(),facilityToday(),facilityDayOf,instantAt);

/**
 * The medication round: order, patient identity, allergy and dose checks, then given or not given. A dose is recorded only after the service accepted
 * the check for this patient and this version of the order. A repeated press sends the same command, so a lost reply never records a dose twice.
 */
export function NurseMedicationRound(){
 useFacilityProfile();const messages=useModuleOn("M37");
 const [lang]=useShellLanguage();const t=useCallback((k:MedKey)=>MED_ROUND_TEXT[lang as Lang][k],[lang]);
 const ownReasons=useHospitalWords("scanReasons");   // the hospital's own reasons after the standard ones
 const staff=useStaffDirectory();
 const staffName=(ref:unknown)=>typeof ref==="string"?staff.find(ref)?.displayName??t("unknown"):"—";
 // toast: what was refused or is still missing (stays until closed, or until the next message); saved: what was recorded.
 const notice=useSavedNotice(),toast=notice.fail,saved=notice.say;
 const [refusal,setRefusal]=useState("");
 const [busy,setBusy]=useState(false);
 // ---- lists ----
 // "Awaiting pharmacy" comes with each dose (pharmacyState). Unknown (null) is never counted. DEPARTMENT_STOCK: the ward gives it from the stock of the department, the pharmacy is not waited for.
 const phOf=(d:OnRound)=>d.pharmacyState==="AWAITING";
 const [work,setWork]=useState<Worklist|null>(null),[workFail,setWorkFail]=useState(false),[workStale,setWorkStale]=useState(false);
 /** The list of doses is not part of this job: said in its place. */
 const [notMine,setNotMine]=useState(false);
 const [pick,setPick]=useState<{state:"loading"|"ok"|"failed"|"unconfigured";data:PickLists|null}>({state:"loading",data:null});
 const [witnessQ,setWitnessQ]=useState<{state:"loading"|"ok"|"failed"|"hidden";items:WitnessRequest[]}>({state:"loading",items:[]});
 const [query,setQuery]=useState(""),[chip,setChip]=useState("all");
 const [sort,setSort]=useState<{key:"ward"|"patient"|"medicine"|"due"|"state";dir:1|-1}>({key:"ward",dir:1}); // drawn order: by ward and bed
 // ---- this screen's own session facts (nothing is stored) ----
 const [stops,setStops]=useState<Record<string,string>>({});       // dose -> refusal code of its pre-administration check
 const [later,setLater]=useState<Record<string,string>>({});       // dose -> "try again at" time
 const [checks,setChecks]=useState<Record<string,Check>>({});
 const [given,setGiven]=useState<Record<string,string>>({});        // dose -> time recorded on this screen (list until the next refresh)
 // ---- patient page ----
 const [cur,setCur]=useState<string|null>(null);
 /** The patient open now, known at once also to an answer or a step that began before the change. */
 const curNow=useRef<string|null>(null);
 const [marRead,setMar]=useState<Mar|null>(null),[marFail,setMarFail]=useState(false);
 /** The medicines belong to the patient they were read for: under any other patient there is no list, and so no button. */
 const mar=marRead&&cur&&marRead.patientId.toLowerCase()===cur.toLowerCase()?marRead:null;
 // Giving a dose has several steps (check, second person, record). Until the last answer no other button works.
 const acting=useRef(false),[inAct,setInAct]=useState(false);
 const oneAct=async(run:()=>Promise<void>|void)=>{if(acting.current)return;acting.current=true;setInAct(true);try{await run();}finally{acting.current=false;setInAct(false);}};
 const [person,setPerson]=useState<{dob:string|null}|null>(null);
 const [scanRefused,setScanRefused]=useState(false);                   // the last scan could not be verified: said beside the two ways to identify
 const [ident,setIdent]=useState<Ident|null>(null);const [idForm,setIdForm]=useState<{mode:"manual"|"scan";method:string;scanRef:string;scanReason:string}|null>(null);
 const [open,setOpen]=useState(""),[mode,setMode]=useState<""|"no">("");
 const [lateAsked,setLateAsked]=useState("");                          // dose the server called late after the chart was read
 const [already,setAlready]=useState("");                              // dose the nurse says was already given: real time and reason, whatever the limit
 const [anyway,setAnyway]=useState("");                                // dose given although the pharmacy has not released it (ward stock)
 const [asked,setAsked]=useState<Record<string,string>>({});         // dose -> time the question was sent from this screen
 const [form,setForm]=useState(EMPTY_FORM);
 /** The corrected time belongs to the day of the record, not to today. */
 const amendDay=(d:Dose)=>noteForm.day||nearestDay(noteForm.tm,d.record?.occurredAt??d.scheduledAt),amendedAt=(d:Dose)=>instantAt(amendDay(d),noteForm.tm);
 const up=(k:keyof typeof form)=>(v:string)=>setForm(f=>({...f,[k]:v}));
 const pinRef=useRef<HTMLInputElement>(null);
 const [alg,setAlg]=useState({choice:"",source:"",substance:{system:"",code:"",display:"",text:""} as Substance});
 const [algLocal,setAlgLocal]=useState<AllergyState|null>(null);
 const [hist,setHist]=useState<Record<string,Hist|"failed">>({});
 // V601 effect check after a dose (append-only, through the M10 nursing proxy): the choice per dose and the checks already kept.
 const [effPick,setEffPick]=useState<Record<string,string>>({});
 const [effChecks,setEffChecks]=useState<Record<string,Record<string,unknown>[]>>({});
 const effCmds=useRef<Record<string,string>>({});
 const loadEffects=useCallback(async(doseId:string)=>{const r=await nursingCall("GET","doses/"+doseId.toLowerCase()+"/effect-checks");if(r.ok&&Array.isArray(r.data.items))setEffChecks(p=>({...p,[doseId]:r.data.items as Record<string,unknown>[]}));},[]);
 const [note,setNote]=useState(""),[noteForm,setNoteForm]=useState({kind:"",reason:"",tm:"",day:""});
 const allergyRead=usePatientAllergyStatus(cur,lang as Lang);
 const allergy=algLocal??allergyRead;
 const names=usePatientNames([...(work?.items??[]).map(d=>d.patientId),...(work?.withoutTimes??[]).map(o=>o.patientId),...witnessQ.items.map(w=>w.patientId),cur]);
 const name=(id:string)=>names(id);
 // A command id survives a lost reply, so pressing again replays instead of recording twice. The key never contains the PIN.
 const pending=useRef<Record<string,string>>({});
 const kept=useRef(keptCommands()).current,allergyIds=useRef(intentIds(newCommand)).current;
 async function send<T=Record<string,unknown>>(verb:string,subject:string,body:Record<string,unknown>,opts?:{secret?:Record<string,string>;ifMatch?:number;quiet?:boolean}):Promise<{ok:true;status:number;data:T}|{ok:false;status:number;code:string;lost:boolean}>{
  const key=JSON.stringify([verb,subject,body,opts?.ifMatch]);const commandId=pending.current[key]??(pending.current[key]=newCommand());
  setBusy(true);
  const r=await medicationCall<T>("POST",verb+"/"+subject.toLowerCase(),{body:{commandId,...body,...(opts?.secret??{})},ifMatch:opts?.ifMatch});
  setBusy(false);
  if(r.status>0&&r.status<500&&r.status!==401)delete pending.current[key];
  if(r.ok){void import("../../lib/billing-and-cashier/queue-events").then(m=>m.announceQueueChanged());return {ok:true,status:r.status,data:r.data};}
  // No answer says nothing about the page: the rows and what was typed stay, and the same command is sent again.
  const lost=noAnswer(r.status,r.error);
  // The step says it beside the identity; the page itself is not refused.
  if(r.error===SCAN_REFUSED)return {ok:false,status:r.status,code:r.error,lost:false};
  if(!opts?.quiet&&!lost&&isRefusalCode(r.error)&&!stepOnly(r.status,r.error))setRefusal(r.error);
  return {ok:false,status:r.status,code:r.error,lost};
 }
 /** This screen's own words for a refusal first, then the shared ones. */
 const failText=(code:string)=>(MED_ROUND_TEXT[lang as Lang] as Record<string,string>)["x_"+code]??errorText(lang as Lang,code);
 /** Why a step was refused; when no answer came back, that is said instead: nobody knows then whether it was recorded. */
 const sayWhy=(r:{code:string;lost:boolean})=>toast(r.lost?t("noAnswer"):t("denied")+failText(r.code));
 /** The step of the open dose whose answer was lost, for "Try again". Dropped as soon as the step begins again. */
 const [lost,setLost]=useState<{doseId:string;patient:string;step:"give"|"no";why:string;escalation:string}|null>(null);
 async function loadWork(){
  const r=await medicationCall<Worklist>("GET","worklist?page=0&size=100");
  if(r.ok&&Array.isArray(r.data.items)){setWork(r.data);setWorkFail(false);setWorkStale(false);}
  else if(!r.ok&&!noAnswer(r.status,r.error)&&isRefusalCode(r.error)){setWork(null);if(stepOnly(r.status,r.error))setNotMine(true);else setRefusal(r.error);}
  // Rows already read stay, with a line that they may be out of date.
  else if(work)setWorkStale(true);
  else{setWork(null);setWorkFail(true);}
 }
 async function loadPick(){
  const r=await medicationCall<PickLists>("GET","pickLists");
  if(r.ok&&Array.isArray(r.data.identityMethods))setPick({state:"ok",data:r.data});
  else setPick(p=>!r.ok&&r.error==="policy_unconfigured"?{state:"unconfigured",data:null}:p.state==="ok"?p:{state:"failed",data:null});   // rules already read stay
 }
 async function loadWitnessQueue(){
  const r=await medicationCall<{items:WitnessRequest[]}>("GET","witnessRequests");
  if(r.ok&&Array.isArray(r.data.items))setWitnessQ({state:"ok",items:r.data.items});
  else if(!r.ok&&(r.status===403||isRefusalCode(r.error)))setWitnessQ({state:"hidden",items:[]});
  else setWitnessQ(q=>q.state==="ok"?q:{state:"failed",items:[]});
 }
 const marTicket=useRef(0);
 async function loadMar(patient:string){
  if(patient!==curNow.current)return;   // asked by a step of the patient before
  const ticket=++marTicket.current;setMarFail(false);
  const r=await medicationCall<Mar>("GET","mar/"+patient.toLowerCase());
  if(ticket!==marTicket.current||patient!==curNow.current)return;
  if(r.ok&&String(r.data.patientId??"").toLowerCase()===patient.toLowerCase()&&Array.isArray(r.data.doses)){
   setMar(r.data);
   for(const d of r.data.doses)if(DONE.has(d.status)){void loadHist(d.doseId);if(d.status==="ADMINISTERED")void loadEffects(d.doseId);}
  }else{setMar(null);setMarFail(true);}
 }
 async function loadHist(dose:string){
  const r=await medicationCall<Hist>("GET","history/"+dose.toLowerCase());
  setHist(h=>({...h,[dose]:r.ok&&r.data&&typeof r.data.record==="object"?r.data:"failed"}));
 }
 /** A slow answer about the patient before is dropped: only the last patient asked for is shown. */
 const personFor=useRef("");
 async function loadPerson(patient:string){
  personFor.current=patient;setPerson(null);
  try{
   const r=await cachedGetJson("/api/registry/proxy/read/"+encodeURIComponent(patient),{ttlMs:0});
   const v=r.status===200&&r.body&&typeof r.body==="object"?r.body as {patientId?:unknown;dateOfBirth?:unknown}:null;
   if(personFor.current!==patient)return;
   setPerson({dob:v&&v.patientId===patient&&typeof v.dateOfBirth==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)?v.dateOfBirth:null});
  }catch{if(personFor.current===patient)setPerson({dob:null});}
 }
 useEffect(()=>{void loadWork();void loadPick();void loadWitnessQueue();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 useAutoRefresh(()=>{void loadWork();void loadWitnessQueue();},!busy&&!refusal&&!cur);
 // Rules that were not read, not yet in force, or a registration still missing: asked again by itself, so the round opens as soon as it is put right.
 useAutoRefresh(()=>loadPick(),!busy&&!refusal&&(pick.state==="failed"||pick.state==="unconfigured"||pick.data?.mayRecordDoses===false));
 const labelOf=(code:string)=>pick.data?.labels?.[code]?.[lang as Lang]??code;
 // ---- navigation ----
 const clearPin=()=>{if(pinRef.current)pinRef.current.value="";};
 const openDose=(d:Dose|null)=>{clearPin();setOpen(d?d.doseId:"");setMode("");setNote("");setAnyway("");setAlready("");
  setForm({...EMPTY_FORM,amt:d?.doseValue??"",tm:nowHHMM(),day:facilityToday()});};
 const start=(patient:string,dose?:string)=>{
  clearPin();curNow.current=patient;
  if(patient!==cur){setMarFail(false);setIdent(null);setIdForm(null);setScanRefused(false);setMar(null);setHist({});setAlgLocal(null);setAlg({choice:"",source:"",substance:{system:"",code:"",display:"",text:""}});void loadMar(patient);void loadPerson(patient);}
  setCur(patient);setOpen(dose??"");setMode("");setNote("");setAnyway("");setAlready("");
  setForm({...EMPTY_FORM,tm:nowHHMM(),day:facilityToday()});
  if(typeof window!=="undefined")window.scrollTo(0,0);
 };
 // A patient handed over from another screen (the ward record's Record a dose) opens at once, as the doctor workbench does (takeActivePatient).
 const handedOnce=useRef(false);
 // "Give dose" on a list names the dose as well: its card opens at once, so nobody presses Give twice. The dose is used only for the patient it was
 // handed over with; identity, allergy, dose and witness checks of the card are the same as from this page's own list.
 useEffect(()=>{if(handedOnce.current)return;handedOnce.current=true;const h=takeActivePatient(),task=takeContext();
  const patient=(h?.patient??task?.patient??"").toLowerCase();
  if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(patient))start(patient,task?.patient===patient?task.dose:undefined);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 /** "Give an as-needed dose now": the service adds one dose of the order as signed, then its card opens for the usual checks.
  * Given again before the prescribed interval ended: the nurse is warned first and goes on with a reason. The service asks the same, also when this list is old. */
 const [soon,setSoon]=useState<{orderId:string;why:string}|null>(null);
 const asNeededNow=async(o:NoTimes,earlyReason="")=>{
  if(!earlyReason&&o.againFrom&&Date.parse(o.againFrom)>Date.now())return setSoon({orderId:o.orderId,why:""});
  const from=curNow.current,key="as-needed "+o.orderId+earlyReason;const commandId=pending.current[key]??(pending.current[key]=newCommand());
  setBusy(true);
  const r=await orderCall<{doseId?:string}>("POST","asNeededDose/"+o.orderId.toLowerCase(),{commandId,...(earlyReason?{earlyReason}:{})});
  setBusy(false);
  if(r.status>0&&r.status<500&&r.status!==401)delete pending.current[key];
  if(!r.ok&&r.error==="as_needed_too_soon")return setSoon({orderId:o.orderId,why:""});
  if(r.ok&&typeof r.data.doseId==="string"){setSoon(null);if(curNow.current===from)start(o.patientId.toLowerCase(),r.data.doseId);return;}
  if(!r.ok&&noAnswer(r.status,r.error))return toast(t("noAnswer"));
  if(!r.ok&&isRefusalCode(r.error)&&!stepOnly(r.status,r.error)){setRefusal(r.error);return;}
  toast(t("denied")+failText(r.ok?"request_failed":r.error));
 };
 const back=()=>{clearPin();curNow.current=null;setMar(null);setCur(null);setOpen("");setMode("");void loadWork();};
 const waiting=(d:Due)=>!given[d.doseId]&&!stops[d.doseId]&&!later[d.doseId]&&!phOf(d);
 const next=()=>{const items=(work?.items??[]).filter(d=>waiting(d)&&d.patientId!==cur);const d=items.find(x=>x.overdue)??items[0];
  if(d)start(d.patientId,d.doseId);else saved(t("tNoOther"));};
 // ---- MAR dose of the open card: prefill the amount once it is read ----
 useEffect(()=>{if(!mar||!open)return;const d=mar.doses.find(x=>x.doseId===open);if(d)setForm(f=>f.amt?f:{...f,amt:d.doseValue??""});},[mar,open]);
 // ---- identity ----
 const manual=(pick.data?.identityMethods??[]).filter(m=>m.manual).map(m=>m.code),scanning=(pick.data?.identityMethods??[]).filter(m=>!m.manual).map(m=>m.code);
 const batchAsked=pick.data?.batchAndExpiryRequired!==false;
 /** The service would refuse every dose of this person: it is said at the top of the page, with who solves it, and no form is offered. */
 const mayNotRecord=pick.data?.mayRecordDoses===false;
 /** Why reasons and identity checks cannot be chosen: not in force yet (and who does it), still being read, or not read. These are three different things. */
 const rulesWhy=pick.state==="unconfigured"?errorText(lang as Lang,"policy_unconfigured"):pick.state==="loading"?t("rulesReading"):t("rulesUnread");
 const beginId=(how:"manual"|"scan")=>{
  if(pick.state!=="ok")return toast(rulesWhy);
  const list=how==="manual"?manual:scanning;
  setIdForm({mode:how,method:list.length===1?list[0]:"",scanRef:"",scanReason:""});
 };
 const confirmId=()=>{
  if(!idForm)return;
  if(!idForm.method)return toast(t("tChoose"));
  if(idForm.mode==="manual"&&!idForm.scanReason)return toast(t("tReason"));
  if(idForm.mode==="scan"&&!idForm.scanRef.trim())return toast(t("tScan"));
  setIdent({method:idForm.method,scanRef:idForm.mode==="scan"?idForm.scanRef.trim():"",scanReason:idForm.mode==="manual"?idForm.scanReason:""});setIdForm(null);setScanRefused(false);
 };
 // ---- allergy ----
 const saveAllergy=async()=>{
  if(!cur)return;
  if(!alg.choice||!alg.source)return toast(t("tChoose"));
  const intent=JSON.stringify([cur,alg]),commandId=allergyIds.id(intent);
  setBusy(true);
  const r=alg.choice==="none"
   ?await allergyCall("POST","assess/"+cur.toLowerCase(),{body:{commandId,kind:"NO_KNOWN_ALLERGIES",sourceType:alg.source}})
   :await allergyCall("POST","record/"+cur.toLowerCase(),{body:{commandId,type:"allergy",verificationStatus:"unconfirmed",sourceType:alg.source,
     substance:alg.substance.code?{system:alg.substance.system,code:alg.substance.code,...(alg.substance.display?{display:alg.substance.display}:{})}:{text:alg.substance.text.trim()}}});
  setBusy(false);allergyIds.settle(intent,r.status);
  if(!r.ok)return toast(refusedWith(t("denied"),r.error,errorText(lang as Lang,r.error)));
  if(curNow.current!==cur)return saved(t("allergySaved"));   // the answer belongs to the patient before
  setAlgLocal(alg.choice==="none"?{status:"none"}:{status:"present",summary:alg.substance.display||alg.substance.text.trim()});saved(t("allergySaved"));
 };
 // ---- give ----
 // The form opens at the present time, today. When the nurse types another time, the day follows the due time until the nurse chooses it.
 const dayGiven=(d:Dose)=>form.day||nearestDay(form.tm,d.scheduledAt);
 const occurred=(d:Dose)=>instantAt(dayGiven(d),form.tm);
 const setGivenTime=(tm:string)=>setForm(f=>({...f,tm,day:f.dayMine?f.day:""}));
 /** The server's pre-administration check: identity, the five rights, allergy and dose safety. A refusal stops the dose and is shown in CriticalAlert. */
 async function check(d:Dose):Promise<Check|null>{
  const have=checks[d.doseId],was=already===d.doseId;
  // A dose already given is recorded with exactly the time that was checked.
  if(have&&have.orderVersion===d.orderVersion&&(!was||have.givenAt===occurred(d)))return have;
  if(!cur||!ident)return null;
  const r=await send<{checkId:string;safetyRevision:number;witnessRequired:boolean}>("check",d.doseId,{doseId:d.doseId.toLowerCase(),patientId:cur.toLowerCase(),orderVersion:d.orderVersion,identityMethod:ident.method,
   ...(ident.scanRef?{scanRef:ident.scanRef}:{}),...(ident.scanReason?{scanUnavailableReason:ident.scanReason}:{}),medication:coded(d.medication),doseValue:form.amt.trim(),unit:coded(d.unit),route:coded(d.route),givenAt:occurred(d),...(was?{alreadyGiven:true}:{})});
  // The scan proved nothing, so the identity is open again. What was typed for the dose stays.
  if(!r.ok&&r.code===SCAN_REFUSED){if(!moved()){setIdent(null);setScanRefused(true);toast(failText(r.code));}return null;}
  if(!r.ok){if(r.lost)askAgain(d);else if(TRY_AGAIN.test(r.code))toast(t("denied")+failText(r.code));else setStops(s=>({...s,[d.doseId]:r.code}));return null;}
  const c={checkId:String(r.data.checkId),safetyRevision:Number(r.data.safetyRevision),witnessRequired:r.data.witnessRequired===true,orderVersion:d.orderVersion,...(was?{givenAt:occurred(d)}:{})};
  setChecks(x=>({...x,[d.doseId]:c}));setStops(s=>{const n={...s};delete n[d.doseId];return n;});
  return c;
 }
 const attested=useRef<Record<string,string>>({});
 /** The second person: their attestation from their own list if there is one, else their staff ID and PIN typed here (when the hospital uses it). */
 async function witness(d:Dose,c:Check):Promise<string|null>{
  // Kept per check: after a lost reply the same dose is sent again with the same witness, so the server replays it instead of asking for the PIN twice.
  const kept=attested.current[c.checkId];if(kept){clearPin();return kept;}
  const own=await medicationCall<{attestation:{attestationId:string}|null}>("GET","checkWitness/"+c.checkId);
  if(moved())return null;   // the staff ID and PIN on the page would be those of another dose
  if(own.ok&&own.data.attestation?.attestationId)return attested.current[c.checkId]=own.data.attestation.attestationId;
  if(!pick.data?.bedsideWitnessPin){clearPin();toast(t("ownList"));return null;}
  // The PIN is read once and the field cleared before it is sent. It is never in the command key. No witness is ever assumed.
  const pin=pinRef.current?.value??"";clearPin();
  const staffId=form.wid.trim();
  if(!staffId||!pin){toast(t("tWitness"));return null;}
  const r=await send<{attestationId:string}>("witnessPin",d.doseId,{doseId:d.doseId.toLowerCase(),patientId:(cur??"").toLowerCase(),checkId:c.checkId.toLowerCase(),staffId},{secret:{pin},quiet:true});
  if(r.ok)return attested.current[c.checkId]=String(r.data.attestationId);
  if(r.lost){askAgain(d);return null;}
  if(r.code==="check_expired")forgetCheck(d.doseId);
  toast(t("denied")+(r.code==="no_active_privilege"?t("x_witness_privilege"):failText(r.code)));
  return null;
 }
 const forgetCheck=(doseId:string)=>setChecks(x=>{const n={...x};delete n[doseId];return n;});
 /** A second person is needed: the medicine is controlled, the identity was checked by hand and the hospital asks for one then, or the server's check said so. */
 /** A service of the version before does not say it: then every medicine with a witness is treated as controlled, as before. */
 const controlled=(d:OnRound)=>d.witnessRequired===true&&d.controlled!==false;
 const needsSecond=(d:Dose)=>d.witnessRequired===true||(!!ident?.scanReason&&pick.data?.manualDoseSecondPerson!==false)||checks[d.doseId]?.witnessRequired===true;
 const isLate=(d:Dose)=>d.late||lateAsked===d.doseId||already===d.doseId;
 const sitesFor=(d:Dose)=>{const use=routeUse(d.route),all=pick.data?.administrationSites??[];return use==="NONE"?[]:use==="UNKNOWN"?all:all.filter(s=>s.uses.includes(use));};
 /** The dose must be in the list shown now, and that list must be the open patient's. */
 const shownHere=(d:Dose)=>!!cur&&curNow.current===cur&&!!mar?.doses.some(x=>x.doseId===d.doseId);
 const moved=()=>curNow.current!==cur;
 /** Keeps the form and offers the same step again. The command id is kept as well, so a dose that was recorded is not recorded a second time. */
 const askAgain=(d:Dose,step:"give"|"no"="give",why="",escalation="")=>{if(cur&&!moved())setLost({doseId:d.doseId,patient:cur,step,why,escalation});};
 const give=(d:Dose)=>oneAct(()=>{setLost(null);return giveDose(d);});
 const giveDose=async(d:Dose)=>{
  if(!shownHere(d))return toast(t("tOtherPatient"));
  if(!ident)return toast(t("tConfirmId"));
  if(allergy.status==="unknown")return toast(t("tAllergyFirst"));
  // The drawn questions, in the drawn order. The server decides about the dose; these only ask for what is missing.
  if(!form.amt.trim())return toast(t("tAmount"));
  if(d.doseValue&&form.amt.trim()!==d.doseValue&&!form.com.trim())return toast(t("tDifferent"));
  if(!occurred(d))return toast(t("tTime"));
  if(Date.parse(occurred(d))>Date.now())return toast(t("denied")+failText("given_in_future"));
  const expiry=expiryOf(form.exp);
  // The hospital decides whether batch and expiry must be written (medication.dose_batch_and_expiry). What is written must be readable and not past.
  // "Not known" with its reason (label torn, brought by the family): the dose is recorded and the ward manager sees what is missing.
  const unknown=!!form.nk;
  if(unknown&&form.nkr.trim().length<3)return toast(t("tNotKnown"));
  if((!unknown&&batchAsked&&!form.lot.trim())||(!expiry&&((!unknown&&batchAsked)||form.exp.trim())))return toast(t("tBatch"));
  if(expiry&&expiry<facilityToday().slice(0,7))return toast(t("tExpired"));
  const site=sitesFor(d).find(s=>s.code===form.site);
  if(!unknown&&!site&&routeUse(d.route)!=="UNKNOWN"&&sitesFor(d).length)return toast(t("tSite"));
  if(d.scheduledAt===null&&form.pain==="")return toast(t("tPain"));
  if(isLate(d)&&!form.lr)return toast(t("tLate"));
  const c=await check(d);if(moved())return toast(t("tOtherPatient"));if(!c){clearPin();return;}
  let attestation="";
  if(c.witnessRequired){const a=await witness(d,c);if(moved())return toast(t("tOtherPatient"));if(!a)return;attestation=a;}else clearPin();
  const r=await send("administer",d.doseId,{doseId:d.doseId.toLowerCase(),patientId:(cur??"").toLowerCase(),orderVersion:d.orderVersion,safetyRevision:c.safetyRevision,checkId:c.checkId,
   medication:coded(d.medication),doseValue:form.amt.trim(),unit:coded(d.unit),route:coded(d.route),...(site?{site:{system:site.system,code:site.code}}:{}),occurredAt:occurred(d),entryMode:isLate(d)?"LATE":"REALTIME",
   ...(isLate(d)?{lateReasonCode:form.lr}:{}),...(attestation?{witnessAttestationId:attestation}:{}),
   suppliedBy:form.sup,...(form.lot.trim()?{batchNumber:form.lot.trim()}:{}),...(expiry?{productExpiry:expiry}:{}),...(form.rate.trim()?{rate:form.rate.trim()}:{}),...(form.pain!==""?{painScore:Number(form.pain)}:{}),
   ...(form.waste.trim()?{wastedAmount:form.waste.trim()}:{}),...(form.com.trim()?{comment:form.com.trim()}:{}),detailsAsked:true,...(unknown?{notKnownReason:form.nkr.trim()}:{})});
  if(!r.ok&&r.lost)return askAgain(d);
  if(!r.ok){if(r.code==="check_expired"||r.code==="stale_revision")forgetCheck(d.doseId);if(r.code==="late_entry_required")setLateAsked(d.doseId);return toast(t("denied")+failText(r.code));}
  setGiven(g=>({...g,[d.doseId]:form.tm}));saved(t("tRecorded"));if(cur&&!moved()){setOpen("");void loadMar(cur);}
 };
 // ---- not given ----
 /** "Try again later" becomes a nursing task of the stay at that time, so that the next shift sees it too. False when it could not be kept. */
 const remindLater=async(d:Dose,dueAt:string):Promise<boolean>=>{
  const encounter=work?.items.find(x=>x.doseId===d.doseId)?.encounterId;if(!encounter||!cur)return false;
  const read=await nursingCall("GET","policies"),all=read.ok&&Array.isArray(read.data.policies)?(read.data.policies as Record<string,unknown>[]).filter(p=>p?.status==="ACTIVE"):[];
  // The kind of task is the hospital's list: the only one there is, or the one for medicines. No kind is guessed.
  const kind=all.length===1?all[0]:all.find(p=>/MEDIC/i.test(String(p.categoryCode)));if(!kind)return false;
  const key="later|"+d.doseId+"|"+dueAt,what=fill(t("laterTaskText"),{m:d.medicationDisplay??d.medication}).slice(0,200);
  const r=await nursingCall("POST","encounters/"+encounter.toLowerCase()+"/tasks",{commandId:pending.current[key]??=newCommand(),patientId:cur.toLowerCase(),categorySystem:kind.categorySystem,categoryCode:kind.categoryCode,
   categoryDisplay:what,description:what,priority:"ROUTINE",dueAt});
  if(r.ok)delete pending.current[key];
  return r.ok;
 };
 const notGiven=(d:Dose,why:string,escalation:string)=>oneAct(()=>{setLost(null);return recordNotGiven(d,why,escalation);});
 const recordNotGiven=async(d:Dose,why:string,escalation:string)=>{
  if(!shownHere(d))return toast(t("tOtherPatient"));
  if(!ident)return toast(t("tConfirmId"));
  if(!why)return toast(t("tReason"));
  if(why.startsWith("later:")){
   if(!/^\d{2}:\d{2}$/.test(form.tryAt))return toast(t("tLater"));
   const at=nextAt(form.tryAt);
   if(!at||Date.parse(at)-Date.now()>43_200_000)return toast(t("tLaterPast"));
   const reminded=await remindLater(d,at);if(moved())return;
   setLater(l=>({...l,[d.doseId]:form.tryAt}));setOpen("");setMode("");
   const words=fill(t("stillDue"),{t:form.tryAt});
   return reminded?saved(words+" "+t("laterTask")):toast(words+" "+t("laterNoTask"));
  }
  const [outcome,reasonCode]=[why.slice(0,why.indexOf(":")),why.slice(why.indexOf(":")+1)];
  const needsEsc=(pick.data?.escalationRequiredOutcomes??[]).includes(outcome);
  if(needsEsc&&!escalation.trim())return toast(t("tEsc"));
  if(needsEsc&&!nextAt(form.rev))return toast(t("tReview"));
  // The time is the moment of the first press: a retry after a lost reply repeats the same record, so it is a replay and not another one.
  const said={doseId:d.doseId.toLowerCase(),patientId:(cur??"").toLowerCase(),orderVersion:d.orderVersion,outcome,reasonCode,...(needsEsc?{escalationRef:escalation.trim(),reviewAt:nextAt(form.rev)}:{}),
   ...(form.det.trim()?{details:form.det.trim()}:{})},intent=JSON.stringify(said);
  const r=await send("outcome",d.doseId,kept.of(intent,()=>({...said,occurredAt:new Date().toISOString().replace(/\.\d{3}Z$/,"Z")})));
  kept.settle(intent,r.status);
  if(!r.ok)return r.lost?askAgain(d,"no",why,escalation):toast(t("denied")+failText(r.code));
  setGiven(g=>({...g,[d.doseId]:nowHHMM()}));saved(t("tRecorded"));if(cur&&!moved()){setOpen("");setMode("");void loadMar(cur);}
  // The server tells the doctor from the dose record itself (V1165); this line says so only when the hospital's setting includes this outcome.
  void doseIsReported(outcome).then(told=>{if(told)saved(DOCTOR_REPORT_TEXT[lang==="fr"?"fr":"en"].doseTold);});
 };
 // ---- correction note ----
 const addNote=async(d:Dose)=>{
  const h=hist[d.doseId];if(!h||h==="failed")return;
  if(!noteForm.kind||!noteForm.reason)return toast(t("tNote"));
  if(noteForm.kind==="AMEND"&&!amendedAt(d))return toast(t("tTime"));
  let attestation="";
  if(pick.data?.correctionWitnessRequired){
   const w=await medicationCall<{items:{attestationId:string}[]}>("GET","correctionWitnesses/"+d.doseId.toLowerCase());
   attestation=w.ok&&Array.isArray(w.data.items)&&w.data.items.length?w.data.items[w.data.items.length-1].attestationId:"";
   if(!attestation)return toast(t("corrNone"));
  }
  const seen=Number(h.corrections.at(-1)?.correctionSeq??0);
  if(noteForm.kind==="AMEND"&&Date.parse(amendedAt(d))>Date.now())return toast(t("denied")+failText("given_in_future"));
  const r=await send("correct",d.doseId,{kind:noteForm.kind,reasonCode:noteForm.reason,...(noteForm.kind==="AMEND"?{occurredAt:amendedAt(d)}:{}),...(attestation?{witnessAttestationId:attestation}:{})},{ifMatch:seen});
  if(!r.ok)return sayWhy(r);
  setNote("");setNoteForm({kind:"",reason:"",tm:"",day:""});saved(t("tRecorded"));void loadHist(d.doseId);
 };
 // ---- ask pharmacy / ask the doctor (M37 compose: one internal message to one staff member) ----
 const [askOpen,setAskOpen]=useState<string|null>(null); // dose id with the question form open
 const [askTo,setAskTo]=useState(""),[askQuestion,setAskQuestion]=useState(""),[askAbout,setAskAbout]=useState("");
 const askKey=useRef<{k:string;id:string}|null>(null);
 const openAsk=(d:Dose)=>{if(!messages){toast(lang==="fr"?"La messagerie est désactivée dans cet hôpital : appelez.":"Messages are switched off at this hospital: please call.");return;}setAskOpen(open=>open===d.doseId?null:d.doseId);setAskTo("");setAskQuestion("");setAskAbout(`${name(cur??"")} · ${d.medicationDisplay??codeOf(d.medication)}`);};
 const sendAsk=async()=>{
  if(!askTo||!staff.entries.some(e=>e.userRef===askTo))return toast(t("askChooseTo"));
  if(!askQuestion.trim())return toast(t("askWriteQuestion"));
  const payload={recipientRef:"staff:"+askTo,title:(askAbout.trim()||t("askQuestion")).slice(0,200),body:askQuestion.trim().slice(0,2000),severity:"MEDIUM",locale:lang as string};
  const ks=JSON.stringify(payload);if(askKey.current?.k!==ks)askKey.current={k:ks,id:newCommand()};
  setBusy(true);
  try{
   const res=await sendSave("operations","/api/operations/proxy/connectors/M37/compose",{body:{...payload,commandId:askKey.current.id},key:askKey.current.id});
   if(res.ok){askKey.current=null;if(askOpen){const dose=askOpen,at=nowHHMM();setAsked(a=>({...a,[dose]:at}));}setAskOpen(null);setAskQuestion("");return saved(t("askSent"));}
   toast(refusedMessage(t("askRefused"),res.code||"request_failed",lang as Lang));
  }catch{toast(t("askRefused")+serverMessage("operations_unavailable",lang as Lang));}
  finally{setBusy(false);}
 };
 const witnessFromQueue=async(w:WitnessRequest)=>{
  if(!await confirmAccessible(`${name(w.patientId)} · ${w.medicationDisplay??""}. ${t("wqConfirm")}`,lang as Lang,{title:t("wqWitness"),confirmLabel:t("wqWitness"),cancelLabel:lang==="fr"?"Annuler":"Cancel",tone:"primary"}))return;
  const r=await send("witness",w.doseId,{doseId:w.doseId.toLowerCase(),patientId:w.patientId.toLowerCase(),purpose:"ADMINISTRATION",checkId:w.checkId.toLowerCase()});
  if(!r.ok)return sayWhy(r);
  saved(t("tRecorded"));void loadWitnessQueue();
 };
 // ---- small drawn parts ----
 const pill=(tone:"urg"|"warn"|"rou"|"ok",icon:ReactNode,text:ReactNode,alert?:boolean)=><span className={css.pill} data-tone={tone} role={alert?"alert":undefined}>{icon}{text}</span>;
 const btn=(text:string,onClick:()=>void,o?:{primary?:boolean;icon?:ReactNode;row?:boolean;disabled?:boolean})=><button type="button" className={(o?.primary?"button-primary ":"button-secondary ")+css.btn+(o?.row?" "+css.rowBtn:"")} onClick={onClick} disabled={busy||inAct||o?.disabled}>{o?.icon}{text}</button>;
 const facts=(rows:[string,ReactNode][])=><div className={css.facts}>{rows.map(([k,v])=><span key={k}><small>{k}</small><b className={css.n}>{v??"—"}</b></span>)}</div>;
 const field=(id:string,label:string,control:ReactNode,hint?:string)=><div className={css.field}><label className={css.label} htmlFor={id}><WordIcon words={label}/>{label}</label>{control}{hint&&<small id={id+"-h"} className={css.hint}>{hint}</small>}</div>;
 /** One typed field of the form; the maximum length is the contract's. */
 const typed=(id:string,label:string,k:keyof typeof form,maxLength:number,placeholder?:string)=>field(id,label,<input className={css.in} id={id} autoComplete="off" maxLength={maxLength} placeholder={placeholder} value={form[k]} onChange={e=>up(k)(e.target.value)}/>);
 const dash=<span className={css.dash} title={t("notSent")}>—</span>;
 const when=(v:string|null|undefined)=>v?showTime(v,{part:"time"}):t("whenNeeded");
 /** Today: the time alone; another day: the date too. */
 const lastGiven=(v:string|null|undefined)=>v?(facilityDayOf(v)===facilityToday()?showTime(v,{part:"time"}):showTime(v)):dash;
 const siteName=(code:unknown)=>{const s=(pick.data?.administrationSites??[]).find(x=>x.code===code);return s?s[lang as Lang]:String(code??"");};
 /** The entry of this dose was taken back: it proves neither that the medicine was given nor that it was not. */
 const takenBack=(id:string)=>{const h=hist[id];return !!h&&h!=="failed"&&h.corrections.some(c=>c.kind==="ENTERED_IN_ERROR");};
 const stateOf=(id:string,overdue:boolean,status?:string,pharmacy?:boolean,givenLate?:boolean)=>{
  if(takenBack(id))return pill("warn",<TriangleAlert aria-hidden="true"/>,t("kind_ENTERED_IN_ERROR"));
  if(givenLate)return pill("warn",<Check aria-hidden="true"/>,t("givenLate"));
  // Green is for a dose the patient received. A dose not given says which of the three it was.
  if(status&&status!=="ADMINISTERED"&&DONE.has(status))return pill("warn",<X aria-hidden="true"/>,t(status==="REFUSED"?"st_refused":status==="HELD"?"st_held":"notGiven"));
  if(given[id]||status==="ADMINISTERED")return pill("ok",<Check aria-hidden="true"/>,t("st_done"));
  if(status==="REPLACED")return pill("rou",null,t("st_replaced"));   // closed: the doctor gave a new time
  if(status==="STOPPED")return pill("rou",null,t("st_stopped"));     // the patient died: only a dose given before is written down
  if(stops[id])return stops[id]==="outside_time_window"?pill("warn",null,t("chipTooSoon")):pill("urg",null,t(stops[id]==="dose_too_late"?"tooLate":"st_stop"));
  if(later[id]&&!pharmacy)return pill("warn",null,fill(t("st_later"),{t:later[id]}));
  // Waiting for the pharmacy does not make a late dose less late: both are said.
  if(pharmacy)return overdue?<span>{pill("urg",null,t("st_overdue"))} {pill("warn",null,t("chipPharmacy"))}</span>:pill("warn",null,t("chipPharmacy"));
  return overdue?pill("urg",null,t("st_overdue")):pill("rou",null,t("st_due"));
 };
 const reasonSelect=(id:string,label:string,value:string,set:(v:string)=>void,codes:string[]|undefined)=>field(id,label,
  pick.state==="ok"&&codes?<select className={css.in} id={id} value={value} onChange={e=>set(e.target.value)}><option value="">{t("chooseReason")}</option>{codes.map(c=><option key={c} value={c}>{labelOf(c)}</option>)}</select>
  :<select className={css.in} id={id} aria-describedby={id+"-h"}><option value="">{t("chooseReason")}</option></select>,pick.state==="ok"?undefined:rulesWhy);
 // ---- the round list (worked out before any return, because its pages are a hook) ----
 const items=(work?.items??[]);
 const todo=items.filter(d=>!given[d.doseId]);
 /** One state per dose, so the chips and the chart add up to the list. A dose past its time is overdue, also while it waits for the pharmacy. */
 const chipOf=(d:Due)=>given[d.doseId]?"done":stops[d.doseId]==="outside_time_window"?"soon":stops[d.doseId]==="dose_too_late"?"overdue":stops[d.doseId]?"stop":d.overdue?"overdue":phOf(d)?"pharmacy":"due";
 const shown=todo.filter(d=>{
  if(chip!=="all"&&chipOf(d)!==(chip==="allergy"?"stop":chip))return false;
  const q=query.trim().toLocaleLowerCase();
  return !q||[name(d.patientId),d.medicationDisplay??"",d.recordNumber??"",d.ward??"",d.bed??""].some(x=>x.toLocaleLowerCase().includes(q));
 }).sort((a,b)=>{const k=sort.key,due=(d:Due)=>String(d.scheduledAt??"~");
  if(k==="ward"){const at=(d:Due)=>d.ward?d.ward+" "+(d.bed??""):"";   // patients without a bed come last, whichever way the list is sorted
   return Number(!at(a))-Number(!at(b))||at(a).localeCompare(at(b),lang,{numeric:true})*sort.dir||due(a).localeCompare(due(b));}
  const v=(d:Due)=>k==="patient"?name(d.patientId):k==="medicine"?d.medicationDisplay??"":k==="state"?(d.overdue?"0":"1"):due(d);
  return (k==="due"&&sort.dir===1?Number(b.overdue)-Number(a.overdue):0)||v(a).localeCompare(v(b),lang)*sort.dir;});
 const paged=usePages(shown,[chip,query,sort.key,sort.dir].join("|"));

 if(refusal)return <Dw3Page className={css.page} lang={lang}><div role="alert"><RefusalState code={refusal}/></div></Dw3Page>;
 const mayNotNotice=mayNotRecord&&<CriticalAlerts label={t("mayNotTitle")}><CriticalAlert id="m09-may-not-record" title={t("mayNotTitle")} detail={t("mayNotWhy")}/></CriticalAlerts>;
 /** No rules in force: said before the nurse stands at the bed, not at the last step. */
 const rulesNotice=pick.state==="unconfigured"?<CriticalAlerts label={t("rulesTitle")}><CriticalAlert id="m09-no-rules" title={t("rulesTitle")} detail={rulesWhy}/></CriticalAlerts>
  :pick.state==="failed"?<StateMessage kind="unavailable" message={t("rulesUnread")} action={btn(t("retry"),()=>void loadPick(),{icon:<RefreshCw aria-hidden="true"/>})}/>:null;
 const toastLine=<SavedNotice notice={notice} className={css.toast}/>;

 // ================= patient page =================
 if(cur){
  const mine=mar?.doses??[];
  const rest=(work?.items??[]).some(d=>d.patientId!==cur&&waiting(d));
  const algPill=allergy.status==="present"?pill("urg",<TriangleAlert aria-hidden="true"/>,fill(t("allergy"),{a:allergy.summary}))
   :allergy.status==="none"?pill("rou",<TriangleAlert aria-hidden="true"/>,fill(t("allergy"),{a:t("noKnownAllergy")}))
   :<>{pill("warn",<HelpCircle aria-hidden="true"/>,allergy.why==="not-assessed"?t("allergyNotAsked"):allergyGapWords(allergy.why,lang),true)}
    <div className={css.row}>
     {field("mr-alg",t("askRecord"),<select className={css.in} id="mr-alg" value={alg.choice} onChange={e=>setAlg(a=>({...a,choice:e.target.value}))}><option value="">{t("choose")}</option><option value="none">{t("noKnownAllergy")}</option><option value="has">{t("hasAllergy")}</option></select>)}
     {field("mr-alg-src",t("whoAnswered"),<select className={css.in} id="mr-alg-src" value={alg.source} onChange={e=>setAlg(a=>({...a,source:e.target.value}))}><option value="">{t("choose")}</option><option value="PATIENT">{t("srcPATIENT")}</option><option value="CAREGIVER">{t("srcCAREGIVER")}</option></select>)}
     {btn(t("save"),()=>void saveAllergy(),{icon:<Check aria-hidden="true"/>})}
    </div>
    {alg.choice==="has"&&<div className={css.mt10}><SubstancePicker id="mr-alg-sub" lang={lang as Lang} value={alg.substance} onChange={s=>setAlg(a=>({...a,substance:s}))}/></div>}
   </>;
  const idBlock=ident?<div className={css.mt10}>{pill("ok",<Check aria-hidden="true"/>,t("idOk"))}</div>
   :<>{scanRefused&&<StateMessage kind="unavailable" message={t("x_bedside_verification_unavailable")}/>}<p className={css.g}>{t("idAsk")}</p>
    <div className={css.row}>{btn(t("idMatch"),()=>beginId("manual"),{primary:true,icon:<Check aria-hidden="true"/>})}{btn(t("idScan"),()=>beginId("scan"),{icon:<ScanLine aria-hidden="true"/>})}</div>
    {idForm&&<div className={css.row}>
     {(idForm.mode==="manual"?manual:scanning).length>1&&field("mr-idm",t("idMethod"),<select className={css.in} id="mr-idm" value={idForm.method} onChange={e=>setIdForm(f=>f&&{...f,method:e.target.value})}><option value="">{t("choose")}</option>{(idForm.mode==="manual"?manual:scanning).map(c=><option key={c} value={c}>{labelOf(c)}</option>)}</select>)}
     {idForm.mode==="manual"?field("mr-idr",t("whyNoScan"),<select className={css.in} id="mr-idr" value={idForm.scanReason} onChange={e=>setIdForm(f=>f&&{...f,scanReason:e.target.value})}><option value="">{t("chooseReason")}</option>{SCAN_REASONS.map(c=><option key={c} value={c}>{t(("sr_"+c) as MedKey)}</option>)}{ownReasons.map(o=><option key={o.code} value={o.code}>{lang==="fr"?o.fr:o.en}</option>)}</select>)
      :field("mr-ids",t("scanCode"),<input className={css.in} id="mr-ids" autoComplete="off" spellCheck={false} value={idForm.scanRef} onChange={e=>setIdForm(f=>f&&{...f,scanRef:e.target.value})}/>)}
     {btn(t("idOk"),confirmId,{primary:true,icon:<Check aria-hidden="true"/>})}
    </div>}
   </>;
  /** The policy asks for a message reference and a review time together. */
  const reviewField=field("mr-rev",t("review"),<DateInput className={css.in} id="mr-rev" type="time" value={form.rev} onChange={e=>up("rev")(e.target.value)}/>);
  /** Drawn: after the question is sent the button becomes "asked at". */
  const askButton=(d:Dose,who:"pharmacy"|"doctor",primary?:boolean)=>asked[d.doseId]?pill("ok",<Check aria-hidden="true"/>,fill(t(who==="doctor"?"askedDoctor":"askedPharmacy"),{t:asked[d.doseId]}))
   :btn(t(who==="doctor"?"askDoctor":"askPharmacy"),()=>openAsk(d),{primary,icon:who==="doctor"?<Phone aria-hidden="true"/>:<Send aria-hidden="true"/>});
  const askForm=(d:Dose)=>askOpen===d.doseId&&<div className={css.row}>
   {field("mr-ask-to",t("askTo"),<select className={css.in} id="mr-ask-to" value={askTo} disabled={staff.phase!=="ready"} onChange={e=>setAskTo(e.target.value)}><option value="">{staff.phase==="failed"?t("askStaffDown"):t("choose")}</option>{staff.entries.filter(e=>e.userRef).map(e=><option key={e.userRef!} value={e.userRef!}>{e.displayName}{e.role?" — "+e.role:""}</option>)}</select>)}
   {field("mr-ask-q",t("askQuestion"),<input className={css.in} id="mr-ask-q" autoComplete="off" maxLength={2000} value={askQuestion} onChange={e=>setAskQuestion(e.target.value)}/>)}
   {field("mr-ask-about",t("askAbout"),<input className={css.in} id="mr-ask-about" autoComplete="off" maxLength={200} value={askAbout} onChange={e=>setAskAbout(e.target.value)}/>)}
   {btn(t("askSend"),()=>void sendAsk(),{primary:true,icon:<Send aria-hidden="true"/>})}
  </div>;
  const giveForm=(d:Dose)=>{
   const stop=stops[d.doseId];
   // The time limit is judged by the time given, so a dose already given can still be recorded: the nurse enters that time.
   const enterGiven=()=>{setAlready(d.doseId);setStops(s=>{const n={...s};delete n[d.doseId];return n;});setMode("");setForm(f=>({...f,tm:"",day:"",dayMine:""}));};
   if(stop)return <>
    <CriticalAlerts label={t("stopTitle")}><CriticalAlert id={"m09-stop-"+d.doseId} title={stop==="outside_time_window"?t("chipTooSoon"):stop==="dose_too_late"?t("tooLate"):t("stopTitle")} detail={errorText(lang as Lang,stop)}/></CriticalAlerts>
    <div className={css.row}>
     {reasonSelect("mr-hold",t("why"),form.hold,up("hold"),pick.data?.reasonCodes.HELD)}
     {(pick.data?.escalationRequiredOutcomes??[]).includes("HELD")&&<>{typed("mr-hesc",t("escalation"),"esc",256)}{reviewField}</>}
     {btn(t("holdTell"),()=>void notGiven(d,form.hold?"HELD:"+form.hold:"",form.esc),{primary:true,icon:<Phone aria-hidden="true"/>})}
     {(stop==="outside_time_window"||stop==="dose_too_late")&&btn(t("enterGiven"),enterGiven,{icon:<Clock aria-hidden="true"/>})}
     {askButton(d,stop==="outside_time_window"||stop==="dose_too_late"?"doctor":"pharmacy")}
    </div>
    {askForm(d)}</>;
   // Drawn "Awaiting pharmacy". It refuses nothing (the state is for display), so a dose from ward stock can still be opened.
   if(phOf(d)&&anyway!==d.doseId)return <>
    <p className={css.line}>{t("pharmacyWait")}</p>
    <div className={css.row}>{askButton(d,"pharmacy",true)}{btn(t("giveDose"),()=>setAnyway(d.doseId))}</div>
    {askForm(d)}</>;
   if(mode==="no"){
    const groups=NOT_GIVEN.map(o=>[o,pick.data?.reasonCodes[o]??[]] as const).filter(([,c])=>c.length);
    const outcome=form.why.includes(":")?form.why.slice(0,form.why.indexOf(":")):"";
    return <>
     {field("mr-why",t("why"),<select className={css.in} id="mr-why" value={form.why} onChange={e=>up("why")(e.target.value)}><option value="">{t("chooseReason")}</option>
      <optgroup label={t("laterGroup")}>{LATER.map(l=><option key={l} value={"later:"+l}>{t(l)}</option>)}</optgroup>
      <optgroup label={t("notGivenGroup")}>{groups.flatMap(([o,codes])=>codes.map(c=><option key={o+c} value={o+":"+c}>{labelOf(c)}</option>))}</optgroup></select>,pick.state==="ok"?undefined:rulesWhy)}
     <div className={css.row}>{field("mr-later",t("tryAt"),<DateInput className={css.in} id="mr-later" type="time" value={form.tryAt} onChange={e=>up("tryAt")(e.target.value)}/>)}</div>
     <div className={css.row}>{typed("mr-det",t("details"),"det",500)}</div>
     {(pick.data?.escalationRequiredOutcomes??[]).includes(outcome)&&<div className={css.row}>{typed("mr-esc",t("escalation"),"esc",256)}{reviewField}</div>}
     <div className={css.row}>{btn(t("cancel"),()=>setMode(""))}{btn(t("record"),()=>void notGiven(d,form.why,form.esc),{primary:true,icon:<Check aria-hidden="true"/>})}</div>
    </>;
   }
   const was=already===d.doseId,sites=sitesFor(d),use=routeUse(d.route),drip=use==="VEIN"||use==="UNKNOWN";
   return <>
    {was&&<p className={css.line} role="status">{t("alreadyHint")}</p>}
    <div className={css.row}>
     {field("mr-amt",t("amount"),<input className={css.in} id="mr-amt" inputMode="decimal" autoComplete="off" value={form.amt} onChange={e=>up("amt")(e.target.value)} aria-describedby="mr-amt-h"/>,codeOf(d.unit)?`${t("unit")}: ${codeOf(d.unit)}`:t("unit"))}
     {field("mr-tm",t("time"),<DateInput className={css.in} id="mr-tm" type="time" value={form.tm} onChange={e=>setGivenTime(e.target.value)}/>)}
     {field("mr-day",t("dayGiven"),<DateInput className={css.in} id="mr-day" type="date" lang={lang} max={facilityToday()} value={dayGiven(d)} onChange={e=>setForm(f=>({...f,day:e.target.value,dayMine:e.target.value?"1":""}))}/>,showDate(instantAt(dayGiven(d),"12:00"),lang as Lang))}
     {typed("mr-lot",t("lot")+(batchAsked?"":" "+t("optional")),"lot",64)}
     {typed("mr-exp",t("exp")+(batchAsked?"":" "+t("optional")),"exp",7,"06/2027")}
     {field("mr-sup",t("suppliedBy"),<select className={css.in} id="mr-sup" value={form.sup} onChange={e=>up("sup")(e.target.value)}><option value="HOSPITAL">{t("supHOSPITAL")}</option><option value="FAMILY">{t("supFAMILY")}</option></select>)}
    </div>
    {/* Drawn: the site only for an injection or a drip, the rate only for a drip. A route this screen does not know offers both and requires neither. */}
    {(sites.length>0||drip)&&<div className={css.row}>
     {sites.length>0&&field("mr-site",t("site"),<select className={css.in} id="mr-site" value={form.site} onChange={e=>up("site")(e.target.value)}><option value="">{t("chooseSite")}</option>{sites.map(s=><option key={s.code} value={s.code}>{s[lang as Lang]}</option>)}</select>)}
     {drip&&typed("mr-rate",t("rate"),"rate",60)}
    </div>}
    {(batchAsked||sites.length>0)&&<div className={css.row}>
     <CheckField id="mr-nk" lang={lang as Lang} label={t("notKnown")} checked={!!form.nk} onChange={v=>up("nk")(v?"yes":"")}/>
     {!!form.nk&&typed("mr-nkr",t("notKnownWhy"),"nkr",200)}
    </div>}
    {d.scheduledAt===null&&<div className={css.row}>{field("mr-pain",t("pain"),<select className={css.in} id="mr-pain" value={form.pain} onChange={e=>up("pain")(e.target.value)}><option value="">{t("choose")}</option>{Array.from({length:11},(_,n)=><option key={n} value={String(n)}>{n}</option>)}</select>)}</div>}
    {isLate(d)&&<div className={css.row}>{reasonSelect("mr-lr",t("late"),form.lr,up("lr"),pick.data?.reasonCodes.LATE)}</div>}
    {needsSecond(d)&&<>
     <div className={css.mt12}>{pill("warn",<Users aria-hidden="true"/>,d.witnessRequired!==true?t("secondPerson"):controlled(d)?t("controlled"):t("witnessHere"))}</div>
     {!pick.data?.bedsideWitnessPin&&<p className={css.small}>{t("ownList")}</p>}
     <div className={css.row}>
      {pick.data?.bedsideWitnessPin&&<>
      {field("mr-wid",t("wid"),<input className={css.in} id="mr-wid" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={64} value={form.wid} onChange={e=>up("wid")(e.target.value)}/>)}
      {/* The PIN: uncontrolled, never in React state; read once and cleared after every attempt. */}
      {field("mr-wpin",t("wpin"),<input className={css.in} id="mr-wpin" ref={pinRef} type="password" inputMode="numeric" autoComplete="off" data-lpignore="true" data-1p-ignore="" maxLength={256} defaultValue=""/>)}</>}
      {d.witnessRequired===true&&typed("mr-waste",t("waste"),"waste",60)}
     </div>
    </>}
    <div className={css.row}>{typed("mr-com",t("comment"),"com",500)}</div>
    <div className={css.end}>{btn(t("notGiven"),()=>{clearPin();setMode("no");},{icon:<X aria-hidden="true"/>})}{btn(t("recordGiven"),()=>void give(d),{primary:true,icon:<Check aria-hidden="true"/>})}</div>
   </>;
  };
  const effWord=(code:unknown)=>code==="HELPED"?t("effHelped"):code==="NO_CHANGE"?t("effNoChange"):code==="SIDE_EFFECT"?t("effSide"):String(code??"");
  const effHint=(doseId:string)=>{const list=effChecks[doseId];const last=list&&list.length?list[list.length-1]:null;
   return last?t("effLast").replace("{e}",effWord(last.effect)).replace("{t}",typeof last.checkedAt==="string"?showTime(last.checkedAt,{part:"time"}):"—").replace("{n}",staffName(last.checkedBy)):t("effectOff");};
  const saveEffect=async(doseId:string)=>{
   const effect=effPick[doseId];if(!effect){toast(t("tEffect"));return;}
   const key=doseId+"|"+effect;const commandId=effCmds.current[key]??=uuidV4();
   const r=await nursingCall("POST","doses/"+doseId.toLowerCase()+"/effect-checks",{commandId,effect});
   if(!r.ok){toast(refusedWith(t("denied"),r.error,errorText(lang as Lang,r.error)));return;}
   delete effCmds.current[key];setEffPick(p=>({...p,[doseId]:""}));saved(effect==="SIDE_EFFECT"?DOCTOR_REPORT_TEXT[lang==="fr"?"fr":"en"].doseTold:t("effSaved"));void loadEffects(doseId);
  };
  const record=(d:Dose)=>{
   const h=hist[d.doseId];
   if(!h)return <StateMessage kind="loading" message={t("loading")}/>;
   if(h==="failed")return <StateMessage kind="error" message={t("workFailed")} action={btn(t("retry"),()=>void loadHist(d.doseId),{icon:<RefreshCw aria-hidden="true"/>})}/>;
   const r=h.record,out=String(r.outcome??d.status);
   const has=(v:unknown):v is string|number=>(typeof v==="string"&&v!=="")||typeof v==="number";
   // Drawn: a fact that was not entered is left out.
   const kept:[string,unknown][]=[[t("amount"),r.doseValue?`${String(r.doseValue)} ${String(r.doseUnitCode??"")}`:null],
    [t("batch"),[r.batchNumber,has(r.productExpiry)?"exp "+showExpiry(String(r.productExpiry)):null].filter(has).join(" · ")],[t("suppliedBy"),r.suppliedBy==="FAMILY"?t("supFAMILY"):r.suppliedBy==="HOSPITAL"?t("supHOSPITAL"):null],[t("site"),r.siteCode?siteName(r.siteCode):null],[t("rate"),r.rate],[t("painScore"),r.painScore],
    [t("lateBecause"),r.lateReasonCode?labelOf(String(r.lateReasonCode)):null],[t("reason"),r.reasonCode?labelOf(String(r.reasonCode)):null],[t("details"),r.details],
    [t("escalation"),r.escalationRef],[t("review"),typeof r.reviewAt==="string"?showTime(r.reviewAt):null],[t("witness"),r.witnessId?staffName(r.witnessId):null],[t("thrownAway"),r.wastedAmount],[t("commentShort"),r.comment]];
   return <>
    {facts([[t("result"),r.givenLate===true?t("givenLate"):out==="ADMINISTERED"?t("given"):t("notGiven")],[t(out==="ADMINISTERED"?"time":"timeNotGiven"),typeof r.occurredAt==="string"?lastGiven(r.occurredAt):"—"],[t("by"),staffName(r.actorId)],
     ...kept.filter(([,v])=>has(v)).map(([k,v])=>[k,String(v)] as [string,ReactNode])])}
    {takenBack(d.doseId)&&<p className={css.note} role="note" data-m09-taken-back=""><TriangleAlert aria-hidden="true"/> {t("takenBack")}</p>}
    {missingWords(r,lang as Lang)&&<p className={css.note} role="note"><TriangleAlert aria-hidden="true"/> {missingWords(r,lang as Lang)}</p>}
    {h.corrections.map((c,i)=><div key={i} className={css.note}><small className={css.small}>{t("corrections")} · {typeof c.recordedAt==="string"?showTime(c.recordedAt,{part:"time"}):""} · {staffName(c.actorId)}</small>{t(("kind_"+String(c.kind)) as MedKey)??String(c.kind)} — {labelOf(String(c.reasonCode??""))}</div>)}
    {/* The pharmacy has not handed this medicine over: the dose came from the ward's stock, which goes down here. */}
    {out==="ADMINISTERED"&&!takenBack(d.doseId)&&phOf(d)&&r.suppliedBy!=="FAMILY"&&d.orderId&&<WardStockUse doseId={d.doseId} orderId={d.orderId} lang={lang as Lang}/>}
    {out==="ADMINISTERED"&&<div className={css.row}>{field("mr-eff-"+d.doseId,t("effect"),<select className={css.in} id={"mr-eff-"+d.doseId} aria-describedby={"mr-eff-"+d.doseId+"-h"} value={effPick[d.doseId]??""} onChange={e=>setEffPick(p=>({...p,[d.doseId]:e.target.value}))}><option value="">{t("choose")}</option><option value="HELPED">{t("effHelped")}</option><option value="NO_CHANGE">{t("effNoChange")}</option><option value="SIDE_EFFECT">{t("effSide")}</option></select>,effHint(d.doseId))}{btn(t("saveCheck"),()=>void saveEffect(d.doseId),{icon:<Check aria-hidden="true"/>})}</div>}
    {note===d.doseId?<div className={css.row}>
     {field("mr-nk",t("kind"),<select className={css.in} id="mr-nk" value={noteForm.kind} onChange={e=>setNoteForm(f=>({...f,kind:e.target.value}))}><option value="">{t("choose")}</option><option value="ENTERED_IN_ERROR">{t("kind_ENTERED_IN_ERROR")}</option>{out==="ADMINISTERED"&&<option value="AMEND">{t("kind_AMEND")}</option>}</select>)}
     {reasonSelect("mr-nt",t("noteField"),noteForm.reason,v=>setNoteForm(f=>({...f,reason:v})),pick.data?.reasonCodes.CORRECTION)}
     {noteForm.kind==="AMEND"&&field("mr-ntm",t("amendTime"),<DateInput className={css.in} id="mr-ntm" type="time" value={noteForm.tm} onChange={e=>setNoteForm(f=>({...f,tm:e.target.value}))}/>)}
     {noteForm.kind==="AMEND"&&noteForm.tm&&field("mr-nday",t("dayGiven"),<DateInput className={css.in} id="mr-nday" type="date" lang={lang} max={facilityToday()} value={amendDay(d)} onChange={e=>setNoteForm(f=>({...f,day:e.target.value}))}/>,showDate(instantAt(amendDay(d),"12:00"),lang as Lang))}
     {btn(t("addNoteBtn"),()=>void addNote(d),{primary:true,icon:<Check aria-hidden="true"/>})}
    </div>:<div className={css.row}>{btn(t("addNote"),()=>{setNote(d.doseId);setNoteForm({kind:"",reason:"",tm:"",day:""});},{icon:<Pencil aria-hidden="true"/>})}</div>}
   </>;
  };
  return <Dw3Page className={css.page} lang={lang} data-nurse-medication-round="patient">
   <DrawnHead icon={Pill} title={t("give")} sub={<>{name(cur)}{mar?.ward||mar?.bed?<> · <BedMark/>{[mar?.ward,mar?.bed].filter(Boolean).join(" · ")}</>:null}</>}>
    {btn(t("back"),back,{icon:<ArrowLeft aria-hidden="true"/>})}
    {rest&&btn(t("next"),next,{primary:true,icon:<ArrowRight aria-hidden="true"/>})}
   </DrawnHead>
   {mayNotNotice}{rulesNotice}
   <section className={css.card} aria-label={t("patient")}>
    <div className={css.whoRow}><SquareUser className={css.who} aria-hidden="true"/>
     {facts([[t("ward"),mar?.ward??dash],[t("bed"),mar?.bed??dash],[t("patient"),name(cur)],
      [t("dob"),person?.dob?showDate(person.dob,lang as Lang):dash],[t("mrn"),mar?.recordNumber??dash],[t("weight"),mar?.weight??dash]])}
    </div>
    {algPill}
    {!mayNotRecord&&idBlock}
   </section>
   {!mar?(marFail?<section className={css.card}><StateMessage kind="error" message={t("workFailed")} action={btn(t("retry"),()=>void loadMar(cur),{icon:<RefreshCw aria-hidden="true"/>})}/></section>:<section className={css.card}><StateMessage kind="loading" message={t("loading")}/></section>)
   :mine.map(d=>{const done=DONE.has(d.status),stop=!!stops[d.doseId]||phOf(d);
    return <section key={d.doseId} className={css.card} aria-labelledby={"mr-d-"+d.doseId} data-dose-status={d.status}>
     <div className={css.top}><div><b id={"mr-d-"+d.doseId} className={css.title}>{d.medicationDisplay??codeOf(d.medication)}</b><div className={css.line}>{[d.doseValue&&`${d.doseValue} ${codeOf(d.unit)}`,routeWords(codeOf(d.route),lang)].filter(Boolean).join(" · ")}</div></div>{stateOf(d.doseId,d.late,d.status,phOf(d),d.record?.givenLate)}</div>
     {facts([[t("due"),when(d.scheduledAt)],[t("lastGiven"),d.lastGivenLate?<>{lastGiven(d.lastGivenAt)} · {t("givenLate")}</>:lastGiven(d.lastGivenAt)],[t("forWhat"),d.reason??dash],[t("orderedBy"),d.prescriberId?staffName(d.prescriberId):dash]])}
     {done?record(d):d.status==="REPLACED"||mayNotRecord?null:open===d.doseId?<>{giveForm(d)}{lost&&lost.doseId===d.doseId&&lost.patient===cur&&<StateMessage kind="unavailable" message={t("noAnswer")}
      action={btn(t("retry"),()=>void(lost.step==="give"?give(d):notGiven(d,lost.why,lost.escalation)),{icon:<RefreshCw aria-hidden="true"/>})}/>}</>:d.status==="STOPPED"?<div className={css.row}>{btn(t("enterGiven"),()=>{openDose(d);setAlready(d.doseId);},{icon:<Clock aria-hidden="true"/>})}</div>:<div className={css.row}>{btn(stop?t("seeWhy"):t("giveBtn"),()=>openDose(d),{primary:true})}</div>}
    </section>;})}
   {toastLine}
  </Dw3Page>;
 }

 // ================= list =================
 const head=(k:typeof sort.key,label:string)=><SortHead label={label} on={sort.key===k} dir={sort.dir===1?"asc":"desc"} onSort={()=>setSort(x=>({key:k,dir:x.key===k?(-x.dir as 1|-1):1}))}/>;
 const urgent=todo.filter(waiting).find(d=>d.overdue)??todo.find(waiting);
 const hours=Object.values(todo.reduce<Record<string,{at:number;label:string;n:number}>>((m,d)=>{const at=d.scheduledAt?Date.parse(d.scheduledAt):NaN;
  const k=Number.isFinite(at)?String(Math.floor(at/3600000)):"~";m[k]??={at:Number.isFinite(at)?at:Infinity,label:Number.isFinite(at)?showTime(d.scheduledAt as string,{part:"time"}):t("whenNeeded"),n:0};m[k].n++;return m;},{}))
  .sort((a,b)=>a.at-b.at).map(c=>[c.label,c.n] as ChartRow);
 /** Drawn document "Controlled medicines register": every dose that needs a witness, marked when only the hospital asks for it, with the drawn columns and signature lines. The witness and batch are written by hand until the dose is given. */
 const registerSheet=(l:Lang)=>{const w=MED_ROUND_TEXT[l],stateWord=(d:Due)=>{const c=chipOf(d);return c==="done"?w.st_done:c==="soon"?w.chipTooSoon:c==="stop"?w.st_stop:c==="pharmacy"?w.chipPharmacy:c==="overdue"?w.st_overdue:w.st_due;};
  return {title:w.registerTitle,file:"controlled-medicines-register",head:[w.colPatient,w.colMedicine,w.hour,w.colState,w.witnessBatch],signs:l==="fr"?["Infirmier(ère)","Témoin","Pharmacien"]:["Nurse","Witness","Pharmacist"],
   rows:items.filter(d=>d.witnessRequired===true).map(d=>[name(d.patientId),(d.medicationDisplay??"—")+(controlled(d)?"":" ("+w.witnessByHospital+")"),given[d.doseId]??(d.scheduledAt?showTime(d.scheduledAt,{part:"time"}):w.whenNeeded),stateWord(d),"……"])};};
 const retry=btn(t("retry"),()=>void loadWork(),{icon:<RefreshCw aria-hidden="true"/>});
 const loose=work?.withoutTimes??[];
 /** Signed orders with no dose to come. They stay on the round until the prescriber, or a colleague who may prescribe, enters the times. */
 const looseCard=(id:string,title:string,rows:NoTimes[],asNeeded:boolean)=>rows.length>0&&<section className={css.card} aria-labelledby={id} data-m09-without-times={asNeeded?"as-needed":"no-times"}>
  <h2 id={id} className={css.title}>{title}</h2>
  {!asNeeded&&<p className={css.line}>{t("noTimesWho")}</p>}
  {asNeeded&&rows.filter(o=>o.orderId===soon?.orderId).map(o=><div key={o.orderId} data-m09-too-soon="">
   <CriticalAlerts label={t("soonTitle")}><CriticalAlert id={"m09-soon-"+o.orderId} title={t("soonTitle")+" · "+name(o.patientId)}
    detail={fill(t(o.againFrom&&Date.parse(o.againFrom)>Date.now()?"soonText":"soonPlain"),{m:o.medicationDisplay??"—",t:o.lastGivenAt?showTime(o.lastGivenAt):"—",n:o.againFrom?showTime(o.againFrom):"—"})}/></CriticalAlerts>
   {field("mr-soon",t("soonWhy"),<input className={css.in} id="mr-soon" autoComplete="off" maxLength={300} value={soon?.why??""} onChange={e=>{const why=e.target.value;setSoon({orderId:o.orderId,why});}}/>)}
   <div className={css.row}>{btn(t("cancel"),()=>setSoon(null))}{btn(t("soonGo"),()=>{const why=(soon?.why??"").trim();if(why.length<2)return toast(t("tSoonWhy"));void asNeededNow(o,why);},{primary:true,icon:<Pill aria-hidden="true"/>})}</div>
  </div>)}
  <div className={"list-rows-wrap "+listIn}><table className={listClass}><caption className="visually-hidden">{title}</caption>
   <thead><tr><th scope="col"><WordIcon words={t("colWardBed")}/>{t("colWardBed")}</th><th scope="col"><WordIcon words={t("colPatient")}/>{t("colPatient")}</th><th scope="col"><WordIcon words={t("colMedicine")}/>{t("colMedicine")}</th><th scope="col"><WordIcon words={t("colAmount")}/>{t("colAmount")}</th><th scope="col"><WordIcon words={t("lastGiven")}/>{t("lastGiven")}</th><th scope="col"><WordIcon words={t("orderedBy")}/>{t("orderedBy")}</th><th scope="col"><WordIcon words={asNeeded?t("colAction"):t("colState")}/>{asNeeded?t("colAction"):t("colState")}</th></tr></thead>
   <tbody>{rows.map(o=><tr key={o.orderId}>
    <td data-label={t("colWardBed")}><b className={css.n}>{o.ward??dash}</b><small className={css.small}>{o.bed?<BedMark/>:null}{o.bed??dash}</small></td>
    <td data-primary="" data-label={t("colPatient")}><b className={css.n}>{name(o.patientId)}</b></td>
    <td data-label={t("colMedicine")}><b className={css.n}>{o.medicationDisplay??"—"}</b><small className={css.small}>{[routeWords(codeOf(o.route),lang),codeOf(o.frequency).replaceAll("_"," ").toLowerCase()].filter(Boolean).join(" · ")}</small></td>
    <td data-label={t("colAmount")}>{o.doseValue?`${o.doseValue} ${codeOf(o.unit)}`:dash}</td>
    <td data-label={t("lastGiven")}>{o.lastGivenAt?showTime(o.lastGivenAt):dash}</td>
    <td data-label={t("orderedBy")}>{staffName(o.prescriberId)}</td>
    {asNeeded?<td data-action="">{btn(t("asNeededNow"),()=>void asNeededNow(o),{row:true,icon:<Pill aria-hidden="true"/>})}</td>
     :<td data-label={t("colState")}>{pill("warn",<TriangleAlert aria-hidden="true"/>,o.need==="TIMES_ENDED"?t("timesEnded"):t("noTimesYet"))}</td>}
   </tr>)}</tbody></table></div>
 </section>;
 return <Dw3Page className={css.page} lang={lang} data-nurse-medication-round="list">
  <DrawnHead icon={Pill} title={t("title")} sub={work?fill(t("sub"),{n:todo.length}):undefined}>
   {urgent&&<button type="button" className={"button-primary "+headAction} disabled={busy||inAct} onClick={()=>start(urgent.patientId,urgent.doseId)} data-m09-start-urgent=""><Play aria-hidden="true"/>{t("startUrgent")}</button>}
  </DrawnHead>
  {mayNotNotice}{rulesNotice}
  <section className={css.card} aria-label={t("title")} data-drawn-list="">
   {workStale&&<StateMessage kind="unavailable" message={t("workStale")} action={retry}/>}
   {!work?(notMine?<StateMessage kind="denied" message={t("notMine")}/>:workFail?<StateMessage kind="error" message={t("workFailed")} action={retry}/>:<StateMessage kind="loading" message={t("loading")}/>):todo.length===0?<StateMessage kind="empty" message={t("noDue")}/>:<>
    <ListTools lang={lang as Lang} query={query} onQuery={setQuery} shown={shown.length} total={todo.length} label={t("search")} chip={chip} onChip={setChip}
     chips={[{id:"all",label:DRAWN_TEXT[lang as Lang].all,count:todo.length},{id:"due",label:t("chipDue"),count:todo.filter(d=>chipOf(d)==="due").length},{id:"soon",label:t("chipTooSoon"),count:todo.filter(d=>chipOf(d)==="soon").length},
      {id:"overdue",label:t("chipOverdue"),count:todo.filter(d=>chipOf(d)==="overdue").length},{id:"allergy",label:t("chipAllergy"),count:todo.filter(d=>chipOf(d)==="stop").length},{id:"pharmacy",label:t("chipPharmacy"),count:todo.filter(d=>chipOf(d)==="pharmacy").length}]}/>
    {work.total>items.length&&<p className={css.small}>{t("moreDue")}</p>}
    {shown.length===0?<StateMessage kind="empty" message={t("noMatch")}/>:<div className={"list-rows-wrap "+listIn}><table className={listClass}>
     <caption className="visually-hidden">{t("title")}</caption>
     <thead><tr>{head("ward",t("colWardBed"))}{head("patient",t("colPatient"))}{head("medicine",t("colMedicine"))}<th scope="col"><WordIcon words={t("colAmount")}/>{t("colAmount")}</th>{head("due",t("colDue"))}{head("state",t("colState"))}<th scope="col"><WordIcon words={t("colAction")}/>{t("colAction")}</th></tr></thead>
     <tbody>{paged.part.map(d=>{const c=chipOf(d),check=c==="soon"||c==="stop"||phOf(d);
      return <tr key={d.doseId}>
       <td data-label={t("colWardBed")}><b className={css.n}>{d.ward??dash}</b><small className={css.small}>{d.bed?<BedMark/>:null}{d.bed??dash}</small></td>
       <td data-primary="" data-label={t("colPatient")}><b className={css.n}>{name(d.patientId)}</b><small className={css.small}>{d.recordNumber??dash}</small></td>
       <td data-label={t("colMedicine")}><b className={css.n}>{d.medicationDisplay??"—"}</b><small className={css.small}>{routeWords(codeOf(d.route),lang)||"—"}</small>{d.lastGivenLate&&<small className={css.small}>{t("lastGiven")} {lastGiven(d.lastGivenAt)} · {t("givenLate")}</small>}</td>
       <td data-label={t("colAmount")}>{d.doseValue?`${d.doseValue} ${codeOf(d.unit)}`:dash}</td>
       <td data-label={t("colDue")}>{when(d.scheduledAt)}</td>
       <td data-label={t("colState")}>{stateOf(d.doseId,d.overdue,undefined,phOf(d))}</td>
       <td data-action="">{btn(check?t("check"):t("giveDose"),()=>start(d.patientId,d.doseId),{primary:!check,row:true})}</td>
      </tr>;})}</tbody>
    </table></div>}
    <ListFoot lang={lang as Lang} paging={paged.foot}/>
   </>}
  </section>
  {looseCard("mr-nt",t("noTimesTitle"),loose.filter(o=>o.need!=="AS_NEEDED"),false)}
  {looseCard("mr-an",t("asNeededTitle"),loose.filter(o=>o.need==="AS_NEEDED"),true)}
  {work?.withoutTimesTruncated&&<p className={css.small}>{t("moreOrders")}</p>}
  <PrintRow><NurseSheetButton doc="controlled" label={t("printRegister")} lang={lang as Lang} documentRef={"controlled-"+facilityToday()} disabled={!work} make={registerSheet}/></PrintRow>
  {todo.length>0&&<ChartGrid data-m09-charts="">
   <ChartCard title={t("dosesToday")}><Ring rows={[[t("chipOverdue"),todo.filter(d=>chipOf(d)==="overdue").length],[t("chipDue"),todo.filter(d=>chipOf(d)==="due").length],[t("chipTooSoon"),todo.filter(d=>chipOf(d)==="soon").length],
    [t("chipAllergy"),todo.filter(d=>chipOf(d)==="stop").length],[t("chipPharmacy"),todo.filter(d=>chipOf(d)==="pharmacy").length]]} label={t("doses")} empty={t("noDue")}/></ChartCard>
   <ChartCard title={t("dosesByTime")} sub={t("stillToGive")}><Cols rows={hours} label={t("dosesByTime")} empty={t("noDue")}/></ChartCard>
  </ChartGrid>}
  {/* Kept: the witness confirms from their own list. Shown when a request waits or could not be read, or when the hospital does not use the bedside PIN. */}
  {(witnessQ.items.length>0||witnessQ.state==="failed"||(witnessQ.state!=="hidden"&&pick.state!=="loading"&&!pick.data?.bedsideWitnessPin))&&<section className={css.card} aria-labelledby="mr-wq">
   <h2 id="mr-wq" className={css.title}><UserCheck className={css.thIcon} aria-hidden="true"/>{t("wq")}</h2>
   {witnessQ.state==="loading"?<StateMessage kind="loading" message={t("loading")}/>:witnessQ.state==="failed"?<StateMessage kind="error" message={t("workFailed")} action={btn(t("retry"),()=>void loadWitnessQueue(),{icon:<RefreshCw aria-hidden="true"/>})}/>
   :witnessQ.items.length===0?<StateMessage kind="empty" message={t("noDue")}/>:<div className={"list-rows-wrap "+listIn}><table className={listClass}><caption className="visually-hidden">{t("wq")}</caption>
    <thead><tr><th scope="col"><WordIcon words={t("colPatient")}/>{t("colPatient")}</th><th scope="col"><WordIcon words={t("colMedicine")}/>{t("colMedicine")}</th><th scope="col"><WordIcon words={t("wqChecked")}/>{t("wqChecked")}</th><th scope="col"><WordIcon words={t("wqValid")}/>{t("wqValid")}</th><th scope="col"><WordIcon words={t("colAction")}/>{t("colAction")}</th></tr></thead>
    <tbody>{witnessQ.items.map(w=><tr key={w.checkId}><td data-primary="" data-label={t("colPatient")}><b className={css.n}>{name(w.patientId)}</b></td><td data-label={t("colMedicine")}><b className={css.n}>{w.medicationDisplay??"—"}</b><small className={css.small}>{[w.doseValue&&`${w.doseValue} ${codeOf(w.unit)}`,codeOf(w.route)].filter(Boolean).join(" · ")}</small></td>
     <td data-label={t("wqChecked")}>{staffName(w.checkedBy)}</td><td data-label={t("wqValid")}>{showTime(w.validUntil,{part:"time"})}</td>
     <td data-action="">{btn(t("wqWitness"),()=>void witnessFromQueue(w),{primary:true,row:true,icon:<UserCheck aria-hidden="true"/>})}</td></tr>)}</tbody></table></div>}
  </section>}
  {toastLine}
 </Dw3Page>;
}
