"use client";
import {Check,ChevronRight,ClipboardCheck,ClipboardList,FilePen,FileText,List,PauseCircle,Plus,RefreshCw,RotateCcw,Save,Send,ShieldCheck,Trash2,TriangleAlert,UserCheck,X} from "lucide-react";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {RefusalState} from "../app-shell/RefusalState";
import {UnreadList} from "../app-shell/ListRead";
import {isRefusalCode} from "../../lib/app-shell/module-status.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import {uuid,reason as reasonPattern} from "../../lib/clinical-bff";
import {medicationCall} from "../../lib/medication/client";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {dict,errorText,label,type Lang,type Key} from "./medication-i18n";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {MedicationSettings} from "./MedicationSettings";
import {FormularyPicker} from "./FormularyPicker";
import {TerminologyPicker} from "./TerminologyPicker";
import {CheckField,ConfirmDialog,FacilityDateTimeInput,Field as KitField,FormActions,FormSection,PatientBanner,RequiredNote,facilityInputToIso,getFacilityZoneLabel} from "../dashboards/kit";
import {EncounterPicker,PatientPicker} from "../shared-pickers/pickers";
import actions from "../shared-pickers/actions.module.css";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import Link from "next/link";
import {useRouter} from "next/navigation";
import type {MouseEvent} from "react";
import {handOff,takeContext,M08_ROUTE} from "../../lib/m08/task-context";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {setEncounterContext,takeEncounterContext} from "../encounters/encounter-context";
import {setPatientHandoff,takePatientHandoff} from "../encounters/patient-handoff";

/**
 * M08-S01..S07 [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]. Talks only to /api/medication/proxy (503 module_not_authorized / cell_not_integrated until enabled and integrated).
 * UI/UX rule R07: drug name, dose, unit and route wrap and are never cut short; a unit sits next to its value; nothing is rounded or converted here. Authorization is a full review screen and an offline draft is never
 * an authorized prescription. No drug, dose, unit, route or reason suggestion or default value lives in this file.
 */
export type MedicationScreen="M08-S01"|"M08-S02"|"M08-S03"|"M08-S04"|"M08-S05"|"M08-S06"|"M08-S07";
type Row={orderId:string;patientId:string;status:string;version:number;prescriberId:string;updatedAt:string;medication:string;priority:string;reviewRequired:boolean;currentRevision:number;assessedRevision:number|null;openStop:boolean;changedInputs?:{safetyRevision:number;writerModule:string;inputIds:string}[]};
type Assessment={assessmentId:string;orderVersion:number;kind:string;safetyRevision:number;postRevision:number|null;rulePackageVersion:number;rulePackageHash:string;outcome:string;missingInputIds:string;staleInputIds:string;inputVersions:{inputId:string;entityVersion:number|null;state:string;missing:boolean;stale:boolean}[];findings:{code:string;severity:string;detailRef:string}[];overrideReasonCode:string|null;recordedAt:string};
type Fulfil={ticketId:string;dispenseId:string;quantity:string;unitCode:string;expiresAt:string;decision:string|null;denialCode:string|null;handedOverAt:string|null;handedOverQuantity:string|null;handedOverUnitCode:string|null;stopReason:string|null;stopResolution:string|null};
type Coding={system:string;code:string};type FhirQty={value:number;system:string;code:string};
type Detail={orderId:string;patientId:string;encounterId:string;status:string;version:number;prescriberId:string;authorizedBy:string|null;currentRevision:number;assessedRevision:number|null;reviewRequired:boolean;highAlert:boolean;independentCheck:string|null;
 fhir:{medicationReference:{reference:string;display:string};priority:string;dosageInstruction:{asNeededBoolean:boolean;route:{coding:Coding[]};timing:{code:{coding:Coding[]}};doseAndRate:{doseQuantity:FhirQty}[]}[];dispenseRequest?:{quantity?:FhirQty;expectedSupplyDuration?:FhirQty}};
 versions:{version:number;status:string;reasonCode:string|null;effectiveAt:string|null;recordedBy:string;recordedAt:string}[];assessments:Assessment[];fulfilment:Fulfil[];administrations:null};
type Line={sourceType:string;sourceRef:string;formularyEntryId:string;formularyVersion:string;reportedText:string;doseText:string;lastDoseAt:string;discrepancy:boolean;discrepancyNote:string;disposition:string};
type Recon={reconciliationId:string;encounterId:string;status:string;preparedBy:string;preparedAt:string;lines:{lineNo:number;sourceType:string;reportedText:string|null;formularyEntryId:string|null;doseText:string|null;lastDoseAt:string|null;discrepancy:boolean;discrepancyNote:string|null;disposition:string}[]};
type Editor=Record<"patient"|"encounter"|"entry"|"entryVersion"|"priority"|"dose"|"unitSystem"|"unitCode"|"routeSystem"|"routeCode"|"freqSystem"|"freqCode"|"duration"|"durationSystem"|"durationUnit"|"dispense"|"dispenseSystem"|"dispenseUnit"|"indication"|"diagnosis"|"weight"|"weightSystem"|"weightUnit",string>&{asNeeded:boolean};
const blankLine=():Line=>({sourceType:"REPORTED",sourceRef:"",formularyEntryId:"",formularyVersion:"",reportedText:"",doseText:"",lastDoseAt:"",discrepancy:false,discrepancyNote:"",disposition:"UNRESOLVED"});
const blankEditor=():Editor=>({patient:"",encounter:"",entry:"",entryVersion:"",priority:"routine",dose:"",unitSystem:"",unitCode:"",routeSystem:"",routeCode:"",freqSystem:"",freqCode:"",duration:"",durationSystem:"",durationUnit:"",dispense:"",dispenseSystem:"",dispenseUnit:"",indication:"",diagnosis:"",weight:"",weightSystem:"",weightUnit:"",asNeeded:false});
const SCREENS:{id:MedicationScreen;key:Key}[]=[{id:"M08-S01",key:"s01"},{id:"M08-S02",key:"s02"},{id:"M08-S03",key:"s03"},{id:"M08-S04",key:"s04"},{id:"M08-S05",key:"s05"},{id:"M08-S06",key:"s06"},{id:"M08-S07",key:"s07"}];
/** Canonical M08 route. Identifiers never go in the URL: they travel through the one-use hand-off in lib/m08/task-context. */
const here=(s:MedicationScreen)=>M08_ROUTE(s);
const LEAVE={en:"You have unsaved changes. Leave this screen and discard them?",fr:"Des modifications ne sont pas enregistrées. Quitter cet écran et les abandonner ?"} as const;
const wrap={overflowWrap:"anywhere" as const,whiteSpace:"normal" as const};

