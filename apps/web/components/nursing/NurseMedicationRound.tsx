"use client";
/**
 * The nurse's Medication round exactly as drawn (3-nurse.html, 13 Dec 2026, "<DOSE>" block): the round list, one page per patient with the
 * patient card, the allergy and identity checks, one card per dose with its Give form (amount, time, batch, expiry, site, late reason,
 * controlled-medicine witness), Not given with its reasons, the record with Add a correction note, and the toast line. It replaces every
 * M09 screen for a nurse (owner, 13 Dec: total replacement); other roles keep DoseAdministrationWorkbench.
 *
 * Safety (AGENTS.md section 5, not settings): "Record as given" runs the server's pre-administration check first (identity, the five rights,
 * allergy and dose safety from the approved policy); a refusal is shown in the one CriticalAlert and nothing is recorded. A controlled medicine
 * needs a second person: today only through their own list (Witness requests, the existing real path). The witness endpoint
 * (medication-dose-witnesses) attests by the signed-in witness themselves and takes no PIN; no PIN-verification endpoint exists in
 * any contract, so the drawn staff ID and PIN fields stay on screen but the PIN is never read or sent and the nurse is told to use
 * the witness's own list. "Ask pharmacy / Ask the doctor" on a stopped dose opens the drawn question form and sends it through the
 * M37 compose command (POST /api/operations/proxy/connectors/M37/compose, one message to one chosen staff member).
 * The PIN is read once from an uncontrolled field, cleared at once, never kept in React state, storage, the command key or the offline queue
 * (medicationCall refuses offline), and never shown in a message. Dose records are only added to: a correction is a linked record.
 *
 * No medicine, dose, unit, route, site or reason is written here: they come from the order, the MAR and the hospital's approved lists.
 */
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {ArrowLeft,ArrowRight,Check,HelpCircle,Pencil,Phone,Pill,Play,Printer,RefreshCw,ScanLine,Send,SquareUser,TriangleAlert,UserCheck,Users,X} from "lucide-react";
import {uuidV4} from "../../lib/uuid";
import {csrfHeader,uuid} from "../../lib/clinical-bff";
import {serverMessage} from "../../lib/clinical/server-message";
import {useNurseSheet} from "./NursePrintSheet";
import {medicationCall} from "../../lib/dose-administration/client";
import {nursingCall} from "../../lib/nursing/client";
import {allergyCall} from "../../lib/allergies/client";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {isRefusalCode} from "../../lib/app-shell/module-status.mjs";
import {RefusalState} from "../app-shell/RefusalState";
import {cachedGetJson} from "../../lib/request-cache.mjs";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {facilityToday,showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {CriticalAlert,CriticalAlerts,StateMessage,facilityInputToIso,type AllergyState} from "../dashboards/kit";
import {SubstancePicker,type Substance} from "../allergies/SubstancePicker";
import {errorText} from "../dose-administration/dose-administration-i18n";
import {ChartCard,ChartGrid,DRAWN_TEXT,DrawnHead,ListTools,PrintRow,SortHead,headAction,listClass,listIn,printButton} from "./NurseKit";
import {Dw3Page} from "./Dw3Page";
import {Cols,Ring,type ChartRow} from "../dashboards/nurse/NurseCharts";
import {MED_ROUND_TEXT,type Lang,type MedKey} from "./nurse-medication-round-i18n";
import css from "./nurse-medication-round.module.css";

type Due={doseId:string;patientId:string;orderId?:string;medicationDisplay:string|null;scheduledAt:string|null;overdue:boolean;doseValue?:string|null;unit?:string|null;route?:string|null;witnessRequired?:boolean|null};
type Worklist={items:Due[];total:number;overdue:number};
type Dose={doseId:string;orderVersion:number;medication:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null;scheduledAt:string|null;status:string;late:boolean;record:{occurredAt:string}|null;witnessRequired?:boolean|null};
type Mar={patientId:string;doses:Dose[]};
type Hist={record:Record<string,unknown>;corrections:Record<string,unknown>[]};
type PickLists={identityMethods:{code:string;manual:boolean}[];reasonCodes:Record<"OMITTED"|"REFUSED"|"HELD"|"LATE"|"CORRECTION",string[]>;escalationRequiredOutcomes:string[];correctionWitnessRequired:boolean;labels:Record<string,{en?:string;fr?:string}>};
type WitnessRequest={checkId:string;doseId:string;patientId:string;checkedBy:string;validUntil:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null};
type Check={checkId:string;safetyRevision:number;witnessRequired:boolean;orderVersion:number};
type Ident={method:string;scanRef:string;scanReason:string};
const SCAN_REASONS=["SCANNER_UNAVAILABLE","WRISTBAND_UNREADABLE","PRODUCT_CODE_UNREADABLE","VERIFICATION_SERVICE_UNAVAILABLE"] as const;
const DONE=new Set(["ADMINISTERED","HELD","REFUSED","OMITTED"]);
/** "Try again later (stays due)": drawn reasons that write nothing, because a held dose is final. They live only on this screen. */
const LATER=["absent","fasting"] as const;
const NOT_GIVEN=["REFUSED","OMITTED","HELD"] as const;
const newCommand=()=>uuidV4().toLowerCase();
const codeOf=(v:string|null|undefined)=>v?(v.includes(" | ")?v.slice(v.lastIndexOf(" | ")+3):v):"";
const coded=(v:string|null|undefined)=>{if(!v)return undefined;const i=v.indexOf(" | ");return i>0?{system:v.slice(0,i),code:v.slice(i+3)}:undefined;};
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));
const nowHHMM=()=>{const v=showTime(Date.now(),{part:"time"});return /^\d{2}:\d{2}$/.test(v)?v:"";};
const todayAt=(hhmm:string)=>/^\d{2}:\d{2}$/.test(hhmm)?facilityInputToIso(facilityToday()+"T"+hhmm):"";

