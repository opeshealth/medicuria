"use client";
import {Activity,AlertTriangle,ClipboardList,FileText,ChevronRight,ClipboardCheck,List,Printer,RefreshCw,Save,ScanBarcode,Send,UserCheck} from "lucide-react";
import Link from "next/link";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {isRefusalCode} from "../../lib/app-shell/module-status.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {FacilityDateTimeInput,Field,FormActions,FormSection,PatientBanner,RequiredNote,StateMessage,TabList,TabPanel,facilityInputToIso,getFacilityZoneLabel,useConfirmDialog} from "../dashboards/kit";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {PatientPicker} from "../shared-pickers/pickers";
import {isEncounterNavigation,setEncounterContext,takeEncounterContext} from "../encounters/encounter-context";
import {setPatientHandoff,takePatientHandoff} from "../encounters/patient-handoff";
import {handoffToObservationCapture} from "../../lib/m05/observation-handoff";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {handOff,takeContext} from "../../lib/dose-administration/task-context";
import {uuid} from "../../lib/clinical-bff";
import {medicationCall} from "../../lib/dose-administration/client";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {dict,errorText,type Lang,type Key} from "./dose-administration-i18n";
import styles from "../../app/workforce/referrals/referrals.module.css";
import marCss from "./mar.module.css";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";

type Due={doseId:string;patientId:string;medicationDisplay:string|null;scheduledAt:string|null;overdue:boolean};
type Worklist={items:Due[];total:number;overdue:number};
/**
 * M09-S01..S05 [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]. Talks only to /api/dose-administration/proxy (503 module_not_authorized / cell_not_integrated until enabled and integrated).
 * Status is always words, never colour alone. Every clinical field starts EMPTY: there is no default dose, unit, route, time, reason or witness, and dose_id is picked from the order owner's list, never generated here.
 */
export type DoseAdministrationScreen="M09-S01"|"M09-S02"|"M09-S03"|"M09-S04"|"M09-S05";
type Dose={doseId:string;orderVersion:number;medication:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null;scheduledAt:string|null;status:string;late:boolean;record:{occurredAt:string}|null};
type Mar={patientId:string;doses:Dose[];safety:{revision:number;complete:boolean;missingInputIds:string[];staleInputIds:string[]}};
type Hist={record:Record<string,unknown>;corrections:Record<string,unknown>[]};
const HEADING:Record<DoseAdministrationScreen,Key>={"M09-S01":"s01","M09-S02":"s02","M09-S03":"s03","M09-S04":"s04","M09-S05":"s05"};
const MAR_SLOTS=[{id:"00",label:"00:00–05:59",en:"Night",fr:"Nuit",from:0,to:5},{id:"06",label:"06:00–11:59",en:"Morning",fr:"Matin",from:6,to:11},{id:"12",label:"12:00–17:59",en:"Afternoon",fr:"Après-midi",from:12,to:17},{id:"18",label:"18:00–23:59",en:"Evening",fr:"Soir",from:18,to:23}] as const;
const EMPTY={patient:"",dose:"",orderVersion:"",safetyRev:"",identityMethod:"",scanRef:"",scanReason:"",medSystem:"",medCode:"",doseValue:"",unitSystem:"",unitCode:"",routeSystem:"",routeCode:"",siteSystem:"",siteCode:"",checkId:"",attestationId:"",occurredAt:"",entryMode:"",lateReason:"",downtimeRef:"",outcome:"",reasonCode:"",escalationRef:"",reviewAt:"",kind:"",purpose:""};
type Form=typeof EMPTY;
const clean=(o:Record<string,unknown>)=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==""&&v!==undefined&&v!==null));
const newCommand=()=>crypto.randomUUID().toLowerCase();
/** A facility-local date-time from the control, converted to the UTC instant the contract takes. */
const instant=(v:string)=>{if(!v)return "";return facilityInputToIso(v)||v;};
const num=(s:string)=>/^[1-9][0-9]*$/.test(s)?Number(s):NaN;
function codedOf(system:string,code:string){return system.trim()||code.trim()?{system:system.trim(),code:code.trim()}:undefined;}