/** Optional quantity: all three parts or none. undefined means the fields are inconsistent. */
function quantityBody(value:string,system:string,code:string):Record<string,string>|null|undefined{
 const parts=[value,system,code].map(x=>x.trim());
 if(parts.every(x=>!x))return null;
 if(parts.some(x=>!x))return undefined;
 return {value:parts[0],unitSystem:parts[1],unitCode:parts[2]};
}
/** Closed order body; null when invalid. Mirrors the server contract, which stays authoritative. */
function orderBody(e:Editor):Record<string,unknown>|null{
 if(![e.patient,e.encounter,e.entry].every(x=>uuid.test(x.trim()))||!/^[1-9][0-9]*$/.test(e.entryVersion.trim()))return null;
 if(e.diagnosis.trim()&&!uuid.test(e.diagnosis.trim()))return null;
 if(!e.diagnosis.trim()&&!e.indication.trim())return null;
 if(![e.routeSystem,e.routeCode,e.freqSystem,e.freqCode].every(x=>x.trim()))return null;
 const dose=quantityBody(e.dose,e.unitSystem,e.unitCode),duration=quantityBody(e.duration,e.durationSystem,e.durationUnit),dispense=quantityBody(e.dispense,e.dispenseSystem,e.dispenseUnit),weight=quantityBody(e.weight,e.weightSystem,e.weightUnit);
 if(!dose||duration===undefined||dispense===undefined||weight===undefined)return null;
 return {patientId:e.patient.trim(),encounterId:e.encounter.trim(),formularyEntryId:e.entry.trim(),formularyVersion:Number(e.entryVersion),priority:e.priority,dose,route:{system:e.routeSystem.trim(),code:e.routeCode.trim()},frequency:{system:e.freqSystem.trim(),code:e.freqCode.trim()},asNeeded:e.asNeeded,
  ...(duration?{duration}:{}),...(dispense?{dispenseQuantity:dispense}:{}),...(e.diagnosis.trim()?{indicationDiagnosisId:e.diagnosis.trim()}:{}),...(e.indication.trim()?{indicationText:e.indication.trim()}:{}),...(weight?{weight}:{})};
}
function lineBody(l:Line):Record<string,unknown>|null{
 const ref=l.formularyEntryId.trim(),rep=l.reportedText.trim();
 if(Boolean(ref)===Boolean(rep)||(ref&&(!uuid.test(ref)||!/^[1-9][0-9]*$/.test(l.formularyVersion.trim())))||(l.discrepancy&&!l.discrepancyNote.trim()))return null;
 return {sourceType:l.sourceType,discrepancy:l.discrepancy,disposition:l.disposition,...(ref?{formularyEntryId:ref,formularyVersion:Number(l.formularyVersion)}:{reportedText:rep}),...(l.sourceRef.trim()?{sourceRef:l.sourceRef.trim()}:{}),...(l.doseText.trim()?{doseText:l.doseText.trim()}:{}),...(l.lastDoseAt?{lastDoseAt:new Date(l.lastDoseAt).toISOString()}:{}),...(l.discrepancyNote.trim()?{discrepancyNote:l.discrepancyNote.trim()}:{})};
}
const NAV_ICONS:Record<string,typeof List>={"M08-S01":List,"M08-S02":ClipboardList,"M08-S03":FilePen,"M08-S04":ShieldCheck,"M08-S05":FileText,"M08-S06":PauseCircle,"M08-S07":TriangleAlert};
function NavIcon({id}:{id:string}){const Icon=NAV_ICONS[id];return <Icon className="icon-md" aria-hidden="true"/>;}
const short=(v:string|null|undefined)=>v?v.slice(0,8):"-";
function Field({id,label:text,value,onChange,type,lang,required,numeric,wide}:{id:string;label:string;value:string;onChange:(v:string)=>void;type?:string;lang:Lang;required?:boolean;numeric?:boolean;wide?:boolean}){
 return <KitField label={text} lang={lang} required={required} wide={wide}><input id={id} type={type??"text"} inputMode={numeric?"decimal":undefined} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></KitField>;
}
function Select({id,label:text,value,options,onChange,show,lang,required}:{id:string;label:string;value:string;options:string[];onChange:(v:string)=>void;show:(v:string)=>string;lang:Lang;required?:boolean}){
 return <KitField label={text} lang={lang} required={required}><select id={id} value={value} onChange={e=>onChange(e.target.value)}>{options.map(o=><option key={o} value={o}>{show(o)}</option>)}</select></KitField>;
}