export function NurseMedicationRound(){
 useFacilityProfile();
 const [lang]=useShellLanguage();const t=useCallback((k:MedKey)=>MED_ROUND_TEXT[lang as Lang][k],[lang]);
 const staff=useStaffDirectory();
 const registerSheet=useNurseSheet(lang as Lang);
 const staffName=(ref:unknown)=>typeof ref==="string"?staff.find(ref)?.displayName??t("unknown"):"—";
 const [toastText,setToastText]=useState("");const toastTimer=useRef<number|undefined>(undefined);
 const toast=(m:string)=>{setToastText(m);window.clearTimeout(toastTimer.current);toastTimer.current=window.setTimeout(()=>setToastText(""),4000);};
 useEffect(()=>()=>window.clearTimeout(toastTimer.current),[]);
 const [refusal,setRefusal]=useState("");
 const [busy,setBusy]=useState(false);
 // ---- lists ----
 // "Awaiting pharmacy": the M13 pharmacy read of each order's dispenses (GET orders/{order}/dispenses, as the consultation uses);
 // an order with no dispense yet is awaiting pharmacy. Unknown (read failed or not yet read) is never counted.
 const [awaitPh,setAwaitPh]=useState<Record<string,boolean>>({});
 const readPharmacy=useCallback(async(list:Due[])=>{
  const orders=[...new Set(list.map(d=>d.orderId).filter((x):x is string=>typeof x==="string"&&uuid.test(x)))].slice(0,40);
  const got=await Promise.all(orders.map(async o=>{try{const r=await fetch("/api/pharmacy/proxy/orders/"+encodeURIComponent(o.toLowerCase())+"/dispenses",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(!r.ok)return null;const b=await r.json() as Record<string,unknown>;const l=Array.isArray(b.dispenses)?b.dispenses:Array.isArray(b.items)?b.items:Array.isArray(b)?b:null;
   return l?[o,l.length===0] as const:null;}catch{return null;}}));
  setAwaitPh(p=>{const n={...p};for(const g of got)if(g)n[g[0]]=g[1];return n;});
 },[]);
 const [work,setWork]=useState<Worklist|null>(null),[workFail,setWorkFail]=useState(false),[workStale,setWorkStale]=useState(false);
 const [pick,setPick]=useState<{state:"loading"|"ok"|"failed"|"unconfigured";data:PickLists|null}>({state:"loading",data:null});
 const [witnessQ,setWitnessQ]=useState<{state:"loading"|"ok"|"failed"|"hidden";items:WitnessRequest[]}>({state:"loading",items:[]});
 const [query,setQuery]=useState(""),[chip,setChip]=useState("all");
 const [sort,setSort]=useState<{key:"ward"|"patient"|"medicine"|"due"|"state";dir:1|-1}>({key:"due",dir:1});
 // ---- this screen's own session facts (nothing is stored) ----
 const [stops,setStops]=useState<Record<string,string>>({});       // dose -> refusal code of its pre-administration check
 const [later,setLater]=useState<Record<string,string>>({});       // dose -> "try again at" time
 const [checks,setChecks]=useState<Record<string,Check>>({});
 const [given,setGiven]=useState<Record<string,string>>({});        // dose -> time recorded on this screen (list until the next refresh)
 // ---- patient page ----
 const [cur,setCur]=useState<string|null>(null);
 const [mar,setMar]=useState<Mar|null>(null),[marFail,setMarFail]=useState(false);
 const [person,setPerson]=useState<{dob:string|null}|null>(null);
 const [ident,setIdent]=useState<Ident|null>(null);const [idForm,setIdForm]=useState<{mode:"manual"|"scan";method:string;scanRef:string;scanReason:string}|null>(null);
 const [open,setOpen]=useState(""),[mode,setMode]=useState<""|"no">("");
 const [form,setForm]=useState({amt:"",tm:"",site:"",lr:"",wid:"",why:"",tryAt:"",esc:"",hold:""});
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
 const [note,setNote]=useState(""),[noteForm,setNoteForm]=useState({kind:"",reason:"",tm:""});
 const allergyRead=usePatientAllergyStatus(cur,lang as Lang);
 const allergy=algLocal??allergyRead;
 const names=usePatientNames([...(work?.items??[]).map(d=>d.patientId),...witnessQ.items.map(w=>w.patientId),cur]);
 const name=(id:string)=>names(id);
 // A command id survives a lost reply, so pressing again replays instead of recording twice. The key never contains the PIN.
 const pending=useRef<Record<string,string>>({});
 async function send<T=Record<string,unknown>>(verb:string,subject:string,body:Record<string,unknown>,opts?:{secret?:Record<string,string>;ifMatch?:number}):Promise<{ok:true;data:T}|{ok:false;code:string}>{
  const key=JSON.stringify([verb,subject,body,opts?.ifMatch]);const commandId=pending.current[key]??(pending.current[key]=newCommand());
  setBusy(true);
  const r=await medicationCall<T>("POST",verb+"/"+subject.toLowerCase(),{body:{commandId,...body,...(opts?.secret??{})},ifMatch:opts?.ifMatch});
  setBusy(false);
  if(r.ok||(r.status!==0&&r.status!==503))delete pending.current[key];
  if(r.ok){void import("../../lib/billing-and-cashier/queue-events").then(m=>m.announceQueueChanged());return {ok:true,data:r.data};}
  if(isRefusalCode(r.error))setRefusal(r.error);
  return {ok:false,code:r.error};
 }
 async function loadWork(quiet=false){
  const r=await medicationCall<Worklist>("GET","worklist");
  if(r.ok&&Array.isArray(r.data.items)){setWork(r.data);setWorkFail(false);setWorkStale(false);void readPharmacy(r.data.items);}
  else if(!r.ok&&isRefusalCode(r.error)){setWork(null);setRefusal(r.error);}
  else if(quiet&&work)setWorkStale(true);
  else{setWork(null);setWorkFail(true);}
 }
 async function loadPick(){
  const r=await medicationCall<PickLists>("GET","pickLists");
  if(r.ok&&Array.isArray(r.data.identityMethods))setPick({state:"ok",data:r.data});
  else setPick({state:!r.ok&&r.error==="policy_unconfigured"?"unconfigured":"failed",data:null});
 }
 async function loadWitnessQueue(){
  const r=await medicationCall<{items:WitnessRequest[]}>("GET","witnessRequests");
  if(r.ok&&Array.isArray(r.data.items))setWitnessQ({state:"ok",items:r.data.items});
  else if(!r.ok&&(r.status===403||isRefusalCode(r.error)))setWitnessQ({state:"hidden",items:[]});
  else setWitnessQ(q=>q.state==="ok"?q:{state:"failed",items:[]});
 }
 const marTicket=useRef(0);
 async function loadMar(patient:string){
  const ticket=++marTicket.current;setMarFail(false);
  const r=await medicationCall<Mar>("GET","mar/"+patient.toLowerCase());
  if(ticket!==marTicket.current)return;
  if(r.ok&&String(r.data.patientId??"").toLowerCase()===patient.toLowerCase()&&Array.isArray(r.data.doses)){
   setMar(r.data);
   for(const d of r.data.doses)if(DONE.has(d.status)){void loadHist(d.doseId);if(d.status==="ADMINISTERED")void loadEffects(d.doseId);}
  }else{setMar(null);setMarFail(true);}
 }
 async function loadHist(dose:string){
  const r=await medicationCall<Hist>("GET","history/"+dose.toLowerCase());
  setHist(h=>({...h,[dose]:r.ok&&r.data&&typeof r.data.record==="object"?r.data:"failed"}));
 }
 async function loadPerson(patient:string){
  setPerson(null);
  try{
   const r=await cachedGetJson("/api/registry/proxy/read/"+encodeURIComponent(patient),{ttlMs:0});
   const v=r.status===200&&r.body&&typeof r.body==="object"?r.body as {patientId?:unknown;dateOfBirth?:unknown}:null;
   setPerson({dob:v&&v.patientId===patient&&typeof v.dateOfBirth==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)?v.dateOfBirth:null});
  }catch{setPerson({dob:null});}
 }
 useEffect(()=>{void loadWork();void loadPick();void loadWitnessQueue();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 useAutoRefresh(()=>{void loadWork(true);void loadWitnessQueue();},!busy&&!refusal&&!cur);
 const labelOf=(code:string)=>pick.data?.labels?.[code]?.[lang as Lang]??code;
 // ---- navigation ----
 const clearPin=()=>{if(pinRef.current)pinRef.current.value="";};
 const openDose=(d:Dose|null)=>{clearPin();setOpen(d?d.doseId:"");setMode("");setNote("");
  setForm({amt:d?.doseValue??"",tm:nowHHMM(),site:"",lr:"",wid:"",why:"",tryAt:"",esc:"",hold:""});};
 const start=(patient:string,dose?:string)=>{
  clearPin();
  if(patient!==cur){setIdent(null);setIdForm(null);setMar(null);setHist({});setAlgLocal(null);setAlg({choice:"",source:"",substance:{system:"",code:"",display:"",text:""}});void loadMar(patient);void loadPerson(patient);}
  setCur(patient);setOpen(dose??"");setMode("");setNote("");
  setForm(f=>({...f,amt:"",tm:nowHHMM(),site:"",lr:"",wid:"",why:"",tryAt:"",esc:"",hold:""}));
  if(typeof window!=="undefined")window.scrollTo(0,0);
 };
 // A patient handed over from another screen (the ward record's Record a dose) opens at once, as the doctor workbench does (takeActivePatient).
 const handedOnce=useRef(false);
 useEffect(()=>{if(handedOnce.current)return;handedOnce.current=true;const h=takeActivePatient();
  if(h&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(h.patient))start(h.patient.toLowerCase());
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const back=()=>{clearPin();setCur(null);setOpen("");setMode("");void loadWork(true);};
 const waiting=(d:Due)=>!given[d.doseId]&&!stops[d.doseId]&&!later[d.doseId];
 const next=()=>{const items=(work?.items??[]).filter(d=>waiting(d)&&d.patientId!==cur);const d=items.find(x=>x.overdue)??items[0];
  if(d)start(d.patientId,d.doseId);else toast(t("tNoOther"));};
 // ---- MAR dose of the open card: prefill the amount once it is read ----
 useEffect(()=>{if(!mar||!open)return;const d=mar.doses.find(x=>x.doseId===open);if(d)setForm(f=>f.amt?f:{...f,amt:d.doseValue??""});},[mar,open]);
 // ---- identity ----
 const manual=(pick.data?.identityMethods??[]).filter(m=>m.manual).map(m=>m.code),scanning=(pick.data?.identityMethods??[]).filter(m=>!m.manual).map(m=>m.code);
 const beginId=(how:"manual"|"scan")=>{
  if(pick.state!=="ok")return toast(t("policyMissing"));
  const list=how==="manual"?manual:scanning;
  setIdForm({mode:how,method:list.length===1?list[0]:"",scanRef:"",scanReason:""});
 };
 const confirmId=()=>{
  if(!idForm)return;
  if(!idForm.method)return toast(t("tChoose"));
  if(idForm.mode==="manual"&&!idForm.scanReason)return toast(t("tReason"));
  if(idForm.mode==="scan"&&!idForm.scanRef.trim())return toast(t("tScan"));
  setIdent({method:idForm.method,scanRef:idForm.mode==="scan"?idForm.scanRef.trim():"",scanReason:idForm.mode==="manual"?idForm.scanReason:""});setIdForm(null);
 };
 // ---- allergy ----
 const saveAllergy=async()=>{
  if(!cur)return;
  if(!alg.choice||!alg.source)return toast(t("tChoose"));
  setBusy(true);
  const r=alg.choice==="none"
   ?await allergyCall("POST","assess/"+cur.toLowerCase(),{body:{commandId:newCommand(),kind:"NO_KNOWN_ALLERGIES",sourceType:alg.source}})
   :await allergyCall("POST","record/"+cur.toLowerCase(),{body:{commandId:newCommand(),type:"allergy",verificationStatus:"unconfirmed",sourceType:alg.source,
     substance:alg.substance.code?{system:alg.substance.system,code:alg.substance.code,...(alg.substance.display?{display:alg.substance.display}:{})}:{text:alg.substance.text.trim()}}});
  setBusy(false);
  if(!r.ok)return toast(t("denied")+errorText(lang as Lang,r.error));
  setAlgLocal(alg.choice==="none"?{status:"none"}:{status:"present",summary:alg.substance.display||alg.substance.text.trim()});toast(t("allergySaved"));
 };
 // ---- give ----
 const occurred=()=>todayAt(form.tm);
 /** The server's pre-administration check: identity, the five rights, allergy and dose safety. A refusal stops the dose and is shown in CriticalAlert. */
 async function check(d:Dose):Promise<Check|null>{
  const have=checks[d.doseId];if(have&&have.orderVersion===d.orderVersion)return have;
  if(!cur||!ident)return null;
  const r=await send<{checkId:string;safetyRevision:number;witnessRequired:boolean}>("check",d.doseId,{doseId:d.doseId.toLowerCase(),patientId:cur.toLowerCase(),orderVersion:d.orderVersion,identityMethod:ident.method,
   ...(ident.scanRef?{scanRef:ident.scanRef}:{}),...(ident.scanReason?{scanUnavailableReason:ident.scanReason}:{}),medication:coded(d.medication),doseValue:form.amt.trim(),unit:coded(d.unit),route:coded(d.route)});
  if(!r.ok){setStops(s=>({...s,[d.doseId]:r.code}));return null;}
  const c={checkId:String(r.data.checkId),safetyRevision:Number(r.data.safetyRevision),witnessRequired:r.data.witnessRequired===true,orderVersion:d.orderVersion};
  setChecks(x=>({...x,[d.doseId]:c}));setStops(s=>{const n={...s};delete n[d.doseId];return n;});
  return c;
 }
 /** The second person: their attestation from their own list if there is one, else their staff ID and PIN typed here. */
 async function witness(d:Dose,c:Check):Promise<string|null>{
  const own=await medicationCall<{attestation:{attestationId:string}|null}>("GET","checkWitness/"+c.checkId);
  if(own.ok&&own.data.attestation?.attestationId)return own.data.attestation.attestationId;
  // <enable-nurse> The bedside PIN check has no backend yet (owner 14 Dec: backend tomorrow). The PIN is never sent, kept or used:
  // the field is cleared and the nurse is told it is not connected. No witness is ever assumed; nothing is recorded.
  clearPin();
  toast(t("pinNot"));
  return null;
 }
 const give=async(d:Dose)=>{
  if(!ident)return toast(t("tConfirmId"));
  if(allergy.status==="unknown")return toast(t("tAllergyFirst"));
  if(!form.amt.trim())return toast(t("tAmount"));
  if(!occurred())return toast(t("tTime"));
  if(d.late&&!form.lr)return toast(t("tLate"));
  const c=await check(d);if(!c){clearPin();return;}
  let attestation="";
  if(c.witnessRequired){const a=await witness(d,c);if(!a)return;attestation=a;}else clearPin();
  const r=await send("administer",d.doseId,{doseId:d.doseId.toLowerCase(),patientId:(cur??"").toLowerCase(),orderVersion:d.orderVersion,safetyRevision:c.safetyRevision,checkId:c.checkId,
   medication:coded(d.medication),doseValue:form.amt.trim(),unit:coded(d.unit),route:coded(d.route),...(form.site?{site:coded(form.site)}:{}),occurredAt:occurred(),entryMode:"REALTIME",
   ...(d.late&&form.lr?{lateReasonCode:form.lr}:{}),...(attestation?{witnessAttestationId:attestation}:{})});
  if(!r.ok){if(r.code==="check_expired"||r.code==="stale_revision")setChecks(x=>{const n={...x};delete n[d.doseId];return n;});return toast(t("denied")+errorText(lang as Lang,r.code));}
  setGiven(g=>({...g,[d.doseId]:form.tm}));setOpen("");toast(t("tRecorded"));if(cur)void loadMar(cur);
 };
 // ---- not given ----
 const notGiven=async(d:Dose,why:string,escalation:string)=>{
  if(!ident)return toast(t("tConfirmId"));
  if(!why)return toast(t("tReason"));
  if(why.startsWith("later:")){
   if(!/^\d{2}:\d{2}$/.test(form.tryAt))return toast(t("tLater"));
   setLater(l=>({...l,[d.doseId]:form.tryAt}));setOpen("");setMode("");return toast(fill(t("stillDue"),{t:form.tryAt}));
  }
  const [outcome,reasonCode]=[why.slice(0,why.indexOf(":")),why.slice(why.indexOf(":")+1)];
  const needsEsc=(pick.data?.escalationRequiredOutcomes??[]).includes(outcome);
  if(needsEsc&&!escalation.trim())return toast(t("tEsc"));
  const r=await send("outcome",d.doseId,{doseId:d.doseId.toLowerCase(),patientId:(cur??"").toLowerCase(),orderVersion:d.orderVersion,outcome,reasonCode,occurredAt:new Date().toISOString().replace(/\.\d{3}Z$/,"Z"),...(needsEsc?{escalationRef:escalation.trim()}:{})});
  if(!r.ok)return toast(t("denied")+errorText(lang as Lang,r.code));
  setGiven(g=>({...g,[d.doseId]:nowHHMM()}));setOpen("");setMode("");toast(t("tRecorded"));if(cur)void loadMar(cur);
 };
 // ---- correction note ----
 const addNote=async(d:Dose)=>{
  const h=hist[d.doseId];if(!h||h==="failed")return;
  if(!noteForm.kind||!noteForm.reason)return toast(t("tNote"));
  if(noteForm.kind==="AMEND"&&!todayAt(noteForm.tm))return toast(t("tTime"));
  let attestation="";
  if(pick.data?.correctionWitnessRequired){
   const w=await medicationCall<{items:{attestationId:string}[]}>("GET","correctionWitnesses/"+d.doseId.toLowerCase());
   attestation=w.ok&&Array.isArray(w.data.items)&&w.data.items.length?w.data.items[w.data.items.length-1].attestationId:"";
   if(!attestation)return toast(t("corrNone"));
  }
  const seen=Number(h.corrections.at(-1)?.correctionSeq??0);
  const r=await send("correct",d.doseId,{kind:noteForm.kind,reasonCode:noteForm.reason,...(noteForm.kind==="AMEND"?{occurredAt:todayAt(noteForm.tm)}:{}),...(attestation?{witnessAttestationId:attestation}:{})},{ifMatch:seen});
  if(!r.ok)return toast(t("denied")+errorText(lang as Lang,r.code));
  setNote("");setNoteForm({kind:"",reason:"",tm:""});toast(t("tRecorded"));void loadHist(d.doseId);
 };
 // ---- ask pharmacy / ask the doctor (M37 compose: one internal message to one staff member) ----
 const [askOpen,setAskOpen]=useState<string|null>(null); // dose id with the question form open
 const [askTo,setAskTo]=useState(""),[askQuestion,setAskQuestion]=useState(""),[askAbout,setAskAbout]=useState("");
 const askKey=useRef<{k:string;id:string}|null>(null);
 const openAsk=(d:Dose)=>{setAskOpen(open=>open===d.doseId?null:d.doseId);setAskTo("");setAskQuestion("");setAskAbout(`${name(cur??"")} · ${d.medicationDisplay??codeOf(d.medication)}`);};
 const sendAsk=async()=>{
  if(!askTo||!staff.entries.some(e=>e.userRef===askTo))return toast(t("askChooseTo"));
  if(!askQuestion.trim())return toast(t("askWriteQuestion"));
  const payload={recipientRef:"staff:"+askTo,title:(askAbout.trim()||t("askQuestion")).slice(0,200),body:askQuestion.trim().slice(0,2000),severity:"MEDIUM",locale:lang as string};
  const ks=JSON.stringify(payload);if(askKey.current?.k!==ks)askKey.current={k:ks,id:newCommand()};
  setBusy(true);
  try{
   const res=await fetch("/api/operations/proxy/connectors/M37/compose",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":askKey.current.id,...csrfHeader()},credentials:"same-origin",cache:"no-store",body:JSON.stringify({...payload,commandId:askKey.current.id})});
   if(res.ok){askKey.current=null;setAskOpen(null);setAskQuestion("");return toast(t("askSent"));}
   let code="";try{const v=await res.json() as {code?:unknown;error?:unknown};code=String(v.code??v.error??"");}catch{/* unreadable */}
   toast(t("askRefused")+serverMessage(code||"request_failed",lang as Lang));
  }catch{toast(t("askRefused")+serverMessage("operations_unavailable",lang as Lang));}
  finally{setBusy(false);}
 };
 const witnessFromQueue=async(w:WitnessRequest)=>{
  if(!window.confirm(`${name(w.patientId)} · ${w.medicationDisplay??""}. ${t("wqConfirm")}`))return;
  const r=await send("witness",w.doseId,{doseId:w.doseId.toLowerCase(),patientId:w.patientId.toLowerCase(),purpose:"ADMINISTRATION",checkId:w.checkId.toLowerCase()});
  if(!r.ok)return toast(t("denied")+errorText(lang as Lang,r.code));
  toast(t("tRecorded"));void loadWitnessQueue();
 };
 // ---- small drawn parts ----
 const pill=(tone:"urg"|"warn"|"rou"|"ok",icon:ReactNode,text:ReactNode,alert?:boolean)=><span className={css.pill} data-tone={tone} role={alert?"alert":undefined}>{icon}{text}</span>;
 const btn=(text:string,onClick:()=>void,o?:{primary?:boolean;icon?:ReactNode;row?:boolean;disabled?:boolean})=><button type="button" className={(o?.primary?"button-primary ":"button-secondary ")+css.btn+(o?.row?" "+css.rowBtn:"")} onClick={onClick} disabled={busy||o?.disabled}>{o?.icon}{text}</button>;
 const facts=(rows:[string,ReactNode][])=><div className={css.facts}>{rows.map(([k,v])=><span key={k}><small>{k}</small><b className={css.n}>{v??"—"}</b></span>)}</div>;
 const field=(id:string,label:string,control:ReactNode,hint?:string)=><div className={css.field}><label className={css.label} htmlFor={id}>{label}</label>{control}{hint&&<small id={id+"-h"} className={css.hint}>{hint}</small>}</div>;
 // <enable-nurse> drawn fields with no place in the dose record yet: on, typed on screen, never sent; the hint under each says so.
 const off=(id:string,label:string,hint:string)=>field(id,label,<input className={css.in} id={id} aria-describedby={id+"-h"} autoComplete="off"/>,hint);
 const when=(v:string|null|undefined)=>v?showTime(v,{part:"time"}):t("whenNeeded");
 const stateOf=(id:string,overdue:boolean,status?:string)=>{
  if(given[id]||(status&&DONE.has(status)))return pill("ok",<Check aria-hidden="true"/>,status&&status!=="ADMINISTERED"?t("st_held"):t("st_done"));
  if(stops[id])return stops[id]==="outside_time_window"?pill("warn",null,t("chipTooSoon")):pill("urg",null,t("st_stop"));
  if(later[id])return pill("warn",null,fill(t("st_later"),{t:later[id]}));
  return overdue?pill("urg",null,t("st_overdue")):pill("rou",null,t("st_due"));
 };
 const reasonSelect=(id:string,label:string,value:string,set:(v:string)=>void,codes:string[]|undefined)=>field(id,label,
  pick.state==="ok"&&codes?<select className={css.in} id={id} value={value} onChange={e=>set(e.target.value)}><option value="">{t("chooseReason")}</option>{codes.map(c=><option key={c} value={c}>{labelOf(c)}</option>)}</select>
  :<select className={css.in} id={id} aria-describedby={id+"-h"}><option value="">{t("chooseReason")}</option></select>,pick.state==="ok"?undefined:t("policyMissing"));

 if(refusal)return <Dw3Page className={css.page} lang={lang}><div role="alert"><RefusalState code={refusal}/></div></Dw3Page>;
 const toastLine=<div className={css.toast} role="status" aria-live="polite">{toastText}</div>;

 // ================= patient page =================
 if(cur){
  const mine=mar?.doses??[];
  const rest=(work?.items??[]).some(d=>d.patientId!==cur&&waiting(d));
  const algPill=allergy.status==="present"?pill("urg",<TriangleAlert aria-hidden="true"/>,fill(t("allergy"),{a:allergy.summary}))
   :allergy.status==="none"?pill("rou",<TriangleAlert aria-hidden="true"/>,fill(t("allergy"),{a:t("noKnownAllergy")}))
   :<>{pill("warn",<HelpCircle aria-hidden="true"/>,t("allergyNotAsked"),true)}
    <div className={css.row}>
     {field("mr-alg",t("askRecord"),<select className={css.in} id="mr-alg" value={alg.choice} onChange={e=>setAlg(a=>({...a,choice:e.target.value}))}><option value="">{t("choose")}</option><option value="none">{t("noKnownAllergy")}</option><option value="has">{t("hasAllergy")}</option></select>)}
     {field("mr-alg-src",t("whoAnswered"),<select className={css.in} id="mr-alg-src" value={alg.source} onChange={e=>setAlg(a=>({...a,source:e.target.value}))}><option value="">{t("choose")}</option><option value="PATIENT">{t("srcPATIENT")}</option><option value="CAREGIVER">{t("srcCAREGIVER")}</option></select>)}
     {btn(t("save"),()=>void saveAllergy(),{icon:<Check aria-hidden="true"/>})}
    </div>
    {alg.choice==="has"&&<div className={css.mt10}><SubstancePicker id="mr-alg-sub" lang={lang as Lang} value={alg.substance} onChange={s=>setAlg(a=>({...a,substance:s}))}/></div>}
   </>;
  const idBlock=ident?<div className={css.mt10}>{pill("ok",<Check aria-hidden="true"/>,t("idOk"))}</div>
   :<><p className={css.g}>{t("idAsk")}</p>
    <div className={css.row}>{btn(t("idMatch"),()=>beginId("manual"),{primary:true,icon:<Check aria-hidden="true"/>})}{btn(t("idScan"),()=>beginId("scan"),{icon:<ScanLine aria-hidden="true"/>})}</div>
    {idForm&&<div className={css.row}>
     {(idForm.mode==="manual"?manual:scanning).length>1&&field("mr-idm",t("idMethod"),<select className={css.in} id="mr-idm" value={idForm.method} onChange={e=>setIdForm(f=>f&&{...f,method:e.target.value})}><option value="">{t("choose")}</option>{(idForm.mode==="manual"?manual:scanning).map(c=><option key={c} value={c}>{labelOf(c)}</option>)}</select>)}
     {idForm.mode==="manual"?field("mr-idr",t("whyNoScan"),<select className={css.in} id="mr-idr" value={idForm.scanReason} onChange={e=>setIdForm(f=>f&&{...f,scanReason:e.target.value})}><option value="">{t("chooseReason")}</option>{SCAN_REASONS.map(c=><option key={c} value={c}>{t(("sr_"+c) as MedKey)}</option>)}</select>)
      :field("mr-ids",t("scanCode"),<input className={css.in} id="mr-ids" autoComplete="off" spellCheck={false} value={idForm.scanRef} onChange={e=>setIdForm(f=>f&&{...f,scanRef:e.target.value})}/>)}
     {btn(t("idOk"),confirmId,{primary:true,icon:<Check aria-hidden="true"/>})}
    </div>}
   </>;
  const giveForm=(d:Dose)=>{
   const stop=stops[d.doseId];
   if(stop)return <>
    <CriticalAlerts label={t("stopTitle")}><CriticalAlert id={"m09-stop-"+d.doseId} title={stop==="outside_time_window"?t("chipTooSoon"):t("stopTitle")} detail={errorText(lang as Lang,stop)}/></CriticalAlerts>
    <div className={css.row}>
     {reasonSelect("mr-hold",t("why"),form.hold,up("hold"),pick.data?.reasonCodes.HELD)}
     {(pick.data?.escalationRequiredOutcomes??[]).includes("HELD")&&field("mr-hesc",t("escalation"),<input className={css.in} id="mr-hesc" autoComplete="off" value={form.esc} onChange={e=>up("esc")(e.target.value)}/>)}
     {btn(t("holdTell"),()=>void notGiven(d,form.hold?"HELD:"+form.hold:"",form.esc),{primary:true,icon:<Phone aria-hidden="true"/>})}
     {btn(stop==="outside_time_window"?t("askDoctor"):t("askPharmacy"),()=>openAsk(d),{icon:<Phone aria-hidden="true"/>})}
    </div>
    {askOpen===d.doseId&&<div className={css.row}>
     {field("mr-ask-to",t("askTo"),<select className={css.in} id="mr-ask-to" value={askTo} disabled={staff.phase!=="ready"} onChange={e=>setAskTo(e.target.value)}><option value="">{staff.phase==="failed"?t("askStaffDown"):t("choose")}</option>{staff.entries.filter(e=>e.userRef).map(e=><option key={e.userRef!} value={e.userRef!}>{e.displayName}{e.role?" — "+e.role:""}</option>)}</select>)}
     {field("mr-ask-q",t("askQuestion"),<input className={css.in} id="mr-ask-q" autoComplete="off" maxLength={2000} value={askQuestion} onChange={e=>setAskQuestion(e.target.value)}/>)}
     {field("mr-ask-about",t("askAbout"),<input className={css.in} id="mr-ask-about" autoComplete="off" maxLength={200} value={askAbout} onChange={e=>setAskAbout(e.target.value)}/>)}
     {btn(t("askSend"),()=>void sendAsk(),{primary:true,icon:<Send aria-hidden="true"/>})}
    </div>}</>;
   if(mode==="no"){
    const groups=NOT_GIVEN.map(o=>[o,pick.data?.reasonCodes[o]??[]] as const).filter(([,c])=>c.length);
    const outcome=form.why.includes(":")?form.why.slice(0,form.why.indexOf(":")):"";
    return <>
     {field("mr-why",t("why"),<select className={css.in} id="mr-why" value={form.why} onChange={e=>up("why")(e.target.value)}><option value="">{t("chooseReason")}</option>
      <optgroup label={t("laterGroup")}>{LATER.map(l=><option key={l} value={"later:"+l}>{t(l)}</option>)}</optgroup>
      <optgroup label={t("notGivenGroup")}>{groups.flatMap(([o,codes])=>codes.map(c=><option key={o+c} value={o+":"+c}>{labelOf(c)}</option>))}</optgroup></select>,pick.state==="ok"?undefined:t("policyMissing"))}
     <div className={css.row}>{field("mr-later",t("tryAt"),<input className={css.in} id="mr-later" type="time" value={form.tryAt} onChange={e=>up("tryAt")(e.target.value)}/>)}</div>
     <div className={css.row}>{(pick.data?.escalationRequiredOutcomes??[]).includes(outcome)?field("mr-esc",t("escalation"),<input className={css.in} id="mr-esc" autoComplete="off" value={form.esc} onChange={e=>up("esc")(e.target.value)}/>):off("mr-det",t("details"),t("detailsOff"))}</div>
     <div className={css.row}>{btn(t("cancel"),()=>setMode(""))}{btn(t("record"),()=>void notGiven(d,form.why,form.esc),{primary:true,icon:<Check aria-hidden="true"/>})}</div>
    </>;
   }
   return <>
    <div className={css.row}>
     {field("mr-amt",t("amount"),<input className={css.in} id="mr-amt" inputMode="decimal" autoComplete="off" value={form.amt} onChange={e=>up("amt")(e.target.value)} aria-describedby="mr-amt-h"/>,codeOf(d.unit)?`${t("unit")}: ${codeOf(d.unit)}`:t("unit"))}
     {field("mr-tm",t("time"),<input className={css.in} id="mr-tm" type="time" value={form.tm} onChange={e=>up("tm")(e.target.value)}/>)}
     {off("mr-lot",t("lot"),t("lotOff"))}
     {off("mr-exp",t("exp"),t("lotOff"))}
    </div>
    {/* Site and rate: no hospital site list or rate field exists yet (FILES.md, CONFLICTS), so the drawn fields are on, typed on screen only, with the reason under each. */}
    <div className={css.row}>{off("mr-site",t("site"),t("siteOff"))}{off("mr-rate",t("rate"),t("rateOff"))}</div>
    {d.scheduledAt===null&&<div className={css.row}>{off("mr-pain",t("pain"),t("painOff"))}</div>}
    {d.late&&<div className={css.row}>{reasonSelect("mr-lr",t("late"),form.lr,up("lr"),pick.data?.reasonCodes.LATE)}</div>}
    {d.witnessRequired===true&&<>
     <div className={css.mt12}>{pill("warn",<Users aria-hidden="true"/>,t("controlled"))}</div>
     <div className={css.row}>
      {field("mr-wid",t("wid"),<input className={css.in} id="mr-wid" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} value={form.wid} onChange={e=>up("wid")(e.target.value)}/>)}
      {/* The PIN: uncontrolled, never in React state; read once and cleared after every attempt. */}
      {field("mr-wpin",t("wpin"),<input className={css.in} id="mr-wpin" ref={pinRef} type="password" inputMode="numeric" autoComplete="off" data-lpignore="true" data-1p-ignore="" maxLength={12} defaultValue="" aria-describedby="mr-wpin-h"/>,t("pinNotHint"))}
      {off("mr-waste",t("waste"),t("wasteOff"))}
     </div>
    </>}
    <div className={css.row}>{off("mr-com",t("comment"),t("commentOff"))}</div>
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
   if(!r.ok){toast(t("denied")+errorText(lang as Lang,r.error));return;}
   delete effCmds.current[key];setEffPick(p=>({...p,[doseId]:""}));toast(t("effSaved"));void loadEffects(doseId);
  };
  const record=(d:Dose)=>{
   const h=hist[d.doseId];
   if(!h)return <StateMessage kind="loading" message={t("loading")}/>;
   if(h==="failed")return <StateMessage kind="error" message={t("workFailed")} action={btn(t("retry"),()=>void loadHist(d.doseId),{icon:<RefreshCw aria-hidden="true"/>})}/>;
   const r=h.record,out=String(r.outcome??d.status);
   return <>
    {facts([[t("result"),out==="ADMINISTERED"?t("given"):t("notGiven")],[t("time"),typeof r.occurredAt==="string"?showTime(r.occurredAt,{part:"time"}):"—"],[t("by"),staffName(r.actorId)],
     [t("amount"),r.doseValue?`${String(r.doseValue)} ${String(r.doseUnitCode??"")}`:"—"],[t("batch"),<span key="b" className={css.dash} title={t("notSent")}>—</span>],
     ...(r.lateReasonCode?[[t("lateBecause"),labelOf(String(r.lateReasonCode))] as [string,ReactNode]]:[]),...(r.reasonCode?[[t("why"),labelOf(String(r.reasonCode))] as [string,ReactNode]]:[]),
     ...(r.witnessId?[[t("witness"),staffName(r.witnessId)] as [string,ReactNode]]:[])])}
    {h.corrections.map((c,i)=><div key={i} className={css.note}><small className={css.small}>{t("corrections")} · {typeof c.recordedAt==="string"?showTime(c.recordedAt,{part:"time"}):""} · {staffName(c.actorId)}</small>{t(("kind_"+String(c.kind)) as MedKey)??String(c.kind)} — {labelOf(String(c.reasonCode??""))}</div>)}
    {out==="ADMINISTERED"&&<div className={css.row}>{field("mr-eff-"+d.doseId,t("effect"),<select className={css.in} id={"mr-eff-"+d.doseId} aria-describedby={"mr-eff-"+d.doseId+"-h"} value={effPick[d.doseId]??""} onChange={e=>setEffPick(p=>({...p,[d.doseId]:e.target.value}))}><option value="">{t("choose")}</option><option value="HELPED">{t("effHelped")}</option><option value="NO_CHANGE">{t("effNoChange")}</option><option value="SIDE_EFFECT">{t("effSide")}</option></select>,effHint(d.doseId))}{btn(t("saveCheck"),()=>void saveEffect(d.doseId),{icon:<Check aria-hidden="true"/>})}</div>}
    {note===d.doseId?<div className={css.row}>
     {field("mr-nk",t("kind"),<select className={css.in} id="mr-nk" value={noteForm.kind} onChange={e=>setNoteForm(f=>({...f,kind:e.target.value}))}><option value="">{t("choose")}</option><option value="ENTERED_IN_ERROR">{t("kind_ENTERED_IN_ERROR")}</option>{out==="ADMINISTERED"&&<option value="AMEND">{t("kind_AMEND")}</option>}</select>)}
     {reasonSelect("mr-nt",t("noteField"),noteForm.reason,v=>setNoteForm(f=>({...f,reason:v})),pick.data?.reasonCodes.CORRECTION)}
     {noteForm.kind==="AMEND"&&field("mr-ntm",t("amendTime"),<input className={css.in} id="mr-ntm" type="time" value={noteForm.tm} onChange={e=>setNoteForm(f=>({...f,tm:e.target.value}))}/>)}
     {btn(t("addNoteBtn"),()=>void addNote(d),{primary:true,icon:<Check aria-hidden="true"/>})}
    </div>:<div className={css.row}>{btn(t("addNote"),()=>{setNote(d.doseId);setNoteForm({kind:"",reason:"",tm:""});},{icon:<Pencil aria-hidden="true"/>})}</div>}
   </>;
  };
  return <Dw3Page className={css.page} lang={lang} data-nurse-medication-round="patient">
   <DrawnHead icon={Pill} title={t("give")} sub={`${name(cur)} · —`}>
    {btn(t("back"),back,{icon:<ArrowLeft aria-hidden="true"/>})}
    {rest&&btn(t("next"),next,{primary:true,icon:<ArrowRight aria-hidden="true"/>})}
   </DrawnHead>
   <section className={css.card} aria-label={t("patient")}>
    <div className={css.whoRow}><SquareUser className={css.who} aria-hidden="true"/>
     {facts([[t("ward"),<span key="w" className={css.dash} title={t("notSent")}>—</span>],[t("bed"),<span key="b" className={css.dash} title={t("notSent")}>—</span>],[t("patient"),name(cur)],
      [t("dob"),person?.dob?showDate(person.dob,lang as Lang):"—"],[t("mrn"),<span key="m" className={css.dash} title={t("notSent")}>—</span>],[t("weight"),<span key="k" className={css.dash} title={t("notSent")}>—</span>]])}
    </div>
    {algPill}
    {idBlock}
   </section>
   {!mar?(marFail?<section className={css.card}><StateMessage kind="error" message={t("workFailed")} action={btn(t("retry"),()=>void loadMar(cur),{icon:<RefreshCw aria-hidden="true"/>})}/></section>:<section className={css.card}><StateMessage kind="loading" message={t("loading")}/></section>)
   :mine.map(d=>{const done=DONE.has(d.status),stop=!!stops[d.doseId];
    return <section key={d.doseId} className={css.card} aria-labelledby={"mr-d-"+d.doseId} data-dose-status={d.status}>
     <div className={css.top}><div><b id={"mr-d-"+d.doseId} className={css.title}>{d.medicationDisplay??codeOf(d.medication)}</b><div className={css.line}>{[d.doseValue&&`${d.doseValue} ${codeOf(d.unit)}`,codeOf(d.route)].filter(Boolean).join(" · ")}</div></div>{stateOf(d.doseId,d.late,d.status)}</div>
     {facts([[t("due"),when(d.scheduledAt)],[t("lastGiven"),<span key="l" className={css.dash} title={t("notSent")}>—</span>],[t("forWhat"),<span key="f" className={css.dash} title={t("notSent")}>—</span>],[t("orderedBy"),<span key="o" className={css.dash} title={t("notSent")}>—</span>]])}
     {done?record(d):open===d.doseId?giveForm(d):<div className={css.row}>{btn(stop?t("seeWhy"):t("giveBtn"),()=>openDose(d),{primary:true})}</div>}
    </section>;})}
   {toastLine}
  </Dw3Page>;
 }

 // ================= list =================
 const phOf=(d:Due)=>!!d.orderId&&awaitPh[d.orderId]===true;
 const items=(work?.items??[]);
 const todo=items.filter(d=>!given[d.doseId]);
 const chipOf=(d:Due)=>given[d.doseId]?"done":stops[d.doseId]==="outside_time_window"?"soon":stops[d.doseId]?"stop":d.overdue?"overdue":"due";
 const shown=todo.filter(d=>{
  const c=chipOf(d);
  if(chip==="due"&&c!=="due")return false;if(chip==="overdue"&&c!=="overdue")return false;if(chip==="soon"&&c!=="soon")return false;
  if(chip==="allergy"&&c!=="stop")return false;if(chip==="pharmacy"&&!phOf(d))return false;
  const q=query.trim().toLocaleLowerCase();
  return !q||[name(d.patientId),d.medicationDisplay??""].some(x=>x.toLocaleLowerCase().includes(q));
 }).sort((a,b)=>{const k=sort.key,v=(d:Due)=>k==="patient"?name(d.patientId):k==="medicine"?d.medicationDisplay??"":k==="state"?(d.overdue?"0":"1"):k==="ward"?"":String(d.scheduledAt??"~");
  return (k==="due"&&sort.dir===1?Number(b.overdue)-Number(a.overdue):0)||v(a).localeCompare(v(b),lang)*sort.dir;});
 const head=(k:typeof sort.key,label:string)=><SortHead label={label} on={sort.key===k} dir={sort.dir===1?"asc":"desc"} onSort={()=>setSort(x=>({key:k,dir:x.key===k?(-x.dir as 1|-1):1}))}/>;
 const urgent=todo.filter(waiting).find(d=>d.overdue)??todo.find(waiting);
 const hours=Object.values(todo.reduce<Record<string,{at:number;label:string;n:number}>>((m,d)=>{const at=d.scheduledAt?Date.parse(d.scheduledAt):NaN;
  const k=Number.isFinite(at)?String(Math.floor(at/3600000)):"~";m[k]??={at:Number.isFinite(at)?at:Infinity,label:Number.isFinite(at)?showTime(d.scheduledAt as string,{part:"time"}):t("whenNeeded"),n:0};m[k].n++;return m;},{}))
  .sort((a,b)=>a.at-b.at).map(c=>[c.label,c.n] as ChartRow);
 const notYet=<><span aria-hidden="true">—</span><span className="visually-hidden">{t("chipNotYet")}</span></>;
 const retry=btn(t("retry"),()=>void loadWork(),{icon:<RefreshCw aria-hidden="true"/>});
 return <Dw3Page className={css.page} lang={lang} data-nurse-medication-round="list">
  <DrawnHead icon={Pill} title={t("title")} sub={work?fill(t("sub"),{n:todo.length}):undefined}>
   {urgent&&<button type="button" className={"button-primary "+headAction} onClick={()=>start(urgent.patientId,urgent.doseId)} data-m09-start-urgent=""><Play aria-hidden="true"/>{t("startUrgent")}</button>}
  </DrawnHead>
  <section className={css.card} aria-label={t("title")} data-drawn-list="">
   {workStale&&<StateMessage kind="unavailable" message={t("workStale")} action={retry}/>}
   {!work?(workFail?<StateMessage kind="error" message={t("workFailed")} action={retry}/>:<StateMessage kind="loading" message={t("loading")}/>):todo.length===0?<StateMessage kind="empty" message={t("noDue")}/>:<>
    <ListTools lang={lang as Lang} query={query} onQuery={setQuery} shown={shown.length} total={todo.length} label={t("search")} chip={chip} onChip={setChip}
     chips={[{id:"all",label:DRAWN_TEXT[lang as Lang].all,count:todo.length},{id:"due",label:t("chipDue"),count:todo.filter(d=>chipOf(d)==="due").length},{id:"soon",label:t("chipTooSoon"),count:todo.filter(d=>chipOf(d)==="soon").length},
      {id:"overdue",label:t("chipOverdue"),count:todo.filter(d=>chipOf(d)==="overdue").length},{id:"allergy",label:t("chipAllergy"),count:todo.filter(d=>chipOf(d)==="stop").length},{id:"pharmacy",label:t("chipPharmacy"),count:todo.filter(phOf).length}]}/>
    {work.total>items.length&&<p className={css.small}>{t("moreDue")}</p>}
    {shown.length===0?<StateMessage kind="empty" message={t("noMatch")}/>:<div className={"list-rows-wrap "+listIn}><table className={listClass}>
     <caption className="visually-hidden">{t("title")}</caption>
     <thead><tr>{head("ward",t("colWardBed"))}{head("patient",t("colPatient"))}{head("medicine",t("colMedicine"))}<th scope="col">{t("colAmount")}</th>{head("due",t("colDue"))}{head("state",t("colState"))}<th scope="col">{t("colAction")}</th></tr></thead>
     <tbody>{shown.map(d=>{const c=chipOf(d),check=c==="soon"||c==="stop";
      return <tr key={d.doseId}>
       <td data-label={t("colWardBed")}><b className={css.n}><span className={css.dash} title={t("notSent")}>—</span></b></td>
       <td data-primary="" data-label={t("colPatient")}><b className={css.n}>{name(d.patientId)}</b><small className={css.small}><span title={t("notSent")}>—</span></small></td>
       <td data-label={t("colMedicine")}><b className={css.n}>{d.medicationDisplay??"—"}</b><small className={css.small}>{codeOf(d.route)||"—"}</small></td>
       <td data-label={t("colAmount")}>{d.doseValue?`${d.doseValue} ${codeOf(d.unit)}`:<span className={css.dash} title={t("notSent")}>—</span>}</td>
       <td data-label={t("colDue")}>{when(d.scheduledAt)}</td>
       <td data-label={t("colState")}>{stateOf(d.doseId,d.overdue)}</td>
       <td data-action="">{btn(check?t("check"):t("giveDose"),()=>start(d.patientId,d.doseId),{primary:!check,row:true})}</td>
      </tr>;})}</tbody>
    </table></div>}
   </>}
  </section>
  <PrintRow><button type="button" className={printButton} onClick={()=>registerSheet.print(t("printRegister"))} data-nurse-register-print=""><Printer aria-hidden="true"/>{t("printRegister")}</button></PrintRow>
  {registerSheet.sheet(t("printRegister"),<table><thead><tr><th scope="col">{t("colPatient")}</th><th scope="col">{t("colMedicine")}</th><th scope="col">{t("colAmount")}</th><th scope="col">{t("colDue")}</th><th scope="col">{t("colState")}</th></tr></thead>
   <tbody>{todo.map(d=><tr key={d.doseId}><td>{name(d.patientId)}</td><td>{d.medicationDisplay??"—"}</td><td>{d.doseValue?`${d.doseValue} ${codeOf(d.unit)}`:"—"}</td><td>{d.scheduledAt?showTime(d.scheduledAt):"—"}</td><td>{d.overdue?t("st_overdue"):t("st_due")}</td></tr>)}</tbody></table>)}
  {todo.length>0&&<ChartGrid data-m09-charts="">
   <ChartCard title={t("dosesToday")}><Ring rows={[[t("chipOverdue"),todo.filter(d=>chipOf(d)==="overdue").length],[t("chipDue"),todo.filter(d=>chipOf(d)==="due").length],[t("chipTooSoon"),todo.filter(d=>chipOf(d)==="soon").length]]} label={t("doses")} empty={t("noDue")}
    missing={[t("chipAllergy"),t("chipPharmacy")].map(label=>({label,words:notYet}))}/></ChartCard>
   <ChartCard title={t("dosesByTime")} sub={t("stillToGive")}><Cols rows={hours} label={t("dosesByTime")} empty={t("noDue")}/></ChartCard>
  </ChartGrid>}
  {/* Kept (not drawn): the witness confirms a dose another nurse checked from their own list. Hidden for staff who may not witness. */}
  {witnessQ.state!=="hidden"&&<section className={css.card} aria-labelledby="mr-wq">
   <h2 id="mr-wq" className={css.title}><UserCheck className={css.thIcon} aria-hidden="true"/>{t("wq")}</h2>
   {witnessQ.state==="loading"?<StateMessage kind="loading" message={t("loading")}/>:witnessQ.state==="failed"?<StateMessage kind="error" message={t("workFailed")} action={btn(t("retry"),()=>void loadWitnessQueue(),{icon:<RefreshCw aria-hidden="true"/>})}/>
   :witnessQ.items.length===0?<StateMessage kind="empty" message={t("noDue")}/>:<div className={"list-rows-wrap "+listIn}><table className={listClass}><caption className="visually-hidden">{t("wq")}</caption>
    <thead><tr><th scope="col">{t("colPatient")}</th><th scope="col">{t("colMedicine")}</th><th scope="col">{t("wqChecked")}</th><th scope="col">{t("wqValid")}</th><th scope="col">{t("colAction")}</th></tr></thead>
    <tbody>{witnessQ.items.map(w=><tr key={w.checkId}><td data-primary="" data-label={t("colPatient")}><b className={css.n}>{name(w.patientId)}</b></td><td data-label={t("colMedicine")}><b className={css.n}>{w.medicationDisplay??"—"}</b><small className={css.small}>{[w.doseValue&&`${w.doseValue} ${codeOf(w.unit)}`,codeOf(w.route)].filter(Boolean).join(" · ")}</small></td>
     <td data-label={t("wqChecked")}>{staffName(w.checkedBy)}</td><td data-label={t("wqValid")}>{showTime(w.validUntil,{part:"time"})}</td>
     <td data-action="">{btn(t("wqWitness"),()=>void witnessFromQueue(w),{primary:true,row:true,icon:<UserCheck aria-hidden="true"/>})}</td></tr>)}</tbody></table></div>}
  </section>}
  {toastLine}
 </Dw3Page>;
}