function Text({id,text,value,set,lang,required,type,numeric,hint}:{id:string;text:string;value:string;set:(v:string)=>void;lang:Lang;required?:boolean;type?:string;numeric?:boolean;hint?:string}){
 if(type==="datetime-local")return <Field label={text} lang={lang} required={required} hint={hint}><FacilityDateTimeInput id={id} lang={lang} required={required} step={1} value={value} onChange={set}/></Field>;
 return <Field label={text} lang={lang} required={required} hint={hint}><input id={id} type={type??"text"} inputMode={numeric?"decimal":undefined} value={value} spellCheck={false} autoComplete="off" onChange={e=>set(e.target.value)}/></Field>;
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
 const [workQuery,setWorkQuery]=useState(""),[overdueOnly,setOverdueOnly]=useState(false);
 const changeLang=(l:Lang)=>{setLang(l);};
 const [work,setWork]=useState<Worklist|null>(null),[workFail,setWorkFail]=useState<{status:number;code:string}|null>(null),[reading,setReading]=useState(false),[workStale,setWorkStale]=useState(false);
 const [marFail,setMarFail]=useState<{status:number;code:string}|null>(null);
 const name=usePatientNames([...(work?.items??[]).map(d=>d.patientId),mar?.patientId,f.patient]);
 // A command id survives a lost response, so a retry replays instead of recording twice.
 const pending=useRef<Record<string,string>>({});
 const fail=(code:string)=>{setNotice("");if(isRefusalCode(code)){setRefusal(code);return;}setError(t("denied")+(errorText(lang,code)===code.replaceAll("_"," ")?serverMessage(code,lang):errorText(lang,code)));};
 const invalid=()=>{setNotice("");setError(t("invalid"));};
 async function send(verb:string,subject:string,body:Record<string,unknown>,ifMatch?:number,then?:(d:Record<string,unknown>)=>void){
  if(!uuid.test(subject))return invalid();
  setBusy(true);setError("");setNotice("");
  const key=JSON.stringify([verb,subject,body,ifMatch]);const commandId=pending.current[key]??(pending.current[key]=newCommand());
  const r=await medicationCall<Record<string,unknown>>("POST",verb+"/"+subject.toLowerCase(),{body:{commandId,...clean(body)},ifMatch});
  if(r.ok||(r.status!==0&&r.status!==503))delete pending.current[key];
  setBusy(false);
  if(r.ok){setNotice(t("ok"));if(typeof window!=="undefined")window.dispatchEvent(new Event("medicuria:m19-queue-changed"));then?.(r.data);}else fail(r.error);
 }
 async function loadMar(patient=f.patient){
  if(!uuid.test(patient))return invalid();
  setBusy(true);setError("");setMarFail(null);
  const r=await medicationCall<Mar>("GET","mar/"+patient.toLowerCase());
  setBusy(false);if(r.ok)setMar(r.data);else{setMar(null);setMarFail({status:r.status,code:r.error});fail(r.error);}
 }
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
 async function loadHistory(dose=f.dose){
  if(!uuid.test(dose))return invalid();
  setBusy(true);setError("");
  const r=await medicationCall<Hist>("GET","history/"+dose.toLowerCase());
  setBusy(false);if(r.ok)setHist(r.data);else{setHist(null);fail(r.error);}
 }
 /** Another patient or dose: nothing entered for the previous one travels with the new one. */
 const choosePatient=(patient:string)=>{if(patient.toLowerCase()!==f.patient.toLowerCase())setEncounterId("");setF({...EMPTY,patient});setMar(null);setMarFail(null);setHist(null);setWitnessInfo(null);setNotice("");setError("");if(patient)void loadMar(patient);};
 const splitCoded=(v:string|null|undefined):[string,string]=>v&&v.includes(" | ")?[v.slice(0,v.indexOf(" | ")),v.slice(v.indexOf(" | ")+3)]:["",v??""];
 const chooseDose=(doseId:string)=>{const d=mar?.doses.find(x=>x.doseId===doseId);const [ms,mc]=splitCoded(d?.medication);const [us,uc]=splitCoded(d?.unit);const [rs,rc]=splitCoded(d?.route);setF(x=>({...EMPTY,patient:x.patient,dose:doseId,orderVersion:d?String(d.orderVersion):"",medSystem:ms,medCode:mc,doseValue:d?.doseValue??"",unitSystem:us,unitCode:uc,routeSystem:rs,routeCode:rc}));setHist(null);setWitnessInfo(null);};
 const carry=()=>{handOff({patient:f.patient,dose:f.dose,orderVersion:f.orderVersion,checkId:f.checkId,safetyRev:f.safetyRev});if(f.patient&&encounterId)setEncounterContext({patient:f.patient,encounter:encounterId});else if(f.patient)setPatientHandoff(f.patient);};
 useEffect(()=>{
  const q=new URLSearchParams(location.search);
  const qPatient=q.get("patientId")??q.get("patient")??undefined;
  const qEncounter=q.get("encounterId")??q.get("encounter")??undefined;
  if(q.has("patientId")||q.has("patient")||q.has("encounterId")||q.has("encounter"))history.replaceState(history.state,"",location.pathname);
  const encCtx=takeEncounterContext();
  const handoffPat=takePatientHandoff();
  const taskCtx=takeContext();
  const pat=taskCtx?.patient??(qPatient&&uuid.test(qPatient)?qPatient.toLowerCase():undefined)??encCtx?.patient??handoffPat??undefined;
  const enc=(qEncounter&&uuid.test(qEncounter)?qEncounter.toLowerCase():undefined)??encCtx?.encounter??"";
  if(enc)setEncounterId(enc);
  if(pat){setF(x=>({...x,patient:pat,dose:taskCtx?.dose??"",orderVersion:taskCtx?.orderVersion??"",checkId:taskCtx?.checkId??"",safetyRev:taskCtx?.safetyRev??""}));void loadMar(pat);}
  if(screen==="M09-S01")void loadWork();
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
 // The correction screen reads the record of the chosen dose itself; no "Load" click.
 useEffect(()=>{if(screen==="M09-S05"&&uuid.test(f.dose))void loadHistory(f.dose);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[screen,f.dose]);
 const given=()=>({medication:codedOf(f.medSystem,f.medCode),doseValue:f.doseValue.trim(),unit:codedOf(f.unitSystem,f.unitCode),route:codedOf(f.routeSystem,f.routeCode)});
 const ident=()=>({doseId:f.dose.toLowerCase(),patientId:f.patient.toLowerCase()});
 const confirmChecks=()=>{const v=num(f.orderVersion);if(!v)return invalid();void send("check",f.dose,{...ident(),orderVersion:v,identityMethod:f.identityMethod.trim(),scanRef:f.scanRef.trim(),scanUnavailableReason:f.scanReason,...given()},undefined,d=>{setF(x=>({...x,checkId:String(d.checkId),safetyRev:String(d.safetyRevision)}));setWitnessInfo(d.witnessRequired===true);});};
 const attest=()=>void send("witness",f.dose,{...ident(),purpose:f.purpose,checkId:f.purpose==="ADMINISTRATION"?f.checkId.trim():""},undefined,d=>setF(x=>({...x,attestationId:String(d.attestationId)})));
 const record=async()=>{
  const v=num(f.orderVersion),r=num(f.safetyRev);if(!v||!r||!f.entryMode)return invalid();
  const medLabel=selected?.medicationDisplay??f.medCode;
  const ok=await ask({title:t("record"),message:`${name(f.patient)} · ${medLabel} · ${f.doseValue} ${f.unitCode} (${f.routeCode})`,confirmLabel:t("record"),tone:"primary"});
  if(!ok)return;
  void send("administer",f.dose,{...ident(),orderVersion:v,safetyRevision:r,checkId:f.checkId.trim(),...given(),site:codedOf(f.siteSystem,f.siteCode),occurredAt:instant(f.occurredAt),entryMode:f.entryMode,lateReasonCode:f.lateReason.trim(),downtimeRef:f.downtimeRef.trim(),witnessAttestationId:f.attestationId.trim()});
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
  const ok=await ask({title:t("submitCorrection"),message:`${name(f.patient)} · ${t(("kind_"+f.kind) as Key)} — ${f.reasonCode.trim()}`,confirmLabel:t("submitCorrection"),tone:"danger"});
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
 const nowHour=new Date().getHours();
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
  setF(x=>({...x,identityMethod:"BARCODE_WRISTBAND",scanRef:[wb,mc].filter(Boolean).join("/"),...(mc&&!x.medCode?{medCode:mc,medSystem:x.medSystem||parts?.[0]||"LOCAL"}:{})}));
  setNotice(t("scanApplied"));
 };
 const picker=<FormSection legend={t("whoWhich")} columns={2}>
  <div className="field-wide"><PatientPicker id="m09-pat" value={f.patient} onChange={choosePatient} lang={lang} label={t("patient")}/></div>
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
 const siteFields=<>{txt("m09-ss","siteSystem","siteSystem")}{txt("m09-sc","siteCode","siteCode")}</>;
 const allergyStatus=usePatientAllergyStatus(f.patient,lang);
 const filteredWork=(work?.items??[]).filter(d=>{
  if(overdueOnly&&!d.overdue)return false;
  const q=workQuery.trim().toLowerCase();
  if(!q)return true;
  return name(d.patientId).toLowerCase().includes(q)||(d.medicationDisplay??"").toLowerCase().includes(q);
 }).sort((a,b)=>Number(b.overdue)-Number(a.overdue)||String(a.scheduledAt??"").localeCompare(String(b.scheduledAt??"")));
 const retryWork=<button className="button button-secondary" type="button" onClick={()=>void loadWork()}><RefreshCw aria-hidden="true"/>{t("retry")}</button>;
 const marCounts=mar?{
  all:mar.doses.length,
  due:mar.doses.filter(d=>d.status==="DUE"||d.status==="CHECKED").length,
  overdue:mar.doses.filter(d=>d.late).length,
  given:mar.doses.filter(d=>d.status==="ADMINISTERED").length,
  held:mar.doses.filter(d=>d.status==="HELD"||d.status==="REFUSED"||d.status==="OMITTED").length,
 }:null;
 const patientLink=(target:string,label:ReactNode)=>{
  const q=new URLSearchParams();
  if(f.patient&&uuid.test(f.patient))q.set("patientId",f.patient.toLowerCase());
  if(encounterId&&uuid.test(encounterId))q.set("encounterId",encounterId.toLowerCase());
  const href=q.size?`${screenPath(target)}?${q.toString()}`:screenPath(target);
  return <Link key={target} href={href} className="button button-secondary" onClick={e=>{
   if(!isEncounterNavigation(e)||!f.patient||!uuid.test(f.patient))return;
   setPatientHandoff(f.patient);
   if(encounterId&&uuid.test(encounterId)){
    setEncounterContext({patient:f.patient,encounter:encounterId});
    if(target==="M06-S01")handoffToObservationCapture({patient:f.patient,encounter:encounterId});
   }
  }}>{label}</Link>;
 };
 const allergyWarning=allergyStatus.status==="present"?<div role="alert" className={marCss.allergyAlert}>
  <AlertTriangle aria-hidden="true"/>
  <span>{t("allergyAlert")}{allergyStatus.summary?` (${allergyStatus.summary})`:""}</span>
 </div>:null;
 const taskLink=(target:DoseAdministrationScreen,text:string,go:()=>void)=><a href={screenPath(target)} onClick={go}><ChevronRight className="icon-sm" aria-hidden="true"/>{text}</a>;
 const field=(label:Key,value:ReactNode)=><div><dt>{t(label)}</dt><dd>{value||"-"}</dd></div>;
 return <section className={styles.root} lang={lang} data-real-screen-id={screen}>
  <h1>{t(HEADING[screen])}</h1>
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
   <section className={styles.panel} aria-labelledby="m09-due"><h2 id="m09-due">{t("dueHeading")}</h2>
    {workStale&&<StateMessage kind="unavailable" message={t("workStale")} action={retryWork}/>}
    {!work?(reading||!workFail?<StateMessage kind="loading" message={t("loading")}/>:<StateMessage kind="error" message={t("workFailed")} action={retryWork}/>):work.items.length===0?<StateMessage kind="empty" message={t("noDue")}/>:<>
     <TabList idPrefix="m09-due" label={t("dueHeading")} active={overdueOnly?"overdue":"all"} onChange={k=>setOverdueOnly(k==="overdue")} tabs={[{key:"all",label:t("dueTotal"),count:work.total},{key:"overdue",label:t("late"),count:work.overdue,urgent:work.overdue>0}]}/>
     <TabPanel idPrefix="m09-due" tabKey={overdueOnly?"overdue":"all"} active>
     <input type="search" className={marCss.search} aria-label={t("search")} placeholder={t("search")} value={workQuery} onChange={e=>setWorkQuery(e.target.value)}/>
     {work.total>work.items.length&&<p className={styles.muted}>{t("moreDue")}</p>}
     {filteredWork.length===0?<StateMessage kind="empty" message={t("noMatch")}/>:<div className={styles.tableWrap}><table className={styles.table}><caption className={styles.muted}>{t("dueHeading")}</caption><thead><tr><th scope="col">{t("patient")}</th><th scope="col">{t("colMedication")}</th><th scope="col">{t("colScheduled")}</th><th scope="col">{t("colMarkers")}</th></tr></thead>
      <tbody>{filteredWork.map(d=><tr key={d.doseId}><td>{name(d.patientId)}</td><td>{d.medicationDisplay??"-"}</td><td>{when(d.scheduledAt)}</td><td><div className={marCss.rowActions}>{d.overdue&&<strong>{t("late")} · </strong>}<button className="button button-secondary" type="button" onClick={()=>choosePatient(d.patientId)}><List aria-hidden="true"/>{t("openRecord")}</button><a className="button button-secondary" href={screenPath("M09-S02")} onClick={()=>handOff({patient:d.patientId,dose:d.doseId})}><ClipboardCheck aria-hidden="true"/>{t("checkGive")}</a></div></td></tr>)}</tbody></table></div>}</TabPanel></>}
   </section>
   <section className={styles.panel} aria-labelledby="m09-mar"><h2 id="m09-mar">{t("marHeading")}</h2>
    <PatientPicker id="m09-pat" value={f.patient} onChange={choosePatient} lang={lang} label={t("patient")}/>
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
      <button type="button" className="button button-secondary" onClick={()=>window.print()}><Printer aria-hidden="true"/>{t("print")}</button>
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
          <div className={marCss.doseCardTime}>{when(d.scheduledAt)} · {statusText(d.status)}{d.late?` (${t("late")})`:""}</div>
          <div className={marCss.doseCardLinks}>
           {(d.status==="DUE"||d.status==="CHECKED")&&<>{taskLink("M09-S02",t("open"),go)}{taskLink("M09-S04",t("s04"),go)}</>}
           {d.record&&taskLink("M09-S05",t("s05"),go)}
          </div>
         </div>;
        })}</td>;
       })}
      </tr>)}</tbody></table></div>:<div className={styles.tableWrap}><table className={styles.table}><caption className={styles.muted}>{t("s01")+": "+name(mar.patientId)}</caption>
      <thead><tr><th scope="col">{t("colMedication")}</th><th scope="col">{t("colDoseUnit")}</th><th scope="col">{t("colRoute")}</th><th scope="col">{t("colScheduled")}</th><th scope="col">{t("colActual")}</th><th scope="col">{t("colStatus")}</th><th scope="col">{t("colMarkers")}</th></tr></thead>
      <tbody>{filteredMarDoses.map(d=>{const go=()=>handOff({patient:mar.patientId,dose:d.doseId,orderVersion:String(d.orderVersion)});return <tr key={d.doseId}><td>{d.medicationDisplay??codeOf(d.medication)}</td><td>{d.doseValue} {codeOf(d.unit)}</td><td>{codeOf(d.route)}</td><td>{when(d.scheduledAt)}</td><td>{when(d.record?.occurredAt)}</td><td data-dose-status={d.status}>{statusText(d.status)}</td><td>{d.late?t("late"):d.status==="HELD"?t("held"):"-"}{(d.status==="DUE"||d.status==="CHECKED")&&<><br/>{taskLink("M09-S02",t("open"),go)}<br/>{taskLink("M09-S04",t("s04"),go)}</>}{d.record&&<><br/>{taskLink("M09-S05",t("s05"),go)}</>}</td></tr>;})}</tbody></table></div>}
    </>}
   </section></>}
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
    <FormSection legend={t("identLegend")} columns={2}>{txt("m09-im","identityMethod","identityMethod",{required:true})}{txt("m09-scan","scanRef","scanRef")}<Choice id="m09-scan-why" text={t("scanReason")} value={f.scanReason} set={up("scanReason")} options={["SCANNER_UNAVAILABLE","WRISTBAND_UNREADABLE","PRODUCT_CODE_UNREADABLE","VERIFICATION_SERVICE_UNAVAILABLE"]} render={v=>t(("scan_"+v) as Key)} empty={t("scanMade")} lang={lang}/></FormSection>
    {givenFields}
    <FormActions primary={t("confirmChecks")} icon={<ClipboardCheck aria-hidden="true"/>} busy={busy}/></Form>
   {f.checkId&&<p role="status">{t("checkDone")}</p>}{witnessInfo!==null&&<p role="status">{witnessInfo?t("witnessNeeded"):t("witnessNotNeeded")}</p>}
   {f.checkId&&<p>{taskLink("M09-S03",t("s03"),carry)}</p>}
   <h2>{t("witnessHeading")}</h2>
   <Form lang={lang} onSubmit={attest}><FormSection legend={t("witnessLegend")} columns={2}><Choice id="m09-purp" text={t("purpose")} value={f.purpose} set={up("purpose")} options={["ADMINISTRATION","CORRECTION"]} render={v=>t(("purpose_"+v) as Key)} empty={t("select")} lang={lang} required/>{f.purpose!=="CORRECTION"&&txt("m09-wchk","checkId","checkId")}</FormSection>
    <FormActions primary={t("attest")} icon={<UserCheck aria-hidden="true"/>} busy={busy} disabled={!f.purpose||!f.dose}/></Form>
   {f.attestationId&&<p role="status">{t("attestDone")}</p>}
  </section>}
  {screen==="M09-S03"&&<section className={styles.panel}>{allergyWarning}<Form lang={lang} onSubmit={()=>void record()}>{picker}
    <FormSection legend={t("checkLegend")} columns={2}>{txt("m09-chk","checkId","checkId")}{txt("m09-sr","safetyRev","safetyRev",{required:true,numeric:true})}</FormSection>
    {givenFields}
    <FormSection legend={t("whenLegend")} columns={2} note={t("actorNote")}>{siteFields}<FacilityDateTimeInput id="m09-at" label={t("occurredAt")} lang={lang} required value={f.occurredAt} onChange={up("occurredAt")}/>
     <Choice id="m09-mode" text={t("entryMode")} value={f.entryMode} set={v=>setF(x=>({...x,entryMode:v,lateReason:"",downtimeRef:""}))} options={["REALTIME","LATE","DOWNTIME"]} render={v=>t(("mode_"+v) as Key)} empty={t("select")} lang={lang} required/>
     {(f.entryMode==="LATE"||f.entryMode==="DOWNTIME")&&txt("m09-lr","lateReason","lateReason",{required:true})}{f.entryMode==="DOWNTIME"&&txt("m09-dt","downtimeRef","downtimeRef",{required:true})}{txt("m09-att","attestationId","attestationId")}</FormSection>
    <FormActions primary={t("record")} icon={<Save aria-hidden="true"/>} busy={busy}/></Form></section>}
  {screen==="M09-S04"&&<section className={styles.panel}><Form lang={lang} onSubmit={()=>void recordOutcome()}>{picker}
    <FormSection legend={t("s04")} columns={2}><Choice id="m09-out" text={t("outcome")} value={f.outcome} set={up("outcome")} options={["OMITTED","REFUSED","HELD"]} render={v=>t(("outcome_"+v) as Key)} empty={t("select")} lang={lang} required/>{txt("m09-rc2","reasonCode","reasonCode",{required:true})}<FacilityDateTimeInput id="m09-at" label={t("outcomeAt")} lang={lang} required value={f.occurredAt} onChange={up("occurredAt")}/>{txt("m09-esc","escalationRef","escalationRef")}<FacilityDateTimeInput id="m09-rev" label={t("reviewAt")} lang={lang} value={f.reviewAt} onChange={up("reviewAt")}/></FormSection>
    <FormActions primary={t("recordOutcome")} icon={<Save aria-hidden="true"/>} busy={busy}/></Form></section>}
  {screen==="M09-S05"&&<section className={styles.panel}><Form lang={lang} onSubmit={()=>void correct()}>{picker}
    {f.dose&&!hist&&!busy&&<div className={styles.actions}><button className="button button-secondary" type="button" onClick={()=>void loadHistory()}><RefreshCw aria-hidden="true"/>{t("retry")}</button></div>}
    {hist&&<div className={styles.details}><h2>{t("original")}</h2><dl>
      {field("colStatus",statusText(String(hist.record.outcome??"")))}{field("colMedication",String(hist.record.medicationDisplay??hist.record.medicationCode??""))}
      {field("colDoseUnit",[hist.record.doseValue,hist.record.doseUnitCode].filter(Boolean).join(" "))}{field("colRoute",String(hist.record.routeCode??""))}{field("siteCode",String(hist.record.siteCode??""))}
      {field("colActual",when(hist.record.occurredAt))}{field("recordedAt",when(hist.record.recordedAt))}{hist.record.reasonCode?field("reasonCode",String(hist.record.reasonCode)):null}
      {field("actor",staffName(hist.record.actorId))}{hist.record.witnessId?field("witness",staffName(hist.record.witnessId)):null}</dl>
     <h2>{t("corrections")}</h2>{hist.corrections.length===0?<p>{t("noCorrections")}</p>:<ol>{hist.corrections.map(c=><li key={String(c.correctionId)}>{stateLabel(String(c.kind),lang)} · {String(c.reasonCode)} · {t("actor")} {staffName(c.actorId)}{c.witnessId?" · "+t("witness")+" "+staffName(c.witnessId):""} · {t("recordedAt")} {showTime(String(c.recordedAt))}</li>)}</ol>}</div>}
    <FormSection legend={t("correctionLegend")} columns={2} note={t("correctionNote")}><Choice id="m09-kind" text={t("kind")} value={f.kind} set={up("kind")} options={["AMEND","ENTERED_IN_ERROR"]} render={v=>t(("kind_"+v) as Key)} empty={t("select")} lang={lang} required/>{txt("m09-rc2","reasonCode","reasonCode",{required:true})}
     {f.kind==="AMEND"&&<>{txt("m09-dv","doseValue","doseValue",{numeric:true})}{txt("m09-us","unitSystem","unitSystem")}{txt("m09-uc","unitCode","unitCode")}{txt("m09-rs","routeSystem","routeSystem")}{txt("m09-rcd","routeCode","routeCode")}{siteFields}<FacilityDateTimeInput id="m09-at" label={t("occurredAt")} lang={lang} value={f.occurredAt} onChange={up("occurredAt")}/></>}
     {txt("m09-att","attestationId","attestationId")}</FormSection>
    <FormActions primary={t("submitCorrection")} icon={<Send aria-hidden="true"/>} busy={busy} disabled={!hist}/></Form></section>}
  <p className={styles.muted}>{t("footer")}</p>
  {dialog}
 </section>;
}
