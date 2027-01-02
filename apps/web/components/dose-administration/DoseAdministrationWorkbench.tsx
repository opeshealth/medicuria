"use client";
/** Giving medicines at the bedside (clinical area, M09-S01 to M09-S05). Calls the dose service through /api/dose-administration/proxy. A dose record is
 * only added to, never edited, and nothing clinical is filled in beforehand. */
import {DateInput} from "../ui/DateInput";
import {uuidV4} from "../../lib/uuid";
import {paperTable,printNurse} from "../nursing/NursePrintSheet";
import {Activity,AlertTriangle,ClipboardList,FileText,ChevronRight,ClipboardCheck,List,Pill,Play,Printer,RefreshCw,Save,ScanBarcode,Send,UserCheck} from "lucide-react";
import {refusedWith,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {isRefusalCode} from "../../lib/app-shell/module-status.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {CheckField,FacilityDateTimeInput,Field,FormActions,FormSection,PatientBanner,RequiredNote,StateMessage,TabList,facilityInputToIso,getFacilityZoneLabel,isoToFacilityInput,useConfirmDialog} from "../dashboards/kit";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {PatientPicker} from "../shared-pickers/pickers";
import {setEncounterContext} from "../encounters/encounter-context";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {handOff,takeContext} from "../../lib/dose-administration/task-context";
import {uuid} from "../../lib/clinical-bff";
import {useHospitalWords} from "../../lib/triage/use-hospital-words";
import {hospitalLabel} from "../../lib/triage/hospital-words";
import {medicationCall} from "../../lib/dose-administration/client";
import {routeUse} from "../../lib/dose-administration/route-use.mjs";
import {missingWords} from "./missing-details";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {DetailPanel} from "../ui/DetailPanel";
import {dict,errorText,type Lang,type Key} from "./dose-administration-i18n";
import styles from "../../app/workforce/referrals/referrals.module.css";
import marCss from "./mar.module.css";
import {ChartCard,ChartGrid,DRAWN_TEXT,DrawnHead,ListFoot,ListTools,PrintRow,SortHead,headAction,listIn,printButton,drawnStyles} from "../nursing/NursePage";
import {Cols,Ring,type ChartRow} from "../dashboards/nurse/NurseCharts";
import {facilityClock,facilityToday,facilityZone,showTime,useFacilityProfile} from "../../lib/facility-profile";

type Due={doseId:string;patientId:string;medicationDisplay:string|null;scheduledAt:string|null;overdue:boolean};
type Worklist={items:Due[];total:number;overdue:number};
/**
 * M09-S01..S05 [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]. Talks only to /api/dose-administration/proxy (503 module_not_authorized / cell_not_integrated until enabled and integrated).
 * Status is always words, never colour alone. Every clinical field starts EMPTY: there is no default dose, unit, route, time, reason or witness, and dose_id is picked from the order owner's list, never generated here.
 */
export type DoseAdministrationScreen="M09-S01"|"M09-S02"|"M09-S03"|"M09-S04"|"M09-S05";
type Dose={doseId:string;orderVersion:number;medication:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null;scheduledAt:string|null;status:string;late:boolean;record:{occurredAt:string;givenLate?:boolean;enteredInError?:boolean}|null};
type Mar={patientId:string;doses:Dose[];safety:{revision:number;complete:boolean;missingInputIds:string[];staleInputIds:string[]}};
type Hist={record:Record<string,unknown>;corrections:Record<string,unknown>[]};
/** The hospital's approved lists (W1-04): identity methods and reasons come only from the ACTIVE administration policy, with its reviewed wording. */
type PickLists={policyVersion:number;identityMethods:{code:string;manual:boolean}[];reasonCodes:Record<"OMITTED"|"REFUSED"|"HELD"|"LATE"|"CORRECTION",string[]>;escalationRequiredOutcomes:string[];correctionWitnessRequired:boolean;downtimeProcedureConfigured:boolean;/** Hospital settings: the places on the body offered, and whether batch and expiry must be written. */administrationSites?:{system:string;code:string;en:string;fr:string;uses:("VEIN"|"INJECTION")[]}[];batchAndExpiryRequired?:boolean;labels:Record<string,{en?:string;fr?:string}>};
type WitnessRequest={checkId:string;doseId:string;patientId:string;orderVersion:number;checkedBy:string;checkedAt:string;validUntil:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null;scheduledAt:string|null;orderDescribed:boolean};
type CheckWitness={checkId:string;doseId:string;witnessRequired:boolean;validUntil:string;expired:boolean;attestation:{attestationId:string;witnessId:string;attestedAt:string}|null};
type CorrectionWitness={attestationId:string;witnessId:string;attestedAt:string};
const HEADING:Record<DoseAdministrationScreen,Key>={"M09-S01":"s01","M09-S02":"s02","M09-S03":"s03","M09-S04":"s04","M09-S05":"s05"};
const MAR_SLOTS=[{id:"00",label:"00:00–05:59",en:"Night",fr:"Nuit",from:0,to:5},{id:"06",label:"06:00–11:59",en:"Morning",fr:"Matin",from:6,to:11},{id:"12",label:"12:00–17:59",en:"Afternoon",fr:"Après-midi",from:12,to:17},{id:"18",label:"18:00–23:59",en:"Evening",fr:"Soir",from:18,to:23}] as const;
const EMPTY={patient:"",dose:"",orderVersion:"",safetyRev:"",identityMethod:"",scanRef:"",scanReason:"",medSystem:"",medCode:"",doseValue:"",unitSystem:"",unitCode:"",routeSystem:"",routeCode:"",siteSystem:"",siteCode:"",checkId:"",attestationId:"",occurredAt:"",entryMode:"",lateReason:"",downtimeRef:"",outcome:"",reasonCode:"",escalationRef:"",reviewAt:"",kind:"",purpose:"",alreadyGiven:"",batch:"",expiry:"",notKnown:"",notKnownWhy:""};
type Form=typeof EMPTY;
const clean=(o:Record<string,unknown>)=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==""&&v!==undefined&&v!==null));
const newCommand=()=>uuidV4().toLowerCase();
/** A facility-local date-time from the control, converted to the UTC instant the contract takes. */
const instant=(v:string)=>{if(!v)return "";return facilityInputToIso(v,facilityZone()??undefined)||v;};
const num=(s:string)=>/^[1-9][0-9]*$/.test(s)?Number(s):NaN;
function codedOf(system:string,code:string){return system.trim()||code.trim()?{system:system.trim(),code:code.trim()}:undefined;}

function Text({id,text,value,set,lang,required,type,numeric,hint}:{id:string;text:string;value:string;set:(v:string)=>void;lang:Lang;required?:boolean;type?:string;numeric?:boolean;hint?:string}){
 if(type==="datetime-local")return <Field label={text} lang={lang} required={required} hint={hint}><FacilityDateTimeInput id={id} lang={lang} required={required} step={1} value={value} onChange={set}/></Field>;
 return <Field label={text} lang={lang} required={required} hint={hint}><DateInput id={id} type={type??"text"} inputMode={numeric?"decimal":undefined} value={value} spellCheck={false} autoComplete="off" onChange={e=>set(e.target.value)}/></Field>;
}
function Choice({id,text,value,set,options,render,empty,lang,required}:{id:string;text:string;value:string;set:(v:string)=>void;options:readonly string[];render:(v:string)=>string;empty:string;lang:Lang;required?:boolean}){
 return <Field label={text} lang={lang} required={required}><select id={id} value={value} onChange={e=>set(e.target.value)}><option value="">{empty}</option>{options.map(o=><option key={o} value={o}>{render(o)}</option>)}</select></Field>;
}
/** One form: validation stays in the submit handler and on the server, so the browser's own bubbles are off. */
function Form({onSubmit,lang,children}:{onSubmit:()=>void;lang:Lang;children:ReactNode}){
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();onSubmit();}}><RequiredNote lang={lang}/>{children}</form>;
}