type Review={checked:number;notChecked:number;more:boolean;held:{orderId:string;patientId:string;medication:string;reasonCode:string}[]};
type EncounterDiagnosis={diagnosisId:string;codeSystem:string;code:string;display:string;status:string};
export function MedicationWorkbench({screen}:{screen:MedicationScreen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();
 const t=useCallback((k:Key)=>dict[lang][k],[lang]);
 const [busy,setBusy]=useState(false);const [status,setStatus]=useState("");const [error,setError]=useState("");const [refusal,setRefusal]=useState("");
 const [patient,setPatient]=useState("");const [encounter,setEncounter]=useState("");const [order,setOrder]=useState("");
 const [rows,setRows]=useState<Row[]|null>(null);const [detail,setDetail]=useState<Detail|null>(null);const [recons,setRecons]=useState<Recon[]>([]);
 const [lines,setLines]=useState<Line[]>([blankLine()]);const [editor,setEditor]=useState<Editor>(blankEditor);const [created,setCreated]=useState<{orderId:string;version:number}|null>(null);
 const [doseTimes,setDoseTimes]=useState<string[]>([""]);
 const [override,setOverride]=useState("");const [action,setAction]=useState("HOLD");const [reasonCode,setReasonCode]=useState("");const [effectiveAt,setEffectiveAt]=useState("");const [rejectReason,setRejectReason]=useState("");
 // A command id survives a lost response, so a retry replays instead of acting twice (architecture T02).
 const pending=useRef<Record<string,string>>({});
 const router=useRouter();
 const [autoOrder,setAutoOrder]=useState("");
 const [savedEditor,setSavedEditor]=useState(()=>JSON.stringify(blankEditor()));
 const [encDx,setEncDx]=useState<{encounter:string;state:"idle"|"loading"|"ok"|"unavailable";rows:EncounterDiagnosis[]}>({encounter:"",state:"idle",rows:[]});
 useEffect(()=>{
  // Older links carried ?patient= / ?patientId= / ?encounterId= / ?order=: honour them once, then scrub the identifiers from the address bar and history entry.
  const q=new URLSearchParams(location.search);
  const qp=(k:string)=>{const raw=q.get(k)?.trim().toLowerCase()??"";return uuid.test(raw)?raw:undefined;};
  const legacy={patient:qp("patientId")??qp("patient"),encounter:qp("encounterId"),order:qp("order")};
  if(q.has("patientId")||q.has("patient")||q.has("encounterId")||q.has("order"))history.replaceState(history.state,"",location.pathname);
  const m08=takeContext();
  const enc=takeEncounterContext();
  const patHanded=takePatientHandoff();
  const initPatient=m08?.patient??enc?.patient??legacy.patient??patHanded??undefined;
  const initEncounter=(!m08?.patient||enc?.patient===m08.patient?enc?.encounter:undefined)??(!m08?.patient||!legacy.patient||legacy.patient===m08.patient?legacy.encounter:undefined);
  const initOrder=m08?.order??legacy.order??undefined;
  if(initPatient){
   setPatient(initPatient);
   if(screen==="M08-S02")void loadRecons(initPatient);
  }
  if(initEncounter)setEncounter(initEncounter);
  if(screen==="M08-S03"&&(initPatient||initEncounter)){
   const nextEditor={...blankEditor(),patient:initPatient??"",encounter:initEncounter??""};
   setEditor(nextEditor);
   setSavedEditor(JSON.stringify(nextEditor));
  }
  if(initOrder){setOrder(initOrder);if(screen==="M08-S04"||screen==="M08-S05"||screen==="M08-S06")setAutoOrder(initOrder);}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 useEffect(()=>{
  if(screen!=="M08-S03"||!uuid.test(editor.encounter)){setEncDx({encounter:"",state:"idle",rows:[]});return;}
  const encId=editor.encounter.toLowerCase();
  let live=true;
  setEncDx({encounter:encId,state:"loading",rows:[]});
  void fetch("/api/diagnoses/proxy/lineage/"+encId,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}})
   .then(async r=>{
    if(!live)return;
    if(!r.ok){setEncDx({encounter:encId,state:"unavailable",rows:[]});return;}
    const j=await r.json().catch(()=>null) as {diagnoses?:EncounterDiagnosis[]}|null;
    if(!live)return;
    if(Array.isArray(j?.diagnoses))setEncDx({encounter:encId,state:"ok",rows:j.diagnoses.filter(d=>d&&uuid.test(d.diagnosisId)&&d.status==="ACTIVE")});
    else setEncDx({encounter:encId,state:"unavailable",rows:[]});
   })
   .catch(()=>{if(live)setEncDx({encounter:encId,state:"unavailable",rows:[]});});
  return()=>{live=false;};
 },[screen,editor.encounter]);
 const fail=(code:string)=>{if(isRefusalCode(code)){setRefusal(code);setStatus("");return;}setError(errorText(lang,code)===code.replaceAll("_"," ")?serverMessage(code,lang):errorText(lang,code));setStatus("");};
 const send=useCallback(async <T,>(key:string,route:string,body:Record<string,unknown>):Promise<T|null>=>{
  const commandId=pending.current[key]??(pending.current[key]=crypto.randomUUID());
  const r=await medicationCall<T>("POST",route,{commandId,...body});
  if(r.ok){delete pending.current[key];return r.data;}
  if(r.status!==0&&r.status!==503)delete pending.current[key];
  fail(r.error);return null;
 },[lang]);
 const run=async(work:()=>Promise<unknown>)=>{setBusy(true);setError("");setRefusal("");setStatus(t("loading"));try{await work();}finally{setBusy(false);setStatus(s=>s===t("loading")?"":s);}};
 const loadRows=()=>run(async()=>{setListFail(null);const r=await medicationCall<{items:Row[]}>("GET",screen==="M08-S07"?"queue":"worklist");if(r.ok)setRows(r.data.items);else{setRows(null);setListFail({status:r.status,code:r.error});fail(r.error);}});
 const [review,setReview]=useState<Review|null>(null);
 const [listFail,setListFail]=useState<{status:number;code:string}|null>(null);const [reconFail,setReconFail]=useState<{status:number;code:string}|null>(null);const [reconRead,setReconRead]=useState(false);
 const name=usePatientNames([...(rows??[]).map(r=>r.patientId),...(review?.held??[]).map(h=>h.patientId),detail?.patientId]);
 const staff=useStaffNames(),who=(id:string|null|undefined)=>staffName(staff,id,lang);
 const contentReview=()=>run(async()=>{setReview(null);const r=await send<Review>("content-review","contentReview",{});if(r){setReview(r);const q=await medicationCall<{items:Row[]}>("GET","queue");if(q.ok)setRows(q.data.items);}});
 const loadDetail=async(id=order)=>{if(!uuid.test(id.trim()))return fail("not_found");const r=await medicationCall<Detail>("GET","detail/"+id.trim());if(r.ok)setDetail(r.data);else fail(r.error);};
 const loadRecons=async(id=patient)=>{if(!uuid.test(id.trim()))return setError(t("invalid"));setReconFail(null);const r=await medicationCall<{items:Recon[]}>("GET","reconciliations/"+id.trim());if(r.ok){setRecons(r.data.items);setReconRead(true);}else{setRecons([]);setReconRead(false);setReconFail({status:r.status,code:r.error});fail(r.error);}};
 useEffect(()=>{if(screen!=="M08-S02"&&screen!=="M08-S03")void loadRows();/* eslint-disable-next-line react-hooks/exhaustive-deps */},[screen]);
 useEffect(()=>{if(autoOrder){const id=autoOrder;setAutoOrder("");void run(()=>loadDetail(id));}/* eslint-disable-next-line react-hooks/exhaustive-deps */},[autoOrder]);
 // Unsaved prescription or reconciliation input: the browser asks before refresh/close, and the M08 links ask before leaving.
 const dirty=(screen==="M08-S03"&&JSON.stringify(editor)!==savedEditor)||(screen==="M08-S02"&&JSON.stringify(lines)!==JSON.stringify([blankLine()]));
 useEffect(()=>{
  if(!dirty)return;
  const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=LEAVE[lang];return LEAVE[lang];};
  window.addEventListener("beforeunload",guard);
  return()=>window.removeEventListener("beforeunload",guard);
 },[dirty,lang]);
 const [pendingLeave,setPendingLeave]=useState<{href:string;ctx:{order?:string;patient?:string}}|null>(null);
 const [pendingTransition,setPendingTransition]=useState<{orderId:string;version:number;action:string;reasonCode:string;effectiveIso:string;medication:string;patientName:string}|null>(null);
 /** In-app navigation to another M08 task, carrying only an opaque id through the hand-off. */
 const go=(href:string,ctx:{order?:string;patient?:string}={})=>(e:MouseEvent)=>{
  if(dirty){e.preventDefault();setPendingLeave({href,ctx});return;}
  handOff(ctx);
 };
 const latest=detail?.assessments[0]??null;
 const allergyStatus=usePatientAllergyStatus(screen==="M08-S03"?editor.patient:detail?.patientId,lang==="fr"?"fr":"en");
 const set=(k:keyof Editor)=>(v:string)=>setEditor(e=>({...e,[k]:v}));
 const setLine=(i:number,patch:Partial<Line>)=>setLines(ls=>ls.map((l,n)=>n===i?{...l,...patch}:l));
/** Another patient: nothing read or entered for the previous one stays on screen. */
 const choosePatient=(id:string)=>{setPatient(id);setEncounter("");setRecons([]);setReconRead(false);setReconFail(null);setLines([blankLine()]);if(screen==="M08-S02"&&id)void run(()=>loadRecons(id));};
 const chooseOrder=(id:string)=>{setOrder(id);setDetail(null);setError("");if(id)void run(()=>loadDetail(id));};
 const orderLink=(id:string)=><Link href={here("M08-S05")} onClick={go(here("M08-S05"),{order:id})} data-m08-order-link="M08-S05" style={wrap}><ChevronRight className="icon-sm" aria-hidden="true"/>{t("open")}</Link>;
 const clinicalHref=(target:"M05-S01"|"M08-S03"|"M05-S02",patientId:string,encounterId:string)=>{const qs=new URLSearchParams({patientId,encounterId}).toString();return `${screenPath(target)}?${qs}`;};
 const carryClinical=(patientId:string,encounterId:string,forM08=false)=>{setEncounterContext({patient:patientId,encounter:encounterId});setPatientHandoff(patientId);if(forM08)handOff({patient:patientId});};
 const doseText=(q?:FhirQty)=>q?q.value+" "+q.code:"";

 const orderPatientBanner=detail&&<PatientBanner
  name={name(detail.patientId)}
  identifier={short(detail.patientId)}
  demographics={`${t("encounter")}: ${short(detail.encounterId)} · ${detail.fhir.medicationReference.display}${detail.highAlert?" ("+t("highAlert")+")":""}`}
  location={`${t("status")}: ${label(lang,"st",detail.status)} · v${detail.version}`}
  allergy={allergyStatus}
  lang={lang==="fr"?"fr":"en"}
 />;
 const orderSummary=detail&&<>{orderPatientBanner}<dl className={styles.grid}>
  <div><dt>{t("patient")}</dt><dd style={wrap}>{name(detail.patientId)}</dd></div>
  <div><dt>{t("medication")}</dt><dd style={wrap}>{detail.fhir.medicationReference.display}</dd></div>
  <div><dt>{t("dose")}</dt><dd style={wrap}>{doseText(detail.fhir.dosageInstruction[0].doseAndRate[0].doseQuantity)}</dd></div>
  <div><dt>{t("routeCode")}</dt><dd style={wrap}>{detail.fhir.dosageInstruction[0].route.coding[0].code}</dd></div>
  <div><dt>{t("freqCode")}</dt><dd style={wrap}>{detail.fhir.dosageInstruction[0].timing.code.coding[0].code}</dd></div>
  <div><dt>{t("asNeeded")}</dt><dd>{detail.fhir.dosageInstruction[0].asNeededBoolean?t("yes"):t("no")}</dd></div>
  <div><dt>{t("dispenseQty")}</dt><dd style={wrap}>{doseText(detail.fhir.dispenseRequest?.quantity)}</dd></div>
  <div><dt>{t("status")}</dt><dd>{label(lang,"st",detail.status)}</dd></div>
  <div><dt>{t("version")}</dt><dd>{detail.version}</dd></div>
  <div><dt>{t("safetyRevision")}</dt><dd>{detail.currentRevision}</dd></div>
  <div><dt>{t("assessedRevision")}</dt><dd>{detail.assessedRevision??"-"}</dd></div>
  <div><dt>{t("review")}</dt><dd>{detail.reviewRequired?t("yes"):t("no")}</dd></div>
  <div><dt>{t("prescriber")}</dt><dd style={wrap}>{who(detail.prescriberId)}</dd></div>
  <div><dt>{t("highAlert")}</dt><dd>{detail.highAlert?t("yes"):t("no")}</dd></div>
  {detail.independentCheck&&<div><dt>{t("checkDone")}</dt><dd style={wrap}>{who(detail.independentCheck)}</dd></div>}
 </dl></>;
 const fulfilTable=(items:Fulfil[])=><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("ticket")}</th><th>{t("quantity")}</th><th>{t("decision")}</th><th>{t("dispensingStatus")}</th><th>{t("stopReason")}</th></tr></thead><tbody>{items.map(f=><tr key={f.ticketId}><td style={wrap}>{short(f.dispenseId)}</td><td>{f.quantity} {f.unitCode}</td><td>{f.decision?label(lang,"dec",f.decision):"-"}{f.denialCode?" ("+f.denialCode+")":""}</td><td style={wrap}>{f.handedOverAt?<>{t("handedOver")}: <time dateTime={f.handedOverAt}>{showTime(f.handedOverAt)}</time><br/>{f.handedOverQuantity} {f.handedOverUnitCode}</>:t("handoverNotConfirmed")}</td><td>{f.stopReason??"-"}{f.stopReason&&!f.stopResolution?" - "+t("openStop"):""}</td></tr>)}</tbody></table></div>;
 const orderPicker=<div className={styles.panel}><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void run(()=>loadDetail());}}>
  <FormSection legend={t("order")}><KitField label={t("order")} lang={lang} required><select id="md-order" value={order} onChange={e=>chooseOrder(e.target.value)}>
    <option value="">{t("selectOne")}</option>{order&&!(rows??[]).some(r=>r.orderId===order)&&<option value={order}>{detail?.orderId===order?detail.fhir.medicationReference.display:short(order)}</option>}
    {(rows??[]).map(r=><option key={r.orderId} value={r.orderId}>{name(r.patientId)+" · "+r.medication+" · "+label(lang,"st",r.status)}</option>)}</select></KitField>
   {!rows?<UnreadList reading={busy} failure={refusal?{code:refusal}:listFail}/>:rows.length===0&&<p role="status">{t("noOrders")}</p>}</FormSection>
  <FormActions primary={t("load")} icon={<RefreshCw aria-hidden="true"/>} busy={busy} busyLabel={t("loading")} disabled={!order}/></form></div>;

 return <section className={styles.root} lang={lang} data-screen-id={screen}>
  <div className={styles.head}><div><h1>{t(SCREENS.find(s=>s.id===screen)!.key)}</h1></div></div>
  {refusal&&<div role="alert"><RefusalState code={refusal}/></div>}
  <nav aria-label={lang==="fr"?"Prescriptions de médicaments":"Medication orders"} className={styles.nav}><ul className={styles.actions} style={{listStyle:"none",padding:0,margin:0}}>{SCREENS.map(s=><li key={s.id}>{s.id===screen?<strong data-m08-current={s.id} className="button"><NavIcon id={s.id}/>{t(s.key)}</strong>:<Link href={here(s.id)} onClick={go(here(s.id))} style={{gap:"var(--space-2)"}}><NavIcon id={s.id}/>{t(s.key)}</Link>}</li>)}</ul></nav>
  <div aria-live="polite" aria-atomic="true">{status&&<p className={styles.notice} role="status">{status}</p>}</div>
  {error&&<p role="alert" className={styles.warning}>{error}</p>}

  {(screen==="M08-S01"||screen==="M08-S07")&&<section className={styles.panel} aria-labelledby="md-list"><h2 id="md-list">{t(screen==="M08-S01"?"s01":"s07")}</h2>
   <div className={styles.actions}><button className={actions.secondary} type="button" disabled={busy} onClick={()=>void loadRows()}><RefreshCw aria-hidden="true"/>{busy?t("loading"):t("load")}</button></div>
   {screen==="M08-S07"&&<><p className={styles.muted}>{t("contentReviewHint")}</p><div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={()=>void contentReview()}><ClipboardCheck aria-hidden="true"/>{t("contentReview")}</button></div>
    {review&&<div role="status" data-content-review={review.notChecked===0&&!review.more?"complete":"incomplete"}><p>{t("crChecked")}: {review.checked} · {t("crHeld")}: {review.held.length} · {t("crNotChecked")}: {review.notChecked}{review.more?" · "+t("crMore"):""}</p>
     {review.held.length>0&&<ul>{review.held.map(h=><li key={h.orderId}>{name(h.patientId)} · {h.medication} · {t(("cr_"+h.reasonCode) as Key)}</li>)}</ul>}</div>}</>}
   {!rows?<UnreadList reading={busy} failure={refusal?{code:refusal}:listFail}/>:rows.length===0?<p role="status" className={styles.muted}>{t("none")}</p>:<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("patient")}</th><th>{t(screen==="M08-S07"?"affectedOrder":"medication")}</th><th>{t("status")}</th><th>{t("priority")}</th><th>{t(screen==="M08-S07"?"responsible":"prescriber")}</th><th>{t(screen==="M08-S07"?"changedInputs":"review")}</th><th>{t(screen==="M08-S07"?"reassess":"fulfilment")}</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.orderId}><td style={wrap}>{name(r.patientId)}</td><td style={wrap}>{r.medication}<br/>{orderLink(r.orderId)}</td><td>{label(lang,"st",r.status)}</td><td>{stateLabel(r.priority,lang)}</td><td style={wrap}>{who(r.prescriberId)}</td>
     <td>{screen==="M08-S07"?(r.changedInputs??[]).map(c=><div key={c.safetyRevision} style={wrap}>{c.safetyRevision}: {c.writerModule} {c.inputIds}</div>):(r.reviewRequired?t("yes"):t("no"))}</td>
     <td>{screen==="M08-S07"?<button className="button" type="button" disabled={busy} onClick={()=>void run(async()=>{const z=await send<{outcome:string}>("reassess-"+r.orderId,"reassess/"+r.orderId,{});if(z){setStatus(t("outcome")+": "+label(lang,"oc",z.outcome));const q=await medicationCall<{items:Row[]}>("GET","queue");if(q.ok)setRows(q.data.items);}})}><RotateCcw aria-hidden="true"/>{t("reassess")}</button>:(r.openStop?t("openStop"):"-")}</td></tr>)}</tbody></table></div>}</section>}

  {screen==="M08-S02"&&<>
   <section className={styles.panel}><div className="form-stack"><FormSection legend={t("whoLegend")}>
     <PatientPicker id="md-p" label={t("patient")} value={patient} onChange={choosePatient} lang={lang}/>
     <EncounterPicker id="md-e" label={t("encounter")} patient={patient} value={encounter} onChange={setEncounter} lang={lang}/></FormSection></div>
    <div className={styles.actions}><button className={actions.secondary} type="button" disabled={busy||!patient} onClick={()=>void run(()=>loadRecons())}><RefreshCw aria-hidden="true"/>{busy?t("loading"):t("load")}</button></div>
    {patient&&!reconRead&&<UnreadList reading={busy} failure={reconFail}/>}{reconRead&&recons.length===0&&<p role="status">{t("noRecons")}</p>}</section>
   {recons.map(r=><section key={r.reconciliationId} className={styles.panel}><h2>{label(lang,"st",r.status)} - {t("preparedBy")} <span style={wrap}>{who(r.preparedBy)}</span> · {showTime(r.preparedAt)}</h2>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("source")}</th><th>{t("medication")}</th><th>{t("doseText")}</th><th>{t("lastDose")}</th><th>{t("discrepancy")}</th><th>{t("disposition")}</th></tr></thead><tbody>{r.lines.map(l=><tr key={l.lineNo}><td>{label(lang,"src",l.sourceType)}</td><td style={wrap}>{l.reportedText??t("formularyEntry")+" "+short(l.formularyEntryId)}</td><td style={wrap}>{l.doseText??"-"}</td><td>{l.lastDoseAt?showTime(l.lastDoseAt):"-"}</td><td style={wrap}>{l.discrepancy?l.discrepancyNote:t("no")}</td><td>{label(lang,"dis",l.disposition)}</td></tr>)}</tbody></table></div>
    {r.status==="SUBMITTED"&&<div className="form-stack"><FormSection legend={t("decision")}><Field id={"md-rej-"+r.reconciliationId} label={t("reasonCode")} value={rejectReason} onChange={setRejectReason} lang={lang}/></FormSection><div className={styles.actions}>
     <button className="button" type="button" disabled={busy} onClick={()=>void run(async()=>{if(await send("confirm-"+r.reconciliationId,"decide/"+r.reconciliationId,{decision:"CONFIRM"})){setStatus(t("saved"));await loadRecons();}})}><Check aria-hidden="true"/>{t("confirm")}</button>
     <button className={actions.secondary} type="button" disabled={busy||!reasonPattern.test(rejectReason.trim())} onClick={()=>void run(async()=>{if(await send("reject-"+r.reconciliationId,"decide/"+r.reconciliationId,{decision:"REJECT",reasonCode:rejectReason.trim()})){setStatus(t("saved"));await loadRecons();}})}><X aria-hidden="true"/>{t("reject")}</button></div></div>}
   </section>)}
   <section className={styles.panel} aria-labelledby="md-lines"><h2 id="md-lines">{t("lines")}</h2>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void run(async()=>{const body=lines.map(lineBody);if(!uuid.test(patient.trim())||!uuid.test(encounter.trim())||body.some(b=>!b))return setError(t("invalid"));if(await send("prepare","prepare/"+patient.trim(),{encounterId:encounter.trim(),lines:body})){setStatus(t("saved"));setLines([blankLine()]);await loadRecons();}});}}><RequiredNote lang={lang}/>
    {lines.map((l,i)=><FormSection key={i} legend={t("line")+" "+(i+1)} columns={2} note={t("lineHint")}>
     <Select id={"l-s"+i} lang={lang} required label={t("source")} value={l.sourceType} options={["REPORTED","PRESCRIBED","EXTERNAL"]} show={v=>label(lang,"src",v)} onChange={v=>setLine(i,{sourceType:v})}/>
     <Field id={"l-r"+i} lang={lang} label={t("reported")} value={l.reportedText} onChange={v=>setLine(i,{reportedText:v})}/>
     <FormularyPicker id={"l-f"+i} lang={lang} entry={l.formularyEntryId} version={l.formularyVersion} onChange={(entry,version)=>setLine(i,{formularyEntryId:entry,formularyVersion:version})}/>
     <Field id={"l-d"+i} lang={lang} label={t("doseText")} value={l.doseText} onChange={v=>setLine(i,{doseText:v})}/>
     <FacilityDateTimeInput id={"l-t"+i} lang={lang==="fr"?"fr":"en"} label={t("lastDose")} value={l.lastDoseAt} onChange={v=>setLine(i,{lastDoseAt:v})}/>
     <Field id={"l-src"+i} lang={lang} label={t("sourceRef")} value={l.sourceRef} onChange={v=>setLine(i,{sourceRef:v})}/>
     <Select id={"l-p"+i} lang={lang} required label={t("disposition")} value={l.disposition} options={["UNRESOLVED","CONTINUE","CHANGE","STOP"]} show={v=>label(lang,"dis",v)} onChange={v=>setLine(i,{disposition:v})}/>
     <CheckField id={"l-x"+i} lang={lang} label={t("discrepancy")} checked={l.discrepancy} onChange={v=>setLine(i,{discrepancy:v})}/>
     <Field id={"l-n"+i} lang={lang} wide required={l.discrepancy} label={t("discrepancyNote")} value={l.discrepancyNote} onChange={v=>setLine(i,{discrepancyNote:v})}/>
     {lines.length>1&&<div className={styles.actions+" field-wide"}><button className={actions.secondary} type="button" onClick={()=>setLines(ls=>ls.filter((_,n)=>n!==i))}><Trash2 aria-hidden="true"/>{t("removeLine")}</button></div>}</FormSection>)}
    <FormActions primary={t("prepare")} icon={<Send aria-hidden="true"/>} busy={busy} secondary={<button className={actions.secondary} type="button" disabled={lines.length>=50} onClick={()=>setLines(ls=>[...ls,blankLine()])}><Plus aria-hidden="true"/>{t("addLine")}</button>}/></form></section></>}

  {screen==="M08-S03"&&<section className={styles.panel} aria-labelledby="md-ed"><h2 id="md-ed">{t("s03")}</h2>
   {editor.patient&&uuid.test(editor.patient)&&<PatientBanner name={name(editor.patient)} identifier={short(editor.patient)} demographics={editor.weight?`${t("weight")}: ${editor.weight} ${editor.weightUnit||"kg"}`:undefined} location={editor.priority?stateLabel(editor.priority,lang):undefined} allergy={allergyStatus} lang={lang}/>}
   {(editor.dose||editor.routeCode||editor.freqCode||editor.duration)&&<div role="status" aria-live="polite" style={{border:"1px solid var(--brand,#073656)",background:"var(--info-bg-v3,#EAF2FB)",borderRadius:"var(--radius-card,8px)",padding:"0.75rem 1rem",marginBottom:"1rem"}}>
    <div style={{fontSize:"0.75rem",textTransform:"uppercase",letterSpacing:"0.04em",fontWeight:600,color:"var(--brand,#073656)",marginBottom:"0.25rem"}}>{lang==="fr"?"Aperçu de posologie (Sig)":"Live Prescription Sig Preview"}</div>
    <div style={{fontSize:"1rem",fontWeight:600,color:"var(--text,#172B4D)",overflowWrap:"anywhere"}}>
     {[editor.dose&&`${editor.dose} ${editor.unitCode}`.trim(),editor.routeCode&&`${lang==="fr"?"Voie":"Route"}: ${editor.routeCode}`,editor.freqCode&&`${lang==="fr"?"Fréquence":"Freq"}: ${editor.freqCode}`,editor.asNeeded?(lang==="fr"?"si besoin (PRN)":"as needed (PRN)"):null,editor.duration&&`${lang==="fr"?"pendant":"for"} ${editor.duration} ${editor.durationUnit}`.trim(),editor.indication&&`— ${editor.indication}`].filter(Boolean).join(" · ")}
    </div>
    {Number(editor.dose)>0&&Number(editor.weight)>0&&<div style={{fontSize:"0.82rem",color:"var(--secondary,#475569)",marginTop:"0.25rem",fontVariantNumeric:"tabular-nums"}}>{lang==="fr"?"Dose pondérale estimée : ":"Calculated weight-based ratio: "}<strong>{(Number(editor.dose)/Number(editor.weight)).toFixed(2)} {editor.unitCode||"units"}/{editor.weightUnit||"kg"}</strong> {lang==="fr"?"par prise (informatif — la validation serveur fait foi).":"per dose (informational — server rules remain authoritative)."}</div>}
   </div>}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void run(async()=>{const b=orderBody(editor);if(!b)return setError(t("invalid"));const z=created?await send<{orderId:string;version:number}>("revise","revise/"+created.orderId,{...b,ifVersion:created.version}):await send<{orderId:string;version:number}>("draft","draft",b);if(z){setCreated({orderId:z.orderId,version:z.version});setSavedEditor(JSON.stringify(editor));setStatus(t("saved"));}});}}><RequiredNote lang={lang}/>
    <FormSection legend={t("whoLegend")}>
     <PatientPicker id="e-p" label={t("patient")} value={editor.patient} lang={lang} onChange={v=>{setCreated(null);setEditor({...blankEditor(),patient:v});}}/>
     <EncounterPicker id="e-e" label={t("encounter")} patient={editor.patient} value={editor.encounter} onChange={set("encounter")} lang={lang}/></FormSection>
    <FormSection legend={t("drug")} columns={2}><FormularyPicker id="e-f" lang={lang} required entry={editor.entry} version={editor.entryVersion} onChange={(entry,version)=>setEditor(x=>({...x,entry,entryVersion:version}))}/>
     <Select id="e-pr" lang={lang} required label={t("priority")} value={editor.priority} options={["routine","urgent","asap","stat"]} show={v=>stateLabel(v,lang)} onChange={set("priority")}/></FormSection>
    <FormSection legend={t("doseLegend")} columns={2} note={t("codedHint")}>
     <Field id="e-d" lang={lang} required numeric wide label={t("dose")} value={editor.dose} onChange={set("dose")}/>
     <TerminologyPicker id="e-u" lang={lang} required systemLabel={t("unitSystem")} codeLabel={t("unitCode")} system={editor.unitSystem} code={editor.unitCode} onChange={(sys,c)=>setEditor(x=>({...x,unitSystem:sys,unitCode:c}))}/>
     <TerminologyPicker id="e-r" lang={lang} required systemLabel={t("routeSystem")} codeLabel={t("routeCode")} system={editor.routeSystem} code={editor.routeCode} onChange={(sys,c)=>setEditor(x=>({...x,routeSystem:sys,routeCode:c}))}/>
     <TerminologyPicker id="e-f2" lang={lang} required systemLabel={t("freqSystem")} codeLabel={t("freqCode")} system={editor.freqSystem} code={editor.freqCode} onChange={(sys,c)=>setEditor(x=>({...x,freqSystem:sys,freqCode:c}))}/>
     <CheckField id="e-an" lang={lang} label={t("asNeeded")} checked={editor.asNeeded} onChange={v=>setEditor(x=>({...x,asNeeded:v}))}/></FormSection>
    <FormSection legend={t("supplyLegend")} columns={2} note={t("tripleHint")}>
     <Field id="e-du" lang={lang} numeric wide label={t("duration")} value={editor.duration} onChange={set("duration")}/><TerminologyPicker id="e-du2" lang={lang} systemLabel={t("durationSystem")} codeLabel={t("durationUnit")} system={editor.durationSystem} code={editor.durationUnit} onChange={(sys,c)=>setEditor(x=>({...x,durationSystem:sys,durationUnit:c}))}/>
     <Field id="e-q" lang={lang} numeric wide label={t("dispenseQty")} value={editor.dispense} onChange={set("dispense")}/><TerminologyPicker id="e-q2" lang={lang} systemLabel={t("dispenseSystem")} codeLabel={t("dispenseUnit")} system={editor.dispenseSystem} code={editor.dispenseUnit} onChange={(sys,c)=>setEditor(x=>({...x,dispenseSystem:sys,dispenseUnit:c}))}/></FormSection>
    <FormSection legend={t("indicationLegend")} columns={2} note={t("indicationHint")}>
     <Field id="e-i" lang={lang} wide label={t("indication")} value={editor.indication} onChange={set("indication")}/>
     {encDx.state==="ok"&&encDx.rows.length>0
      ?<KitField label={t("diagnosis")} lang={lang} wide>
        <select id="e-dx" value={editor.diagnosis} onChange={e=>set("diagnosis")(e.target.value)}>
         <option value="">{t("selectOne")}</option>
         {editor.diagnosis&&!encDx.rows.some(d=>d.diagnosisId===editor.diagnosis)&&<option value={editor.diagnosis}>{short(editor.diagnosis)}</option>}
         {encDx.rows.map(d=><option key={d.diagnosisId} value={d.diagnosisId}>{d.code} · {d.display}</option>)}
        </select>
       </KitField>
      :<Field id="e-dx" lang={lang} wide label={t("diagnosis")} value={editor.diagnosis} onChange={set("diagnosis")}/>}</FormSection>
    <FormSection legend={t("weight")} columns={2} note={t("tripleHint")}>
     <Field id="e-w" lang={lang} numeric wide label={t("weight")} value={editor.weight} onChange={set("weight")}/><TerminologyPicker id="e-w2" lang={lang} systemLabel={t("weightSystem")} codeLabel={t("weightUnit")} system={editor.weightSystem} code={editor.weightUnit} onChange={(sys,c)=>setEditor(x=>({...x,weightSystem:sys,weightUnit:c}))}/></FormSection>
    <FormActions primary={t("saveDraft")} primaryClassName={created?actions.secondary:"button"} icon={<Save aria-hidden="true"/>} busy={busy} secondary={
     <><button className={created?"button":actions.secondary} type="button" disabled={busy||!created||dirty} onClick={()=>void run(async()=>{const z=await send<{outcome:string}>("assess","assess/"+created!.orderId,{ifVersion:created!.version});if(z){setStatus(t("outcome")+": "+label(lang,"oc",z.outcome));handOff({order:created!.orderId});router.push(here("M08-S04"));}})}><ShieldCheck aria-hidden="true"/>{t("requestAssessment")}</button>
     {created&&<button className={actions.secondary} type="button" onClick={()=>window.print()}>{lang==="fr"?"Imprimer l'ordonnance":"Print prescription"}</button>}</>}/>
   </form></section>}

  {screen==="M08-S04"&&<MedicationSettings lang={lang==="fr"?"fr":"en"}/>}
  {screen==="M08-S04"&&<>{orderPicker}{detail&&<section className={styles.panel} aria-labelledby="md-rv"><h2 id="md-rv">{t("s04")}</h2>{orderSummary}
   {!latest?<p role="status">{t("noAssessment")}</p>:<>
    <h3>{t("freshness")}</h3><p>{t("outcome")}: {label(lang,"oc",latest.outcome)} ({t("safetyRevision")} {latest.safetyRevision})</p>
    {latest.inputVersions.every(i=>!i.missing&&!i.stale)?<p>{t("inputComplete")}</p>:<ul>{latest.inputVersions.filter(i=>i.missing||i.stale).map(i=><li key={i.inputId} style={wrap}>{label(lang,"in",i.inputId)}: {i.missing?t("missing"):t("stale")}</li>)}</ul>}
    <h3>{t("findings")}</h3>{latest.findings.length===0?<p>{t("none")}</p>:<ul>{latest.findings.map((f,i)=><li key={i} style={wrap}>{f.code} ({f.severity}) {f.detailRef}</li>)}</ul>}
    <p>{t("ruleVersion")}: {latest.rulePackageVersion}<br/><span style={wrap}>{t("ruleHash")}: {latest.rulePackageHash}</span></p></>}
   <p>{t("reviewedRevision")}: {detail.currentRevision}</p>
   <div className="form-stack"><FormSection legend={t("overrideReason")}><Field id="md-ov" lang={lang} label={t("overrideReason")} value={override} onChange={setOverride}/></FormSection></div>
   <div className={styles.actions}>
    <button className="button" type="button" disabled={busy||!latest} onClick={()=>void run(async()=>{if(await send("auth-"+detail.orderId+detail.version,"authorize/"+detail.orderId,{ifVersion:detail.version,basisRevision:detail.currentRevision,...(override.trim()?{overrideReasonCode:override.trim()}:{})})){setStatus(t("saved"));await loadDetail(detail.orderId);}})}><Check aria-hidden="true"/>{t("authorize")}</button>
    {detail.highAlert&&<button className={actions.secondary} type="button" disabled={busy} onClick={()=>void run(async()=>{if(await send("check-"+detail.orderId+detail.version,"check/"+detail.orderId,{ifVersion:detail.version})){setStatus(t("saved"));await loadDetail(detail.orderId);}})}><UserCheck aria-hidden="true"/>{t("independentCheck")}</button>}
   </div></section>}</>}

  {screen==="M08-S04"&&detail&&<section className={styles.panel} aria-labelledby="md-iss"><h2 id="md-iss">{t("issueDoses")}</h2>
   {detail.status!=="AUTHORIZED"?<p role="status">{t("issueOnlyAuthorized")}</p>:<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
     const times=doseTimes.map(x=>x?facilityInputToIso(x):null);
     if(times.some(x=>!x)||new Set(times).size!==times.length){setError(t("needTimes"));return;}
     void run(async()=>{if(await send("doses-"+detail.orderId+detail.version+doseTimes.join(","),"doses/"+detail.orderId,{ifVersion:detail.version,scheduledTimes:times})){setDoseTimes([""]);setStatus(t("dosesIssued"));await loadDetail(detail.orderId);}});}}>
    <p className={styles.muted}>{t("issueHint")} · {getFacilityZoneLabel(lang)}</p>
    <FormSection legend={t("issueDoses")} columns={2}>{doseTimes.map((v,i)=><div key={i} style={{display:"flex",gap:"0.5rem",alignItems:"end"}}><FacilityDateTimeInput id={"md-dose-"+i} label={t("doseTime")+" "+(i+1)} lang={lang==="fr"?"fr":"en"} required value={v} onChange={val=>setDoseTimes(ts=>ts.map((x,n)=>n===i?val:x))}/>
      {doseTimes.length>1&&<button className={actions.secondary} type="button" aria-label={t("removeTime")} title={t("removeTime")} onClick={()=>setDoseTimes(ts=>ts.filter((_,n)=>n!==i))}><X aria-hidden="true"/></button>}</div>)}</FormSection>
    <div className={styles.actions}>
     {doseTimes.length<100&&<button className={actions.secondary} type="button" disabled={busy} onClick={()=>setDoseTimes(ts=>[...ts,""])}><Plus aria-hidden="true"/>{t("addTime")}</button>}
     <button className="button" type="submit" disabled={busy}><Send aria-hidden="true"/>{t("issueSubmit")}</button></div></form>}</section>}
  {screen==="M08-S05"&&<>{orderPicker}{detail&&<><section className={styles.panel} aria-labelledby="md-det"><h2 id="md-det">{t("signed")}</h2>{orderSummary}<div className={styles.actions}><Link href={here("M08-S06")} onClick={go(here("M08-S06"),{order:detail.orderId})} data-m08-target="M08-S06" className="button"><FilePen className="icon-md" aria-hidden="true"/>{t("requestChange")}</Link></div>
   <div className={styles.actions} aria-label={lang==="fr"?"Actions cliniques":"Clinical Actions"} style={{marginTop:"0.75rem",paddingTop:"0.75rem",borderTop:"1px solid var(--divider,#D9E0E7)"}}>
    <span style={{fontSize:"0.82rem",fontWeight:600,color:"var(--secondary,#475569)",alignSelf:"center"}}>{lang==="fr"?"Actions cliniques :":"Clinical Actions:"}</span>
    <Link href={clinicalHref("M05-S01",detail.patientId,detail.encounterId)} onClick={()=>carryClinical(detail.patientId,detail.encounterId)} className={actions.secondary}><FileText className="icon-md" aria-hidden="true"/>{lang==="fr"?"Dossier patient":"Patient Chart"}</Link>
    <Link href={clinicalHref("M08-S03",detail.patientId,detail.encounterId)} onClick={()=>carryClinical(detail.patientId,detail.encounterId,true)} className={actions.secondary}><FilePen className="icon-md" aria-hidden="true"/>{lang==="fr"?"Prescrire":"Prescribe"}</Link>
    <Link href={clinicalHref("M05-S02",detail.patientId,detail.encounterId)} onClick={()=>carryClinical(detail.patientId,detail.encounterId)} className={actions.secondary}><ClipboardList className="icon-md" aria-hidden="true"/>{lang==="fr"?"Rédiger une note":"Write Note"}</Link>
   </div></section>
   <section className={styles.panel}><h2>{t("fulfilment")}</h2>{detail.fulfilment.length===0?<p>{t("none")}</p>:fulfilTable(detail.fulfilment)}</section>
   <section className={styles.panel}><h2>{t("administrations")}</h2><p role="status">{t("administrationsNA")}</p></section>
   <section className={styles.panel}><h2>{t("changes")}</h2><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("version")}</th><th>{t("status")}</th><th>{t("reasonCol")}</th><th>{t("effective")}</th><th>{t("recordedAt")}</th></tr></thead><tbody>{detail.versions.map(v=><tr key={v.version}><td>{v.version}</td><td>{label(lang,"st",v.status)}</td><td>{v.reasonCode??"-"}</td><td>{v.effectiveAt?showTime(v.effectiveAt):"-"}</td><td>{showTime(v.recordedAt)}</td></tr>)}</tbody></table></div></section></>}</>}

  {screen==="M08-S06"&&<>{orderPicker}{detail&&<section className={styles.panel} aria-labelledby="md-hold"><h2 id="md-hold">{t("s06")}</h2>{orderSummary}
   <h3>{t("pendingDispensing")}</h3>{detail.fulfilment.filter(f=>!f.decision).length===0?<p>{t("none")}</p>:fulfilTable(detail.fulfilment.filter(f=>!f.decision))}
   <h3>{t("releasedDoses")}</h3>{detail.fulfilment.filter(f=>f.decision==="AUTHORIZED_FOR_HANDOVER").length===0?<p>{t("none")}</p>:fulfilTable(detail.fulfilment.filter(f=>f.decision==="AUTHORIZED_FOR_HANDOVER"))}
   <div className="form-stack"><RequiredNote lang={lang}/><FormSection legend={t("action")} columns={2}><Select id="md-act" lang={lang} required label={t("action")} value={action} options={["HOLD","CANCEL","DISCONTINUE","COMPLETE"]} show={v=>label(lang,"act",v)} onChange={setAction}/><Field id="md-rc" lang={lang} required label={t("reasonCode")} value={reasonCode} onChange={setReasonCode}/><FacilityDateTimeInput id="md-eff" lang={lang==="fr"?"fr":"en"} required label={t("effectiveAt")} value={effectiveAt} onChange={setEffectiveAt}/></FormSection></div>
   <div className={styles.actions}><button className="button" type="button" disabled={busy||!reasonPattern.test(reasonCode.trim())||!effectiveAt} onClick={()=>{const iso=facilityInputToIso(effectiveAt);if(!iso){setError(t("invalid"));return;}setPendingTransition({orderId:detail.orderId,version:detail.version,action,reasonCode:reasonCode.trim(),effectiveIso:iso,medication:detail.fhir.medicationReference.display,patientName:name(detail.patientId)});}}><Send aria-hidden="true"/>{t("submitChange")}</button></div></section>}</>}
  <ConfirmDialog
   open={Boolean(pendingTransition)}
   lang={lang==="fr"?"fr":"en"}
   tone="danger"
   busy={busy}
   title={pendingTransition?(lang==="fr"?`Confirmer : ${label(lang,"act",pendingTransition.action)}`:`Confirm: ${label(lang,"act",pendingTransition.action)}`):""}
   message={pendingTransition?(lang==="fr"
    ?`Appliquer « ${label(lang,"act",pendingTransition.action)} » à la prescription ${pendingTransition.medication} pour ${pendingTransition.patientName} (motif : ${pendingTransition.reasonCode}) ?`
    :`Apply "${label(lang,"act",pendingTransition.action)}" to ${pendingTransition.medication} for ${pendingTransition.patientName} (reason: ${pendingTransition.reasonCode})?`):""}
   confirmLabel={t("submitChange")}
   onCancel={()=>setPendingTransition(null)}
   onConfirm={()=>{
    const tx=pendingTransition;
    setPendingTransition(null);
    if(!tx)return;
    void run(async()=>{if(await send("tr-"+tx.orderId+tx.version+tx.action,"transition/"+tx.orderId,{ifVersion:tx.version,action:tx.action,reasonCode:tx.reasonCode,effectiveAt:tx.effectiveIso})){setStatus(t("saved"));await loadDetail(tx.orderId);}});
   }}
  />
  <ConfirmDialog open={Boolean(pendingLeave)} lang={lang} tone="danger" title={lang==="fr"?"Modifications non enregistrées":"Unsaved changes"} message={LEAVE[lang]} confirmLabel={lang==="fr"?"Quitter sans enregistrer":"Leave without saving"} cancelLabel={lang==="fr"?"Rester sur cet écran":"Stay on this screen"} onCancel={()=>setPendingLeave(null)} onConfirm={()=>{const next=pendingLeave;setPendingLeave(null);if(next){handOff(next.ctx);router.push(next.href);}}}/>
 </section>;
}