export function DoseAdministrationWorkbench({screen}:{screen:DoseAdministrationScreen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=useCallback((k:Key)=>dict[lang][k],[lang]);
 const {ask,dialog}=useConfirmDialog(lang);
 const ownReasons=useHospitalWords("scanReasons");   // the hospital's own reasons after the standard ones
 const [f,setF]=useState<Form>(EMPTY);const up=(k:keyof Form)=>(v:string)=>setF(x=>({...x,[k]:v}));
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState(""),[refusal,setRefusal]=useState("");
 const [mar,setMar]=useState<Mar|null>(null),[hist,setHist]=useState<Hist|null>(null),[witnessInfo,setWitnessInfo]=useState<boolean|null>(null);
 const [marView,setMarView]=useState<"grid"|"table">("grid");
 const [marStatusFilter,setMarStatusFilter]=useState<"all"|"due"|"overdue"|"given"|"held">("all");
 const staff=useStaffDirectory();
 /** Staff are shown by name; an account that cannot be matched is never shown as an identifier. */
 const staffName=(ref:unknown)=>staff.find(typeof ref==="string"?ref:null)?.displayName??t("staffUnknown");
 const [bcmaWristband,setBcmaWristband]=useState(""),[bcmaMedCode,setBcmaMedCode]=useState("");
 const [encounterId,setEncounterId]=useState("");
 const [changingPatient,setChangingPatient]=useState(false);
 const [marOpen,setMarOpen]=useState(false);
 useEffect(()=>{if(!uuid.test(f.patient))setMarOpen(false);},[f.patient]);
 const [workQuery,setWorkQuery]=useState(""),[workChip,setWorkChip]=useState<"all"|"due"|"overdue">("all");
 const [workSort,setWorkSort]=useState<{key:"patient"|"medicine"|"due"|"state";dir:1|-1}>({key:"due",dir:1});
 const changeLang=(l:Lang)=>{setLang(l);};
 const [work,setWork]=useState<Worklist|null>(null),[workFail,setWorkFail]=useState<{status:number;code:string}|null>(null),[reading,setReading]=useState(false),[workStale,setWorkStale]=useState(false);
 const [marFail,setMarFail]=useState<{status:number;code:string}|null>(null);
 const [pick,setPick]=useState<{state:"loading"|"ok"|"failed"|"unconfigured";data:PickLists|null;code:string}>({state:"loading",data:null,code:""});
 const [witnessQ,setWitnessQ]=useState<{state:"loading"|"ok"|"failed"|"hidden";items:WitnessRequest[];more:boolean}>({state:"loading",items:[],more:false});
 const [checkW,setCheckW]=useState<{state:"idle"|"loading"|"ok"|"failed";data:CheckWitness|null}>({state:"idle",data:null});
 const [corrW,setCorrW]=useState<{state:"idle"|"loading"|"ok"|"failed";items:CorrectionWitness[]}>({state:"idle",items:[]});
 const name=usePatientNames([...(work?.items??[]).map(d=>d.patientId),...witnessQ.items.map(w=>w.patientId),mar?.patientId,f.patient]);
 // A command id survives a lost response, so a retry replays instead of recording twice.
 const pending=useRef<Record<string,string>>({});
 const fail=(code:string)=>{setNotice("");if(isRefusalCode(code)){setRefusal(code);return;}setError(refusedWith(t("denied"),code,errorText(lang,code)));};
 const invalid=()=>{setNotice("");setError(t("invalid"));};
 /** Sends one command about a dose. Its command id is kept until a definite answer, so a retry never records a dose twice. */
 async function send(verb:string,subject:string,body:Record<string,unknown>,ifMatch?:number,then?:(d:Record<string,unknown>)=>void){
  if(!uuid.test(subject))return invalid();
  setBusy(true);setError("");setNotice("");
  const key=JSON.stringify([verb,subject,body,ifMatch]);const commandId=pending.current[key]??(pending.current[key]=newCommand());
  const r=await medicationCall<Record<string,unknown>>("POST",verb+"/"+subject.toLowerCase(),{body:{commandId,...clean(body)},ifMatch});
  if(r.status>0&&r.status<500&&r.status!==401)delete pending.current[key];
  setBusy(false);
  if(r.ok){setNotice(t("ok"));if(typeof window!=="undefined")void import("../../lib/billing-and-cashier/queue-events").then(m=>m.announceQueueChanged());then?.(r.data);}else fail(r.error);
 }
 // A slow answer for the previous patient is cancelled and, if it still arrives, ignored: only the chart of the patient now selected is shown.
 const marEpoch=useRef(0),marAbort=useRef<AbortController|null>(null);
 async function loadMar(patient=f.patient){
  marAbort.current?.abort();marAbort.current=null;const ticket=++marEpoch.current;
  if(!uuid.test(patient)){setMar(null);return invalid();}
  const target=patient.toLowerCase(),controller=new AbortController();marAbort.current=controller;
  setMar(m=>m&&m.patientId.toLowerCase()===target?m:null);setBusy(true);setError("");setMarFail(null);
  const r=await medicationCall<Mar>("GET","mar/"+target,{signal:controller.signal});
  if(ticket!==marEpoch.current)return;
  marAbort.current=null;setBusy(false);
  if(r.ok&&String(r.data.patientId??"").toLowerCase()===target)setMar({...r.data,doses:r.data.doses.map(d=>d.record?.enteredInError?{...d,status:"ENTERED_IN_ERROR"}:d)});   // an entry taken back is not counted or shown as given
  else if(r.ok){setMar(null);setMarFail({status:503,code:"invalid_response"});fail("invalid_response");}
  else{setMar(null);setMarFail({status:r.status,code:r.error});fail(r.error);}
 }
 useEffect(()=>()=>{marEpoch.current++;marAbort.current?.abort();},[]);
 /** A failed first read is an error with "Try again"; a failed refresh keeps the doses on screen and says they may be out of date. Never shown as "nothing due". */
 async function loadWork(quiet=false){
  if(!quiet){setReading(true);setWorkFail(null);}
  const r=await medicationCall<Worklist>("GET","worklist");
  setReading(false);
  if(r.ok&&Array.isArray(r.data.items)){setWork(r.data);setWorkFail(null);setWorkStale(false);}
  else if(!r.ok&&isRefusalCode(r.error)){setWork(null);setRefusal(r.error);}
  else if(quiet&&work)setWorkStale(true);
  else{setWork(null);setWorkFail(r.ok?{status:503,code:"unavailable"}:{status:r.status,code:r.error});}
 }
 useAutoRefresh(()=>loadWork(true),screen==="M09-S01"&&!busy&&!refusal);
 useAutoRefresh(()=>loadWitnessQueue(true),(screen==="M09-S01"||screen==="M09-S02")&&!busy&&!refusal&&witnessQ.state!=="hidden");
 /** The patient and dose chosen now: a slow answer about the ones before is dropped. */
 const now=useRef({patient:f.patient,dose:f.dose,checkId:f.checkId});now.current={patient:f.patient,dose:f.dose,checkId:f.checkId};
 async function loadHistory(dose=f.dose){
  if(!uuid.test(dose))return invalid();
  setBusy(true);setError("");
  const r=await medicationCall<Hist>("GET","history/"+dose.toLowerCase());
  setBusy(false);if(now.current.dose!==dose)return;
  if(r.ok)setHist(r.data);else{setHist(null);fail(r.error);}
 }
 async function loadPick(){
  setPick(p=>({...p,state:"loading"}));
  const r=await medicationCall<PickLists>("GET","pickLists");
  if(r.ok&&Array.isArray(r.data.identityMethods))setPick({state:"ok",data:r.data,code:""});
  else if(!r.ok&&r.error==="policy_unconfigured")setPick({state:"unconfigured",data:null,code:r.error});
  else setPick({state:"failed",data:null,code:r.ok?"unavailable":r.error});
 }
 /** W1-01: doses another nurse has checked and that need a second person. The witness picks one; no identifier is typed. Hidden for staff who may not witness. */
 async function loadWitnessQueue(quiet=false){
  if(!quiet)setWitnessQ(q=>({...q,state:q.state==="ok"?"ok":"loading"}));
  const r=await medicationCall<{items:WitnessRequest[];more:boolean}>("GET","witnessRequests");
  if(r.ok&&Array.isArray(r.data.items))setWitnessQ({state:"ok",items:r.data.items,more:r.data.more===true});
  else if(!r.ok&&(r.status===403||isRefusalCode(r.error)))setWitnessQ({state:"hidden",items:[],more:false});
  else if(!quiet)setWitnessQ({state:"failed",items:[],more:false});
 }
 /** The checking nurse's own check: is a witness still needed, and who attested it. The attestation is handed over without anyone typing it. */
 async function loadCheckWitness(check=f.checkId){
  if(!uuid.test(check)){setCheckW({state:"idle",data:null});return;}
  setCheckW(c=>({...c,state:"loading"}));
  const r=await medicationCall<CheckWitness>("GET","checkWitness/"+check.toLowerCase());
  if(now.current.checkId!==check)return;
  if(r.ok){setCheckW({state:"ok",data:r.data});const att=r.data.attestation?.attestationId;if(att)setF(x=>x.checkId.toLowerCase()===check.toLowerCase()?{...x,attestationId:att}:x);}
  else setCheckW({state:"failed",data:null});
 }
 async function loadCorrectionWitnesses(dose=f.dose){
  if(!uuid.test(dose)){setCorrW({state:"idle",items:[]});return;}
  setCorrW(c=>({...c,state:"loading"}));
  const r=await medicationCall<{items:CorrectionWitness[]}>("GET","correctionWitnesses/"+dose.toLowerCase());
  if(now.current.dose!==dose)return;
  if(r.ok&&Array.isArray(r.data.items))setCorrW({state:"ok",items:r.data.items});else setCorrW({state:"failed",items:[]});
 }
 /** Another patient or dose: nothing entered for the previous one travels with the new one. */
 const choosePatient=(patient:string)=>{if(patient)setChangingPatient(false);if(!patient){marEpoch.current++;marAbort.current?.abort();setBusy(false);}if(patient.toLowerCase()!==f.patient.toLowerCase())setEncounterId("");setF({...EMPTY,patient});setMar(null);setMarFail(null);setHist(null);setWitnessInfo(null);setCheckW({state:"idle",data:null});setCorrW({state:"idle",items:[]});setNotice("");setError("");if(patient)void loadMar(patient);};
 const splitCoded=(v:string|null|undefined):[string,string]=>v&&v.includes(" | ")?[v.slice(0,v.indexOf(" | ")),v.slice(v.indexOf(" | ")+3)]:["",v??""];
 const chooseDose=(doseId:string)=>{const d=mar?.doses.find(x=>x.doseId===doseId);const [ms,mc]=splitCoded(d?.medication);const [us,uc]=splitCoded(d?.unit);const [rs,rc]=splitCoded(d?.route);setF(x=>({...EMPTY,patient:x.patient,dose:doseId,orderVersion:d?String(d.orderVersion):"",medSystem:ms,medCode:mc,doseValue:d?.doseValue??"",unitSystem:us,unitCode:uc,routeSystem:rs,routeCode:rc}));setHist(null);setWitnessInfo(null);setCheckW({state:"idle",data:null});setCorrW({state:"idle",items:[]});};
 const carry=()=>{handOff({patient:f.patient,dose:f.dose,orderVersion:f.orderVersion,checkId:f.checkId,safetyRev:f.safetyRev});if(f.patient&&encounterId)setEncounterContext({patient:f.patient,encounter:encounterId});else if(f.patient)setPatientHandoff(f.patient);};
 useEffect(()=>{
  // The M09 task hand-over (dose, check) wins; otherwise the shared in-memory patient hand-over, which also honours and cleans an older address.
  const taskCtx=takeContext();
  const handed=takeActivePatient(taskCtx?.patient?{patient:taskCtx.patient}:undefined);
  const pat=handed?.patient||undefined;
  const enc=handed?.encounter||"";
  if(enc)setEncounterId(enc);
  if(pat){setF(x=>({...x,patient:pat,dose:taskCtx?.dose??"",orderVersion:taskCtx?.orderVersion??"",checkId:taskCtx?.checkId??"",safetyRev:taskCtx?.safetyRev??""}));void loadMar(pat);}
  if(screen==="M09-S01")void loadWork();
  void loadPick();
  if(screen==="M09-S01"||screen==="M09-S02")void loadWitnessQueue();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 useEffect(()=>{
  if(!mar||!f.dose||f.medCode)return;
  const d=mar.doses.find(x=>x.doseId===f.dose);
  if(!d)return;
  const [ms,mc]=splitCoded(d.medication);const [us,uc]=splitCoded(d.unit);const [rs,rc]=splitCoded(d.route);
  setF(x=>x.dose===d.doseId&&!x.medCode?{...x,orderVersion:x.orderVersion||String(d.orderVersion),medSystem:ms,medCode:mc,doseValue:x.doseValue||d.doseValue||"",unitSystem:us,unitCode:uc,routeSystem:rs,routeCode:rc}:x);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[mar,f.dose]);
 // The recording screen reads the witness status of the check handed over from the bedside verification.
 useEffect(()=>{if((screen==="M09-S03"||screen==="M09-S02")&&uuid.test(f.checkId))void loadCheckWitness(f.checkId);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[screen,f.checkId]);
 useEffect(()=>{if(screen==="M09-S05"&&uuid.test(f.dose))void loadCorrectionWitnesses(f.dose);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[screen,f.dose]);
 // The correction screen reads the record of the chosen dose itself; no "Load" click.
 useEffect(()=>{if(screen==="M09-S05"&&uuid.test(f.dose))void loadHistory(f.dose);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[screen,f.dose]);
 // Arriving straight from the check: the time of giving is now and the entry is made at once, both changeable. A late dose leaves the kind of entry to the nurse.
 const justChecked=useRef(false);
 useEffect(()=>{
  if(screen!=="M09-S03"||justChecked.current||!mar||!uuid.test(f.checkId)||new URLSearchParams(fullAddress().search).get("now")!=="1")return;
  const d=mar.doses.find(x=>x.doseId===f.dose);if(!d)return;
  justChecked.current=true;
  setF(x=>({...x,occurredAt:x.occurredAt||isoToFacilityInput(new Date(),facilityZone()??undefined),entryMode:x.entryMode||(d.late?"":"REALTIME")}));
 },[screen,mar,f.dose,f.checkId]);
 const given=()=>({medication:codedOf(f.medSystem,f.medCode),doseValue:f.doseValue.trim(),unit:codedOf(f.unitSystem,f.unitCode),route:codedOf(f.routeSystem,f.routeCode)});
 const ident=()=>({doseId:f.dose.toLowerCase(),patientId:f.patient.toLowerCase()});
 const confirmChecks=()=>{const v=num(f.orderVersion);if(!v)return invalid();void send("check",f.dose,{...ident(),orderVersion:v,identityMethod:f.identityMethod.trim(),scanRef:f.scanRef.trim(),scanUnavailableReason:f.scanReason,...given(),...(f.occurredAt?{givenAt:instant(f.occurredAt),...(f.alreadyGiven?{alreadyGiven:true}:{})}:{})},undefined,d=>{if(now.current.dose!==f.dose||now.current.patient!==f.patient)return;setF(x=>({...x,checkId:String(d.checkId),safetyRev:String(d.safetyRevision)}));setWitnessInfo(d.witnessRequired===true);
  // Nothing left to do here when no second person is needed and the dose is given now: the recording page opens with this check. Every rule of that page
  // and its question before saving stay. A dose already given, or one that needs a witness, stays on this page as before.
  if(d.witnessRequired===false&&!f.occurredAt){handOff({patient:f.patient,dose:f.dose,orderVersion:f.orderVersion,checkId:String(d.checkId),safetyRev:String(d.safetyRevision)});
   if(encounterId)setEncounterContext({patient:f.patient,encounter:encounterId});else setPatientHandoff(f.patient);
   window.location.assign(screenPath("M09-S03")+"?now=1");}});};
 /** The witness picks a dose from the list; the server refuses if the witness is the person who did the check. */
 const witnessDose=async(w:WitnessRequest)=>{
  const ok=await ask({title:t("witnessThis"),message:`${name(w.patientId)} · ${w.medicationDisplay??t("dose")} · ${t("colCheckedBy")} ${staffName(w.checkedBy)}. ${t("witnessConfirm")}`,confirmLabel:t("attest"),tone:"primary"});
  if(!ok)return;
  void send("witness",w.doseId,{doseId:w.doseId.toLowerCase(),patientId:w.patientId.toLowerCase(),purpose:"ADMINISTRATION",checkId:w.checkId.toLowerCase()},undefined,()=>{setNotice(t("attestDone"));void loadWitnessQueue(true);});
 };
 const witnessCorrection=async()=>{
  if(!uuid.test(f.dose))return invalid();
  const ok=await ask({title:t("witnessCorrection"),message:`${name(f.patient)} · ${selected?.medicationDisplay??t("dose")}`,confirmLabel:t("attest"),tone:"primary"});
  if(!ok)return;
  void send("witness",f.dose,{...ident(),purpose:"CORRECTION"},undefined,()=>setNotice(t("attestDone")));
 };
 const record=async()=>{
  const v=num(f.orderVersion),r=num(f.safetyRev);if(!v||!r||!f.entryMode||!uuid.test(f.checkId))return invalid();
  // The hospital decides whether batch and expiry must be written; what is written must be readable and not past.
  const lot=f.batch.trim(),typed=f.expiry.trim(),m=/^(0[1-9]|1[0-2])\/(20\d\d)$/.exec(typed),expiry=m?m[2]+"-"+m[1]:"";
  // "Not known" with its reason: the dose is recorded and the ward manager sees what is missing.
  const unknown=!!f.notKnown,why=f.notKnownWhy.trim();
  if(unknown&&why.length<3){setNotice("");setError(t("notKnownMissing"));return;}
  if((!unknown&&batchAsked&&!lot)||(!expiry&&((!unknown&&batchAsked)||typed))){setNotice("");setError(t("batchMissing"));return;}
  if(expiry&&expiry<facilityToday().slice(0,7)){setNotice("");setError(t("packExpired"));return;}
  // A drip or an injection names its place when the hospital's list has one for it; the service refuses it otherwise.
  const use=routeUse(f.routeCode);
  if(!unknown&&!f.siteCode.trim()&&(use==="VEIN"||use==="INJECTION")&&sites.some(x=>x.uses.includes(use))){setNotice("");setError(t("e_site_required"));return;}
  const medLabel=selected?.medicationDisplay??f.medCode;
  const ok=await ask({title:t("record"),message:`${name(f.patient)} · ${medLabel} · ${f.doseValue} ${f.unitCode} (${f.routeCode})`,confirmLabel:t("record"),tone:"primary"});
  if(!ok)return;
  void send("administer",f.dose,{...ident(),orderVersion:v,safetyRevision:r,checkId:f.checkId.trim(),...given(),site:codedOf(f.siteSystem,f.siteCode),occurredAt:instant(f.occurredAt),entryMode:f.entryMode,lateReasonCode:f.lateReason.trim(),downtimeRef:f.downtimeRef.trim(),witnessAttestationId:f.attestationId.trim(),...(lot?{batchNumber:lot}:{}),...(expiry?{productExpiry:expiry}:{}),detailsAsked:true,...(unknown?{notKnownReason:why}:{})});
 };
 const recordOutcome=async()=>{
  const v=num(f.orderVersion);if(!v||!f.outcome)return invalid();
  const medLabel=selected?.medicationDisplay??t("dose");
  const ok=await ask({title:t("recordOutcome"),message:`${name(f.patient)} · ${medLabel} — ${t(("outcome_"+f.outcome) as Key)}`,confirmLabel:t("recordOutcome"),tone:"danger"});
  if(!ok)return;
  void send("outcome",f.dose,{...ident(),orderVersion:v,outcome:f.outcome,reasonCode:f.reasonCode.trim(),occurredAt:instant(f.occurredAt),escalationRef:f.escalationRef.trim(),reviewAt:instant(f.reviewAt)});
 };
 // The correction sequence is the one in the history on screen (If-Match): the server refuses if someone corrected the record since. Only an amendment carries values.
 const correct=async()=>{
  if(!hist||String(hist.record.doseId??"").toLowerCase()!==f.dose.toLowerCase()||!f.kind)return invalid();
  const seen=Number(hist.corrections.at(-1)?.correctionSeq??0);
  const ok=await ask({title:t("submitCorrection"),message:`${name(f.patient)} · ${t(("kind_"+f.kind) as Key)} — ${pickText(f.reasonCode.trim())}`,confirmLabel:t("submitCorrection"),tone:"danger"});
  if(!ok)return;
  void send("correct",f.dose,{kind:f.kind,reasonCode:f.reasonCode.trim(),...(f.kind==="AMEND"?{doseValue:f.doseValue.trim(),unit:codedOf(f.unitSystem,f.unitCode),route:codedOf(f.routeSystem,f.routeCode),site:codedOf(f.siteSystem,f.siteCode),occurredAt:instant(f.occurredAt)}:{}),witnessAttestationId:f.attestationId.trim()},seen,()=>void loadHistory());
 };
 const statusText=(s:string)=>(dict[lang] as Record<string,string>)["st_"+s]??s;
 const tzHint=getFacilityZoneLabel(lang);
 const txt=(id:string,k:Key,field:keyof Form,extra?:{required?:boolean;type?:string;numeric?:boolean})=><Text id={id} text={t(k)} value={f[field]} set={up(field)} lang={lang} hint={extra?.type==="datetime-local"?tzHint:undefined} {...extra}/>;
 const when=(v:unknown)=>typeof v==="string"&&v?showTime(v):"-";
 /** The service sends a coded value as "system | code"; staff read the code, never the coding system address. */
 const codeOf=(v:string|null|undefined)=>v?(v.includes(" | ")?v.slice(v.lastIndexOf(" | ")+3):v):"";
 const doseLabel=(d:Dose)=>[d.medicationDisplay??d.medication,d.doseValue&&d.doseValue+" "+codeOf(d.unit),codeOf(d.route),d.scheduledAt&&showTime(d.scheduledAt),statusText(d.status)].filter(Boolean).join(" · ");
 const selected=mar?.doses.find(d=>d.doseId===f.dose);
 const nowHour=Number(facilityClock(Date.now()).slice(0,2)||new Date().getHours());
 const activeMarSlot=MAR_SLOTS.find(sl=>nowHour>=sl.from&&nowHour<=sl.to)?.id??"06";
 const filteredMarDoses=(mar?.doses??[]).filter(d=>{
  if(marStatusFilter==="due")return d.status==="DUE"||d.status==="CHECKED";
  if(marStatusFilter==="overdue")return d.late;
  if(marStatusFilter==="given")return d.status==="ADMINISTERED";
  if(marStatusFilter==="held")return d.status==="HELD"||d.status==="REFUSED"||d.status==="OMITTED";
  return true;
 });
 const marByMed=filteredMarDoses.reduce<Record<string,Dose[]>>((acc,d)=>{const key=d.medicationDisplay??codeOf(d.medication);(acc[key]??=[]).push(d);return acc;},{});
 const slotOf=(iso:string|null)=>{if(!iso)return "06";const dt=new Date(iso);const h=Number.isNaN(dt.getTime())?8:dt.getHours();return MAR_SLOTS.find(sl=>h>=sl.from&&h<=sl.to)?.id??"06";};
 const applyBcmaScan=()=>{
  const wb=bcmaWristband.trim(),mc=bcmaMedCode.trim();
  if(!wb&&!mc)return;
  const parts=selected?.medication?.includes(" | ")?selected.medication.split(" | "):null;
  // The identity method comes from the hospital's approved list: used directly only when the policy approves exactly one scanning method, else the nurse picks it.
  const scanMethods=(pick.data?.identityMethods??[]).filter(m=>!m.manual).map(m=>m.code);
  setF(x=>({...x,identityMethod:scanMethods.length===1?scanMethods[0]:scanMethods.includes(x.identityMethod)?x.identityMethod:"",scanReason:"",scanRef:[wb,mc].filter(Boolean).join("/"),...(mc&&!x.medCode?{medCode:mc,medSystem:x.medSystem||parts?.[0]||"LOCAL"}:{})}));
  setNotice(t("scanApplied"));
 };
 const pickText=(code:string)=>pick.data?.labels?.[code]?.[lang]??stateLabel(code,lang);
 const retryPick=<button className="button button-secondary" type="button" onClick={()=>void loadPick()}><RefreshCw aria-hidden="true"/>{t("retry")}</button>;
 /** A governed list as a select; while it loads, fails or is not approved the screen says so (with "Try again"), never a free-text box. */
 const governed=(id:string,k:Key,field:keyof Form,options:string[]|undefined,required=true,onPick?:(v:string)=>void)=>pick.state==="ok"&&options
  ?<Choice id={id} text={t(k)} value={f[field]} set={onPick??up(field)} options={options} render={pickText} empty={t("select")} lang={lang} required={required}/>
  :<div className="field"><p>{t(k)}</p>{pick.state==="loading"?<StateMessage kind="loading" message={t("loading")}/>:pick.state==="unconfigured"?<StateMessage kind="unavailable" message={t("pickUnconfigured")}/>:<StateMessage kind="error" message={t("pickFailed")} action={retryPick}/>}</div>;
 const manualMethod=(code:string)=>pick.data?.identityMethods.find(m=>m.code===code)?.manual===true;
 const witnessQueue=witnessQ.state==="hidden"?null:<section className={styles.panel} aria-labelledby="m09-wq"><h2 id="m09-wq">{t("witnessQueue")}</h2>
  {witnessQ.state==="loading"?<StateMessage kind="loading" message={t("loading")}/>
  :witnessQ.state==="failed"?<StateMessage kind="error" message={t("witnessQueueFailed")} action={<button className="button button-secondary" type="button" onClick={()=>void loadWitnessQueue()}><RefreshCw aria-hidden="true"/>{t("retry")}</button>}/>
  :witnessQ.items.length===0?<StateMessage kind="empty" message={t("witnessQueueEmpty")}/>
  :<>{witnessQ.more&&<p className={styles.muted}>{t("witnessMore")}</p>}<div className={styles.tableWrap}><table className={styles.table}><caption className={styles.muted}>{t("witnessQueue")}</caption>
   <thead><tr><th scope="col">{t("patient")}</th><th scope="col">{t("colMedication")}</th><th scope="col">{t("colCheckedBy")}</th><th scope="col">{t("colValidUntil")}</th><th scope="col">{t("colMarkers")}</th></tr></thead>
   <tbody>{witnessQ.items.map(w=><tr key={w.checkId}><td>{name(w.patientId)}</td><td>{[w.medicationDisplay,w.doseValue&&w.doseValue+" "+codeOf(w.unit),codeOf(w.route)].filter(Boolean).join(" · ")||"-"}</td><td>{staffName(w.checkedBy)}</td><td>{when(w.validUntil)}</td>
    <td><button className="button" type="button" disabled={busy} onClick={()=>void witnessDose(w)}><UserCheck aria-hidden="true"/>{t("witnessThis")}</button></td></tr>)}</tbody></table></div></>}
 </section>;
 /** The checking nurse sees whether the second person has attested; the attestation travels with the recording automatically. */
 const witnessStatus=f.checkId&&checkW.state!=="idle"?<div className="field-wide">{checkW.state==="loading"?<StateMessage kind="loading" message={t("loading")}/>
  :checkW.state==="failed"||!checkW.data?<StateMessage kind="error" message={t("witnessStatusFailed")} action={<button className="button button-secondary" type="button" onClick={()=>void loadCheckWitness()}><RefreshCw aria-hidden="true"/>{t("retry")}</button>}/>
  :checkW.data.expired?<StateMessage kind="unavailable" message={t("witnessExpired")}/>
  :!checkW.data.witnessRequired?<p role="status">{t("witnessNotNeeded")}</p>
  :checkW.data.attestation?<p role="status">{t("witnessGot")}: {staffName(checkW.data.attestation.witnessId)} · <time dateTime={checkW.data.attestation.attestedAt}>{when(checkW.data.attestation.attestedAt)}</time></p>
  :<StateMessage kind="unavailable" message={t("witnessWaiting")} action={<button className="button button-secondary" type="button" onClick={()=>void loadCheckWitness()}><RefreshCw aria-hidden="true"/>{t("checkAgain")}</button>}/>}</div>:null;
 /** A patient already chosen is shown in the banner, not asked for again; "Change patient" opens the search. */
 const patientChoice=uuid.test(f.patient)&&!changingPatient
  ?<button className="button button-secondary" type="button" disabled={busy} onClick={()=>setChangingPatient(true)}><RefreshCw aria-hidden="true"/>{t("changePatient")}</button>
  :<fieldset className={marCss.bare} disabled={busy}><PatientPicker id="m09-pat" value={f.patient} onChange={id=>{if(id)setChangingPatient(false);choosePatient(id);}} lang={lang} label={t("patient")}/></fieldset>;
 const picker=<FormSection legend={t("whoWhich")} columns={2}>
  <div className="field-wide">{patientChoice}</div>
  <Field label={t("dose")} lang={lang} required wide hint={!f.patient?t("pickPatient"):mar&&!mar.doses.length?t("noDoses"):undefined}>
   <select id="m09-dose" value={f.dose} onChange={e=>chooseDose(e.target.value)}><option value="">{t("select")}</option>{f.dose&&!selected&&<option value={f.dose}>{t("doseChosen")}</option>}{(mar?.doses??[]).map(d=><option key={d.doseId} value={d.doseId}>{doseLabel(d)}</option>)}</select></Field>
  {f.patient&&!mar&&<div className="field-wide">{busy||!marFail?<StateMessage kind="loading" message={t("loading")}/>:<StateMessage kind="error" message={t("marFailed")} action={<button className="button button-secondary" type="button" onClick={()=>void loadMar()}><RefreshCw aria-hidden="true"/>{t("retry")}</button>}/>}</div>}
  {selected&&<p className="form-note field-wide">{t("orderSays")}: {doseLabel(selected)}</p>}
 </FormSection>;
 const givenFields=<FormSection legend={t("givenLegend")} columns={2} note={t("codedHint")}>
  {txt("m09-ms","medSystem","medSystem",{required:true})}{txt("m09-mc","medCode","medCode",{required:true})}
  <div className="field-wide">{txt("m09-dv","doseValue","doseValue",{required:true,numeric:true})}</div>
  {txt("m09-us","unitSystem","unitSystem",{required:true})}{txt("m09-uc","unitCode","unitCode",{required:true})}
  {txt("m09-rs","routeSystem","routeSystem",{required:true})}{txt("m09-rc","routeCode","routeCode",{required:true})}
 </FormSection>;
 // The hospital's own list of places on the body (its administration policy) is offered by name; without a list the codes are typed, as before.
 const sites=pick.data?.administrationSites??[],siteName=(code:string)=>sites.find(x=>x.code===code)?.[lang]??code;
 const siteFields=sites.length?<Choice id="m09-sc" text={t("sitePlace")} value={f.siteCode} set={v=>setF(x=>({...x,siteCode:v,siteSystem:sites.find(y=>y.code===v)?.system??""}))} options={sites.map(x=>x.code)} render={siteName} empty={t("select")} lang={lang}/>
  :<>{txt("m09-ss","siteSystem","siteSystem")}{txt("m09-sc","siteCode","siteCode")}</>;
 /** Asked as in the medication round: required unless the hospital switched it off (rule medication.dose_batch_and_expiry). */
 const batchAsked=pick.data?.batchAndExpiryRequired!==false;
 const packFields=<>{txt("m09-lot","batch","batch",{required:batchAsked&&!f.notKnown})}{txt("m09-exp","expiry","expiry",{required:batchAsked&&!f.notKnown})}</>;
 /** A dose given is never impossible to record: what is not known is said so, with a short reason. */
 const notKnownFields=(batchAsked||sites.length>0)?<><CheckField id="m09-nk" lang={lang} label={t("notKnown")} checked={!!f.notKnown} onChange={v=>setF(x=>({...x,notKnown:v?"yes":""}))}/>{f.notKnown&&txt("m09-nkr","notKnownWhy","notKnownWhy",{required:true})}</>:null;
 const allergyStatus=usePatientAllergyStatus(f.patient,lang);
 /** The drawn "Start with the most urgent": the first late dose, otherwise the first due one, in the order the service lists them. */
 const urgentDose=(work?.items??[]).find(d=>d.overdue)??work?.items[0]??null;
 /** Drawn "Doses by time due": due doses per hour of the hospital day, in the service's order. */
 const doseHours=Object.values((work?.items??[]).reduce<Record<string,{at:number;label:string;n:number}>>((m,d)=>{const at=d.scheduledAt?Date.parse(d.scheduledAt):NaN;
  const k=Number.isFinite(at)?String(Math.floor(at/60000)):"~";m[k]??={at:Number.isFinite(at)?at:Infinity,label:Number.isFinite(at)?showTime(d.scheduledAt as string,{part:"time"}):t("whenNeeded"),n:0};m[k].n++;return m;},{}))
  .sort((a,b)=>a.at-b.at).map(c=>[c.label,c.n] as ChartRow);
 const filteredWork=(work?.items??[]).filter(d=>{
  if(workChip==="overdue"&&!d.overdue)return false;
  if(workChip==="due"&&d.overdue)return false;
  const q=workQuery.trim().toLowerCase();
  if(!q)return true;
  return name(d.patientId).toLowerCase().includes(q)||(d.medicationDisplay??"").toLowerCase().includes(q);
 }).sort((a,b)=>{const k=workSort.key,v=(d:Due)=>k==="patient"?name(d.patientId):k==="medicine"?d.medicationDisplay??"":k==="state"?(d.overdue?"0":"1"):String(d.scheduledAt??"~");
  return (workSort.key==="due"&&workSort.dir===1?Number(b.overdue)-Number(a.overdue):0)||v(a).localeCompare(v(b),lang)*workSort.dir;});
 const workHead=(k:typeof workSort.key,label:string)=><SortHead label={label} on={workSort.key===k} dir={workSort.dir===1?"asc":"desc"} onSort={()=>setWorkSort(x=>({key:k,dir:x.key===k?(-x.dir as 1|-1):1}))}/>;
 const retryWork=<button className="button button-secondary" type="button" onClick={()=>void loadWork()}><RefreshCw aria-hidden="true"/>{t("retry")}</button>;
 const marCounts=mar?{
  all:mar.doses.length,
  due:mar.doses.filter(d=>d.status==="DUE"||d.status==="CHECKED").length,
  overdue:mar.doses.filter(d=>d.late).length,
  given:mar.doses.filter(d=>d.status==="ADMINISTERED").length,
  held:mar.doses.filter(d=>d.status==="HELD"||d.status==="REFUSED"||d.status==="OMITTED").length,
 }:null;
 /** This patient's work on another screen: the patient and the visit travel in memory, the address carries the screen only. */
 const patientLink=(target:string,label:ReactNode)=>
  <PatientTaskLink key={target} screen={target} patient={f.patient} encounter={uuid.test(encounterId)?encounterId:null} className="button button-secondary">{label}</PatientTaskLink>;
 const allergyWarning=allergyStatus.status==="present"?<div role="alert" className={marCss.allergyAlert}>
  <AlertTriangle aria-hidden="true"/>
  <span>{t("allergyAlert")}{allergyStatus.summary?` (${allergyStatus.summary})`:""}</span>
 </div>:null;
 /** The administration record on paper: the counts, the safety check, and the doses the chosen filter shows; a filter is named on the paper. */
 const printMar=()=>{if(!mar||!marCounts)return;
  const filter=marStatusFilter==="all"?null:marStatusFilter==="due"?t("st_DUE"):marStatusFilter==="overdue"?t("late"):marStatusFilter==="given"?t("st_ADMINISTERED"):t("heldRefused");
  printNurse({title:t("s01"),subject:[[t("patient"),{text:name(mar.patientId),strong:true}]],record:{kind:"NURSING_SHEET",ref:"mar:"+mar.patientId},orientation:"landscape",filters:filter?[filter]:undefined,
   warnings:[...(allergyStatus.status==="present"?[t("allergyAlert")+(allergyStatus.summary?" ("+allergyStatus.summary+")":"")]:[]),...(mar.safety.complete?[]:[t("safetyIncomplete")])],
   sections:[{type:"figures",items:[{label:t("dueTotal"),value:String(marCounts.due)},{label:t("late"),value:String(marCounts.overdue)},{label:t("st_ADMINISTERED"),value:String(marCounts.given)},{label:t("heldRefused"),value:String(marCounts.held)}]},
    paperTable([t("colMedication"),t("colDoseUnit"),t("colRoute"),t("colScheduled"),t("colActual"),t("colStatus"),t("colMarkers")],filteredMarDoses.map(d=>[d.medicationDisplay??codeOf(d.medication),d.doseValue+" "+codeOf(d.unit),codeOf(d.route),when(d.scheduledAt),d.record?when(d.record.occurredAt):null,statusText(d.status),
     d.late?{text:t("late"),alert:true}:d.record?.givenLate?t("givenLate"):d.status==="HELD"?t("held"):null])),
    {type:"notes",title:t("safetyHeading"),items:[(mar.safety.complete?t("safetyComplete"):t("safetyIncomplete"))+(mar.safety.missingInputIds.length?" · "+t("missing")+": "+mar.safety.missingInputIds.length:"")+(mar.safety.staleInputIds.length?" · "+t("stale")+": "+mar.safety.staleInputIds.length:"")]}]},lang);};
 const taskLink=(target:DoseAdministrationScreen,text:string,go:()=>void)=><a href={screenPath(target)} onClick={go}><ChevronRight className="icon-sm" aria-hidden="true"/>{text}</a>;
 const field=(label:Key,value:ReactNode)=><div><dt>{t(label)}</dt><dd>{value||"-"}</dd></div>;
 const marSection=<section className={styles.panel} aria-labelledby="m09-mar"><h2 id="m09-mar">{t("marHeading")}</h2>
    {patientChoice}
    {f.patient&&!mar&&(busy||!marFail?<StateMessage kind="loading" message={t("loading")}/>:<StateMessage kind="error" message={t("marFailed")} action={<button className="button button-secondary" type="button" onClick={()=>void loadMar()}><RefreshCw aria-hidden="true"/>{t("retry")}</button>}/>)}
    {mar&&<>
     {allergyWarning}
     {marCounts&&<dl className={marCss.kpiRow}>
      <div className={marCss.kpiCard}><dt>{t("dueTotal")}</dt><dd>{marCounts.due}</dd></div>
      <div className={marCss.kpiCard} data-urgent={marCounts.overdue>0||undefined}><dt>{t("late")}</dt><dd>{marCounts.overdue}</dd></div>
      <div className={marCss.kpiCard} data-tone="good"><dt>{t("st_ADMINISTERED")}</dt><dd>{marCounts.given}</dd></div>
      <div className={marCss.kpiCard} data-tone="warn"><dt>{t("heldRefused")}</dt><dd>{marCounts.held}</dd></div>
     </dl>}
     <div className={marCss.marHeader}>
      <div>
       <h3>{t("safetyHeading")}</h3>
       <p data-safety-complete={String(mar.safety.complete)}>{mar.safety.complete?t("safetyComplete"):t("safetyIncomplete")}{mar.safety.missingInputIds.length?" · "+t("missing")+": "+mar.safety.missingInputIds.length:""}{mar.safety.staleInputIds.length?" · "+t("stale")+": "+mar.safety.staleInputIds.length:""}</p>
      </div>
      <button type="button" className="button button-secondary" aria-haspopup="dialog" disabled={mar.doses.length===0} onClick={printMar}><Printer aria-hidden="true"/>{t("print")}</button>
     </div>
     {marCounts&&mar.doses.length>0&&<>
      <TabList idPrefix="m09-status" label={t("colStatus")} active={marStatusFilter} onChange={setMarStatusFilter} tabs={[{key:"all",label:t("all"),count:marCounts.all},{key:"due",label:t("st_DUE"),count:marCounts.due},{key:"overdue",label:t("late"),count:marCounts.overdue,urgent:marCounts.overdue>0},{key:"given",label:t("st_ADMINISTERED"),count:marCounts.given},{key:"held",label:t("heldRefused"),count:marCounts.held}]}/>
      <TabList idPrefix="m09-view" label={t("viewLabel")} active={marView} onChange={setMarView} tabs={[{key:"grid",label:t("viewGrid")},{key:"table",label:t("viewTable")}]}/>
     </>}
     {mar.doses.length===0?<StateMessage kind="empty" message={t("noDoses")}/>:filteredMarDoses.length===0?<StateMessage kind="empty" message={t("noMatch")}/>:marView==="grid"?<div className={styles.tableWrap}><table className={styles.table}><caption className={styles.muted}>{t("s01")}: {name(mar.patientId)}</caption>
      <thead><tr><th scope="col">{t("colMedication")}</th>{MAR_SLOTS.map(sl=><th scope="col" key={sl.id} className={sl.id===activeMarSlot?marCss.currentColHead:undefined}><div className={marCss.shiftHead}><span>{sl[lang]} · {sl.label}</span>{sl.id===activeMarSlot&&<span className={marCss.shiftNow}>{t("shiftNow")}</span>}</div></th>)}</tr></thead>
      <tbody>{Object.entries(marByMed).map(([medName,doses])=><tr key={medName}>
       <td><strong>{medName}</strong><br/><small className={styles.muted}>{doses[0].doseValue} {codeOf(doses[0].unit)} · {codeOf(doses[0].route)}</small></td>
       {MAR_SLOTS.map(sl=>{
        const cellDoses=doses.filter(d=>slotOf(d.scheduledAt)===sl.id);
        return <td key={sl.id} className={sl.id===activeMarSlot?marCss.slotCell+" "+marCss.currentColCell:marCss.slotCell}>{cellDoses.length===0?<span className={styles.muted}>—</span>:cellDoses.map(d=>{
         const go=()=>handOff({patient:mar.patientId,dose:d.doseId,orderVersion:String(d.orderVersion)});
         const tone=d.late?"overdue":d.status==="ADMINISTERED"?"given":d.status==="HELD"||d.status==="REFUSED"?"held":undefined;
         return <div key={d.doseId} data-dose-status={d.status} data-tone={tone} className={marCss.doseCard}>
          <div className={marCss.doseCardTime}>{when(d.scheduledAt)} · {statusText(d.status)}{d.late?` (${t("late")})`:d.record?.givenLate?` (${t("givenLate")} · ${when(d.record.occurredAt)})`:""}</div>
          <div className={marCss.doseCardLinks}>
           {d.status==="STOPPED"&&taskLink("M09-S02",t("wasGiven"),go)}
           {(d.status==="DUE"||d.status==="CHECKED")&&<>{taskLink("M09-S02",t("open"),go)}{taskLink("M09-S04",t("s04"),go)}</>}
           {d.record&&taskLink("M09-S05",t("s05"),go)}
          </div>
         </div>;
        })}</td>;
       })}
      </tr>)}</tbody></table></div>:<div className={styles.tableWrap}><table className={styles.table}><caption className={styles.muted}>{t("s01")+": "+name(mar.patientId)}</caption>
      <thead><tr><th scope="col">{t("colMedication")}</th><th scope="col">{t("colDoseUnit")}</th><th scope="col">{t("colRoute")}</th><th scope="col">{t("colScheduled")}</th><th scope="col">{t("colActual")}</th><th scope="col">{t("colStatus")}</th><th scope="col">{t("colMarkers")}</th></tr></thead>
      <tbody>{filteredMarDoses.map(d=>{const go=()=>handOff({patient:mar.patientId,dose:d.doseId,orderVersion:String(d.orderVersion)});return <tr key={d.doseId}><td>{d.medicationDisplay??codeOf(d.medication)}</td><td>{d.doseValue} {codeOf(d.unit)}</td><td>{codeOf(d.route)}</td><td>{when(d.scheduledAt)}</td><td>{when(d.record?.occurredAt)}</td><td data-dose-status={d.status}>{statusText(d.status)}</td><td>{d.late?t("late"):d.record?.givenLate?t("givenLate"):d.status==="HELD"?t("held"):"-"}{(d.status==="DUE"||d.status==="CHECKED")&&<><br/>{taskLink("M09-S02",t("open"),go)}<br/>{taskLink("M09-S04",t("s04"),go)}</>}{d.record&&<><br/>{taskLink("M09-S05",t("s05"),go)}</>}</td></tr>;})}</tbody></table></div>}
    </>}
   </section>;
 return <section className={styles.root} lang={lang} data-real-screen-id={screen}>
  <DrawnHead icon={Pill} title={t(HEADING[screen])} sub={screen==="M09-S01"&&work?t("drawnSub").replace("{n}",String(work.total)):undefined}>
   {screen==="M09-S01"&&urgentDose&&<a className={"button button-primary "+headAction} href={screenPath("M09-S02")} onClick={()=>handOff({patient:urgentDose.patientId,dose:urgentDose.doseId})} data-m09-start-urgent=""><Play aria-hidden="true"/>{t("startUrgent")}</a>}
  </DrawnHead>
  <div className={styles.actions}><OutsideShell><label className={styles.field} htmlFor="m09-lang">{t("language")}<select id="m09-lang" value={lang} onChange={e=>changeLang(e.target.value as Lang)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p role="note" className={styles.muted}>{t("banner")}</p>
  <div aria-live="polite" role="status">{busy?t("loading"):notice}</div>
  {refusal&&<div role="alert"><RefusalState code={refusal}/></div>}<div role="alert">{error}</div>
  {f.patient&&uuid.test(f.patient)&&<>
   <PatientBanner name={name(f.patient)} demographics={mar?(mar.safety.complete?t("safetyComplete"):t("safetyIncomplete")):undefined} location={selected?doseLabel(selected):undefined} allergy={allergyStatus} lang={lang}/>
   <div className={marCss.patientLinks} aria-label={t("openFor")}>
    {patientLink("M05-S01",<><FileText aria-hidden="true"/>{t("chart")}</>)}
    {patientLink("M06-S01",<><Activity aria-hidden="true"/>{t("vitals")}</>)}
    {patientLink("M10-S01",<><ClipboardList aria-hidden="true"/>{t("tasks")}</>)}
   </div>
  </>}
  {screen==="M09-S01"&&<>
   <section className={styles.panel+" "+drawnStyles.listCard} aria-labelledby="m09-due" data-drawn-list=""><h2 id="m09-due" className="visually-hidden">{t("dueHeading")}</h2>
    {workStale&&<StateMessage kind="unavailable" message={t("workStale")} action={retryWork}/>}
    {!work?(reading||!workFail?<StateMessage kind="loading" message={t("loading")}/>:<StateMessage kind="error" message={t("workFailed")} action={retryWork}/>):work.items.length===0?<StateMessage kind="empty" message={t("noDue")}/>:<>
     <ListTools lang={lang} query={workQuery} onQuery={setWorkQuery} shown={filteredWork.length} total={work.items.length} label={t("search")} chip={workChip} onChip={k=>setWorkChip(k as typeof workChip)} chips={[{id:"all",label:DRAWN_TEXT[lang].all,count:work.items.length},{id:"due",label:t("chipDue"),count:work.items.filter(d=>!d.overdue).length},
      {id:"soon",label:t("chipTooSoon"),count:null},{id:"overdue",label:t("chipOverdue"),count:work.items.filter(d=>d.overdue).length},{id:"allergy",label:t("chipAllergy"),count:null},{id:"pharmacy",label:t("chipPharmacy"),count:null}]}/>
     {work.total>work.items.length&&<p className={styles.muted}>{t("moreDue")}</p>}
     {filteredWork.length===0?<StateMessage kind="empty" message={t("noMatch")}/>:<div className={styles.tableWrap+" "+listIn}><table className={styles.table+" "+marCss.workTable}><caption className="visually-hidden">{t("dueHeading")}</caption><thead><tr><th scope="col">{t("colWardBed")}</th>{workHead("patient",t("patient"))}{workHead("medicine",t("colMedicine"))}<th scope="col">{t("colAmount")}</th>{workHead("due",t("colDue"))}{workHead("state",t("colState"))}<th scope="col">{t("colAction")}</th></tr></thead>
      {/* Drawn columns (3-nurse.html, Medication round). The list does not send the bed or the amount yet: those cells say so quietly. */}
      <tbody>{filteredWork.map(d=><tr key={d.doseId}><td data-label={t("colWardBed")}><span className={styles.muted} title={t("notSent")}>—</span></td><td data-label={t("patient")}><b>{name(d.patientId)}</b></td><td data-label={t("colMedicine")}><b>{d.medicationDisplay??"-"}</b></td><td data-label={t("colAmount")}><span className={styles.muted} title={t("notSent")}>—</span></td><td data-label={t("colDue")}>{d.scheduledAt?showTime(d.scheduledAt,{part:"time"}):t("whenNeeded")}</td><td data-label={t("colState")}><span className={marCss.statePill} data-tone={d.overdue?"urg":"warn"}>{d.overdue?t("stateOverdue"):t("stateDue")}</span></td><td data-label={t("colAction")}><div className={marCss.rowActions}><a className="button button-primary" href={screenPath("M09-S02")} onClick={()=>handOff({patient:d.patientId,dose:d.doseId})}><ClipboardCheck aria-hidden="true"/>{t("giveDose")}</a><button className="button-open" type="button" aria-haspopup="dialog" onClick={()=>{choosePatient(d.patientId);setMarOpen(true);}}><List aria-hidden="true"/>{t("openRecord")}</button></div></td></tr>)}</tbody></table></div>}<ListFoot/></>}
   </section>
   <PrintRow><button type="button" className={printButton} disabled aria-describedby="m09-print-later"><Printer aria-hidden="true"/>{t("printRegister")}</button><span id="m09-print-later" className="visually-hidden">{t("printLater")}</span></PrintRow>
   {work&&work.items.length>0&&<ChartGrid data-m09-charts="">
    <ChartCard title={t("dosesToday")}><Ring rows={[[t("chipOverdue"),work.items.filter(d=>d.overdue).length],[t("chipDue"),work.items.filter(d=>!d.overdue).length]]} label={t("doses")} empty={t("noDue")}
     missing={[t("chipAllergy"),t("chipTooSoon"),t("chipPharmacy")].map(label=>({label,words:<><span aria-hidden="true">—</span><span className="visually-hidden">{t("chipNotYet")}</span></>}))}/></ChartCard>
    <ChartCard title={t("dosesByTime")} sub={t("stillToGive")}><Cols rows={doseHours} label={t("dosesByTime")} empty={t("noDue")}/></ChartCard>
   </ChartGrid>}
   {witnessQueue}
   {/* "Open record" on a due dose opens that patient's administration record over the list (owner rule 2026-12-09); chosen with the picker it stays here. */}
   {!(marOpen&&uuid.test(f.patient))&&marSection}
   <DetailPanel open={marOpen&&uuid.test(f.patient)} onClose={()=>setMarOpen(false)} title={name(f.patient)} closeLabel={lang==="fr"?"Fermer":"Close"} wide>{marOpen&&uuid.test(f.patient)&&marSection}</DetailPanel></>}
  {screen==="M09-S02"&&<section className={styles.panel}>{allergyWarning}<p className={styles.muted}>{t("checkHint")}</p><p className={styles.muted}>{t("manualHint")}</p>
   <div className={marCss.bcmaBox}>
    <div className={marCss.bcmaTitle}><ScanBarcode className="icon-md" aria-hidden="true"/>{t("scanTitle")}</div>
    <div className={marCss.bcmaGrid}>
     <Field label={t("scanWristband")} lang={lang}><input id="m09-bcma-wb" value={bcmaWristband} onChange={e=>setBcmaWristband(e.target.value)} autoComplete="off"/></Field>
     <Field label={t("scanProduct")} lang={lang}><input id="m09-bcma-med" value={bcmaMedCode} onChange={e=>setBcmaMedCode(e.target.value)} autoComplete="off"/></Field>
     <button type="button" className="button button-secondary" onClick={applyBcmaScan}><ScanBarcode aria-hidden="true"/>{t("scanApply")}</button>
    </div>
   </div>
   <Form lang={lang} onSubmit={confirmChecks}>{picker}
    <FormSection legend={t("identLegend")} columns={2}>{governed("m09-im","identityMethod","identityMethod",pick.data?.identityMethods.map(m=>m.code),true,v=>setF(x=>({...x,identityMethod:v,...(manualMethod(v)?{scanRef:""}:{scanReason:""})})))}
     {f.identityMethod&&!manualMethod(f.identityMethod)&&txt("m09-scan","scanRef","scanRef",{required:true})}
     {f.identityMethod&&manualMethod(f.identityMethod)&&<Choice id="m09-scan-why" text={t("scanReason")} value={f.scanReason} set={up("scanReason")} options={["SCANNER_UNAVAILABLE","WRISTBAND_UNREADABLE","PRODUCT_CODE_UNREADABLE","VERIFICATION_SERVICE_UNAVAILABLE",...ownReasons.map(o=>o.code)]} render={v=>hospitalLabel(ownReasons,v,lang==="fr")??t(("scan_"+v) as Key)} empty={t("select")} lang={lang} required/>}</FormSection>
    {givenFields}<FacilityDateTimeInput id="m09-given-at" label={t("givenAlready")} lang={lang} value={f.occurredAt} onChange={up("occurredAt")}/>
    {f.occurredAt&&<CheckField id="m09-was-given" lang={lang} label={t("wasGiven")} checked={!!f.alreadyGiven} onChange={v=>setF(x=>({...x,alreadyGiven:v?"yes":""}))}/>}
    <FormActions primary={t("confirmChecks")} icon={<ClipboardCheck aria-hidden="true"/>} busy={busy}/></Form>
   {f.checkId&&<p role="status">{t("checkDone")}</p>}{witnessInfo===false&&<p role="status">{t("witnessNotNeeded")}</p>}
   {witnessInfo&&witnessStatus}
   {f.checkId&&<p>{taskLink("M09-S03",t("s03"),carry)}</p>}
   <h2>{t("witnessHeading")}</h2>
   <p className={styles.muted}>{t("witnessLegend")}</p>
   <div className={styles.actions}><button className="button button-secondary" type="button" disabled={busy||!uuid.test(f.dose)} onClick={()=>void witnessCorrection()}><UserCheck aria-hidden="true"/>{t("witnessCorrection")}</button></div>
  </section>}
  {screen==="M09-S02"&&witnessQueue}
  {screen==="M09-S03"&&<section className={styles.panel}>{allergyWarning}<Form lang={lang} onSubmit={()=>void record()}>{picker}
    <FormSection legend={t("checkLegend")} columns={2}>{uuid.test(f.checkId)&&f.safetyRev
     ?<><p role="status" className="field-wide">{t("checkReady")}</p>{witnessStatus}</>
     :<div className="field-wide"><StateMessage kind="unavailable" message={t("needCheck")} action={taskLink("M09-S02",t("s02"),carry)}/></div>}</FormSection>
    {givenFields}
    <FormSection legend={t("whenLegend")} columns={2} note={t("actorNote")}>{packFields}{siteFields}{notKnownFields}<FacilityDateTimeInput id="m09-at" label={t("occurredAt")} lang={lang} required value={f.occurredAt} onChange={up("occurredAt")}/>
     <Choice id="m09-mode" text={t("entryMode")} value={f.entryMode} set={v=>setF(x=>({...x,entryMode:v,lateReason:"",downtimeRef:""}))} options={["REALTIME","LATE","DOWNTIME"]} render={v=>t(("mode_"+v) as Key)} empty={t("select")} lang={lang} required/>
     {(f.entryMode==="LATE"||f.entryMode==="DOWNTIME")&&governed("m09-lr","lateReason","lateReason",pick.data?.reasonCodes.LATE)}{f.entryMode==="DOWNTIME"&&txt("m09-dt","downtimeRef","downtimeRef",{required:true})}</FormSection>
    <FormActions primary={t("record")} icon={<Save aria-hidden="true"/>} busy={busy}/></Form></section>}
  {screen==="M09-S04"&&<section className={styles.panel}><Form lang={lang} onSubmit={()=>void recordOutcome()}>{picker}
    <FormSection legend={t("s04")} columns={2}><Choice id="m09-out" text={t("outcome")} value={f.outcome} set={v=>setF(x=>({...x,outcome:v,reasonCode:""}))} options={["OMITTED","REFUSED","HELD"]} render={v=>t(("outcome_"+v) as Key)} empty={t("select")} lang={lang} required/>{f.outcome&&governed("m09-rc2","reasonCode","reasonCode",pick.data?.reasonCodes[f.outcome as "OMITTED"|"REFUSED"|"HELD"])}<FacilityDateTimeInput id="m09-at" label={t("outcomeAt")} lang={lang} required value={f.occurredAt} onChange={up("occurredAt")}/>{txt("m09-esc","escalationRef","escalationRef")}<FacilityDateTimeInput id="m09-rev" label={t("reviewAt")} lang={lang} value={f.reviewAt} onChange={up("reviewAt")}/></FormSection>
    <FormActions primary={t("recordOutcome")} icon={<Save aria-hidden="true"/>} busy={busy}/></Form></section>}
  {screen==="M09-S05"&&<section className={styles.panel}><Form lang={lang} onSubmit={()=>void correct()}>{picker}
    {f.dose&&!hist&&!busy&&<div className={styles.actions}><button className="button button-secondary" type="button" onClick={()=>void loadHistory()}><RefreshCw aria-hidden="true"/>{t("retry")}</button></div>}
    {hist&&<div className={styles.details}><h2>{t("original")}</h2><dl>
      {field("colStatus",statusText(String(hist.record.outcome??"")))}{field("colMedication",String(hist.record.medicationDisplay??hist.record.medicationCode??""))}
      {field("colDoseUnit",[hist.record.doseValue,hist.record.doseUnitCode].filter(Boolean).join(" "))}{field("colRoute",String(hist.record.routeCode??""))}{field("siteCode",String(hist.record.siteCode??""))}
      {field("colActual",when(hist.record.occurredAt)+(hist.record.givenLate===true?" · "+t("givenLate"):""))}{field("recordedAt",when(hist.record.recordedAt))}{hist.record.reasonCode?field("reasonCode",String(hist.record.reasonCode)):null}
      {missingWords(hist.record,lang)?field("batch",missingWords(hist.record,lang)):null}{field("actor",staffName(hist.record.actorId))}{hist.record.witnessId?field("witness",staffName(hist.record.witnessId)):null}</dl>
     <h2>{t("corrections")}</h2>{hist.corrections.length===0?<p>{t("noCorrections")}</p>:<ol>{hist.corrections.map(c=><li key={String(c.correctionId)}>{stateLabel(String(c.kind),lang)} · {String(c.reasonCode)} · {t("actor")} {staffName(c.actorId)}{c.witnessId?" · "+t("witness")+" "+staffName(c.witnessId):""} · {t("recordedAt")} {showTime(String(c.recordedAt))}</li>)}</ol>}</div>}
    <FormSection legend={t("correctionLegend")} columns={2} note={t("correctionNote")}><Choice id="m09-kind" text={t("kind")} value={f.kind} set={up("kind")} options={["AMEND","ENTERED_IN_ERROR"]} render={v=>t(("kind_"+v) as Key)} empty={t("select")} lang={lang} required/>{governed("m09-rc2","reasonCode","reasonCode",pick.data?.reasonCodes.CORRECTION)}
     {f.kind==="AMEND"&&<>{txt("m09-dv","doseValue","doseValue",{numeric:true})}{txt("m09-us","unitSystem","unitSystem")}{txt("m09-uc","unitCode","unitCode")}{txt("m09-rs","routeSystem","routeSystem")}{txt("m09-rcd","routeCode","routeCode")}{siteFields}<FacilityDateTimeInput id="m09-at" label={t("occurredAt")} lang={lang} value={f.occurredAt} onChange={up("occurredAt")}/></>}
     {(pick.data?.correctionWitnessRequired||corrW.items.length>0)&&(corrW.state==="ok"&&corrW.items.length>0?<Field label={t("correctionWitness")} lang={lang} required={pick.data?.correctionWitnessRequired}><select id="m09-att" value={f.attestationId} onChange={e=>up("attestationId")(e.target.value)}><option value="">{t("select")}</option>{corrW.items.map(w=><option key={w.attestationId} value={w.attestationId}>{staffName(w.witnessId)+" · "+when(w.attestedAt)}</option>)}</select></Field>
      :<div className="field"><p>{t("correctionWitness")}</p>{corrW.state==="loading"||corrW.state==="idle"?<StateMessage kind="loading" message={t("loading")}/>
      :corrW.state==="failed"?<StateMessage kind="error" message={t("witnessStatusFailed")} action={<button className="button button-secondary" type="button" onClick={()=>void loadCorrectionWitnesses()}><RefreshCw aria-hidden="true"/>{t("retry")}</button>}/>
      :corrW.items.length===0?<StateMessage kind="unavailable" message={t("correctionWitnessNone")} action={<button className="button button-secondary" type="button" onClick={()=>void loadCorrectionWitnesses()}><RefreshCw aria-hidden="true"/>{t("checkAgain")}</button>}/>
      :null}</div>)}</FormSection>
    <FormActions primary={t("submitCorrection")} icon={<Send aria-hidden="true"/>} busy={busy} disabled={!hist}/></Form></section>}
  <p className={styles.muted}>{t("footer")}</p>
  {dialog}
 </section>;
}
