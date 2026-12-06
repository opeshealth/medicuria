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
import {dict,errorText,label,type Lang,type Key} from "./medication-i18n";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {MedicationSettings} from "./MedicationSettings";
import Link from "next/link";
import {useRouter} from "next/navigation";
import type {MouseEvent} from "react";
import {handOff,takeContext,M08_ROUTE} from "../../lib/m08/task-context";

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
function Field({id,label:text,value,onChange,type}:{id:string;label:string;value:string;onChange:(v:string)=>void;type?:string}){
 return <label className={styles.field} htmlFor={id}>{text}<input id={id} type={type??"text"} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
}
function Select({id,label:text,value,options,onChange,show}:{id:string;label:string;value:string;options:string[];onChange:(v:string)=>void;show:(v:string)=>string}){
 return <label className={styles.field} htmlFor={id}>{text}<select id={id} value={value} onChange={e=>onChange(e.target.value)}>{options.map(o=><option key={o} value={o}>{show(o)}</option>)}</select></label>;
}

type Review={checked:number;notChecked:number;more:boolean;held:{orderId:string;patientId:string;medication:string;reasonCode:string}[]};
export function MedicationWorkbench({screen}:{screen:MedicationScreen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();
 const t=useCallback((k:Key)=>dict[lang][k],[lang]);
 const [busy,setBusy]=useState(false);const [status,setStatus]=useState("");const [error,setError]=useState("");const [refusal,setRefusal]=useState("");
 const [patient,setPatient]=useState("");const [encounter,setEncounter]=useState("");const [order,setOrder]=useState("");
 const [rows,setRows]=useState<Row[]|null>(null);const [detail,setDetail]=useState<Detail|null>(null);const [recons,setRecons]=useState<Recon[]>([]);
 const [lines,setLines]=useState<Line[]>([blankLine()]);const [editor,setEditor]=useState<Editor>(blankEditor);const [created,setCreated]=useState<{orderId:string;version:number}|null>(null);
 const [override,setOverride]=useState("");const [action,setAction]=useState("HOLD");const [reasonCode,setReasonCode]=useState("");const [effectiveAt,setEffectiveAt]=useState("");const [rejectReason,setRejectReason]=useState("");
 // A command id survives a lost response, so a retry replays instead of acting twice (architecture T02).
 const pending=useRef<Record<string,string>>({});
 const router=useRouter();
 const [autoOrder,setAutoOrder]=useState("");
 const [savedEditor,setSavedEditor]=useState(()=>JSON.stringify(blankEditor()));
 useEffect(()=>{
  // Older links carried ?patient= / ?order=: honour them once, then scrub the identifiers from the address bar and history entry.
  const q=new URLSearchParams(location.search),legacy={patient:q.get("patient")??undefined,order:q.get("order")??undefined};
  if(q.has("patient")||q.has("order"))history.replaceState(history.state,"",location.pathname);
  const v=takeContext()??((legacy.patient||legacy.order)?legacy:null);
  if(v?.patient)setPatient(v.patient);
  if(v?.order){setOrder(v.order);if(screen==="M08-S04"||screen==="M08-S05"||screen==="M08-S06")setAutoOrder(v.order);}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const fail=(code:string)=>{if(isRefusalCode(code)){setRefusal(code);setStatus("");return;}setError(errorText(lang,code)===code.replaceAll("_"," ")?serverMessage(code,lang):errorText(lang,code));setStatus("");};
 const send=useCallback(async <T,>(key:string,route:string,body:Record<string,unknown>):Promise<T|null>=>{
  const commandId=pending.current[key]??(pending.current[key]=crypto.randomUUID());
  const r=await medicationCall<T>("POST",route,{commandId,...body});
  if(r.ok){delete pending.current[key];return r.data;}
  if(r.status!==0&&r.status!==503)delete pending.current[key];
  fail(r.error);return null;
 },[lang]);
 const run=async(work:()=>Promise<unknown>)=>{setBusy(true);setError("");setRefusal("");setStatus(t("loading"));try{await work();}finally{setBusy(false);setStatus(s=>s===t("loading")?"":s);}};
 const loadRows=()=>run(async()=>{const r=await medicationCall<{items:Row[]}>("GET",screen==="M08-S07"?"queue":"worklist");if(r.ok)setRows(r.data.items);else{setRows(null);fail(r.error);}});
 const [review,setReview]=useState<Review|null>(null);
 const contentReview=()=>run(async()=>{setReview(null);const r=await send<Review>("content-review","contentReview",{});if(r){setReview(r);const q=await medicationCall<{items:Row[]}>("GET","queue");if(q.ok)setRows(q.data.items);}});
 const loadDetail=async(id=order)=>{if(!uuid.test(id.trim()))return fail("not_found");const r=await medicationCall<Detail>("GET","detail/"+id.trim());if(r.ok)setDetail(r.data);else fail(r.error);};
 const loadRecons=async()=>{if(!uuid.test(patient.trim()))return setError(t("invalid"));const r=await medicationCall<{items:Recon[]}>("GET","reconciliations/"+patient.trim());if(r.ok)setRecons(r.data.items);else fail(r.error);};
 useEffect(()=>{if(screen==="M08-S01"||screen==="M08-S07")void loadRows();/* eslint-disable-next-line react-hooks/exhaustive-deps */},[screen]);
 useEffect(()=>{if(autoOrder){const id=autoOrder;setAutoOrder("");void run(()=>loadDetail(id));}/* eslint-disable-next-line react-hooks/exhaustive-deps */},[autoOrder]);
 // Unsaved prescription or reconciliation input: the browser asks before refresh/close, and the M08 links ask before leaving.
 const dirty=(screen==="M08-S03"&&JSON.stringify(editor)!==savedEditor)||(screen==="M08-S02"&&JSON.stringify(lines)!==JSON.stringify([blankLine()]));
 useEffect(()=>{
  if(!dirty)return;
  const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=LEAVE[lang];return LEAVE[lang];};
  window.addEventListener("beforeunload",guard);
  return()=>window.removeEventListener("beforeunload",guard);
 },[dirty,lang]);
 /** In-app navigation to another M08 task, carrying only an opaque id through the hand-off. */
 const go=(ctx:{order?:string;patient?:string}={})=>(e:MouseEvent)=>{
  if(dirty&&!window.confirm(LEAVE[lang])){e.preventDefault();return;}
  handOff(ctx);
 };
 const latest=detail?.assessments[0]??null;
 const set=(k:keyof Editor)=>(v:string)=>setEditor(e=>({...e,[k]:v}));
 const setLine=(i:number,patch:Partial<Line>)=>setLines(ls=>ls.map((l,n)=>n===i?{...l,...patch}:l));
 const orderLink=(id:string)=><Link href={here("M08-S05")} onClick={go({order:id})} data-m08-order-link="M08-S05" style={wrap}><ChevronRight className="icon-sm" aria-hidden="true"/>{t("open")}</Link>;
 const doseText=(q?:FhirQty)=>q?q.value+" "+q.code:"";

 const orderSummary=detail&&<dl className={styles.grid}>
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
  <div><dt>{t("prescriber")}</dt><dd style={wrap}>{detail.prescriberId}</dd></div>
  <div><dt>{t("highAlert")}</dt><dd>{detail.highAlert?t("yes"):t("no")}</dd></div>
  {detail.independentCheck&&<div><dt>{t("checkDone")}</dt><dd style={wrap}>{detail.independentCheck}</dd></div>}
 </dl>;
 const fulfilTable=(items:Fulfil[])=><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("ticket")}</th><th>{t("quantity")}</th><th>{t("decision")}</th><th>{t("dispensingStatus")}</th><th>{t("stopReason")}</th></tr></thead><tbody>{items.map(f=><tr key={f.ticketId}><td style={wrap}>{f.dispenseId}</td><td>{f.quantity} {f.unitCode}</td><td>{f.decision?label(lang,"dec",f.decision):"-"}{f.denialCode?" ("+f.denialCode+")":""}</td><td style={wrap}>{f.handedOverAt?<>{t("handedOver")}: <time dateTime={f.handedOverAt}>{showTime(f.handedOverAt)}</time><br/>{f.handedOverQuantity} {f.handedOverUnitCode}</>:t("handoverNotConfirmed")}</td><td>{f.stopReason??"-"}{f.stopReason&&!f.stopResolution?" - "+t("openStop"):""}</td></tr>)}</tbody></table></div>;
 const orderPicker=<div className={styles.panel}><div className={styles.grid}><Field id="md-order" label={t("order")} value={order} onChange={setOrder}/></div><div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={()=>void run(()=>loadDetail())}><RefreshCw aria-hidden="true"/>{busy?t("loading"):t("load")}</button></div></div>;

 return <main className={styles.root} lang={lang} data-screen-id={screen}>
  <div className={styles.head}><div><h1>{t(SCREENS.find(s=>s.id===screen)!.key)}</h1></div></div>
  {refusal&&<div role="alert"><RefusalState code={refusal}/></div>}
  <nav aria-label={lang==="fr"?"Prescriptions de médicaments":"Medication orders"} className={styles.nav}><ul className={styles.actions} style={{listStyle:"none",padding:0,margin:0}}>{SCREENS.map(s=><li key={s.id}>{s.id===screen?<strong data-m08-current={s.id} className="button"><NavIcon id={s.id}/>{t(s.key)}</strong>:<Link href={here(s.id)} onClick={go()} style={{gap:"var(--space-2)"}}><NavIcon id={s.id}/>{t(s.key)}</Link>}</li>)}</ul></nav>
  <div aria-live="polite" aria-atomic="true">{status&&<p className={styles.notice} role="status">{status}</p>}</div>
  {error&&<p role="alert" className={styles.warning}>{error}</p>}

  {(screen==="M08-S01"||screen==="M08-S07")&&<section className={styles.panel} aria-labelledby="md-list"><h2 id="md-list">{t(screen==="M08-S01"?"s01":"s07")}</h2>
   <div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={()=>void loadRows()}><RefreshCw aria-hidden="true"/>{busy?t("loading"):t("load")}</button></div>
   {screen==="M08-S07"&&<><p className={styles.muted}>{t("contentReviewHint")}</p><div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={()=>void contentReview()}><ClipboardCheck aria-hidden="true"/>{t("contentReview")}</button></div>
    {review&&<div role="status" data-content-review={review.notChecked===0&&!review.more?"complete":"incomplete"}><p>{t("crChecked")}: {review.checked} · {t("crHeld")}: {review.held.length} · {t("crNotChecked")}: {review.notChecked}{review.more?" · "+t("crMore"):""}</p>
     {review.held.length>0&&<ul>{review.held.map(h=><li key={h.orderId}>{h.medication} · {h.orderId} · {t(("cr_"+h.reasonCode) as Key)}</li>)}</ul>}</div>}</>}
   {!rows?<UnreadList reading={busy} failure={refusal?{code:refusal}:null}/>:rows.length===0?<p role="status" className={styles.muted}>{t("none")}</p>:<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t(screen==="M08-S07"?"affectedOrder":"medication")}</th><th>{t("status")}</th><th>{t("priority")}</th><th>{t(screen==="M08-S07"?"responsible":"prescriber")}</th><th>{t(screen==="M08-S07"?"changedInputs":"review")}</th><th>{t(screen==="M08-S07"?"reassess":"fulfilment")}</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.orderId}><td style={wrap}>{r.medication}<br/>{orderLink(r.orderId)}</td><td>{label(lang,"st",r.status)}</td><td>{stateLabel(r.priority,lang)}</td><td style={wrap}>{r.prescriberId}</td>
     <td>{screen==="M08-S07"?(r.changedInputs??[]).map(c=><div key={c.safetyRevision} style={wrap}>{c.safetyRevision}: {c.writerModule} {c.inputIds}</div>):(r.reviewRequired?t("yes"):t("no"))}</td>
     <td>{screen==="M08-S07"?<button className="button" type="button" disabled={busy} onClick={()=>void run(async()=>{const z=await send<{outcome:string}>("reassess-"+r.orderId,"reassess/"+r.orderId,{});if(z){setStatus(t("outcome")+": "+label(lang,"oc",z.outcome));const q=await medicationCall<{items:Row[]}>("GET","queue");if(q.ok)setRows(q.data.items);}})}><RotateCcw aria-hidden="true"/>{t("reassess")}</button>:(r.openStop?t("openStop"):"-")}</td></tr>)}</tbody></table></div>}</section>}

  {screen==="M08-S02"&&<>
   <section className={styles.panel}><div className={styles.grid}><Field id="md-p" label={t("patient")} value={patient} onChange={setPatient}/><Field id="md-e" label={t("encounter")} value={encounter} onChange={setEncounter}/></div>
    <div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={()=>void run(loadRecons)}><RefreshCw aria-hidden="true"/>{busy?t("loading"):t("load")}</button></div></section>
   {recons.map(r=><section key={r.reconciliationId} className={styles.panel}><h2>{label(lang,"st",r.status)} - {t("preparedBy")} <span style={wrap}>{r.preparedBy}</span></h2>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("source")}</th><th>{t("medication")}</th><th>{t("doseText")}</th><th>{t("lastDose")}</th><th>{t("discrepancy")}</th><th>{t("disposition")}</th></tr></thead><tbody>{r.lines.map(l=><tr key={l.lineNo}><td>{label(lang,"src",l.sourceType)}</td><td style={wrap}>{l.reportedText??l.formularyEntryId}</td><td style={wrap}>{l.doseText??"-"}</td><td>{l.lastDoseAt??"-"}</td><td style={wrap}>{l.discrepancy?l.discrepancyNote:t("no")}</td><td>{label(lang,"dis",l.disposition)}</td></tr>)}</tbody></table></div>
    {r.status==="SUBMITTED"&&<div className={styles.grid}><Field id={"md-rej-"+r.reconciliationId} label={t("reasonCode")} value={rejectReason} onChange={setRejectReason}/><div className={styles.actions}>
     <button className="button" type="button" disabled={busy} onClick={()=>void run(async()=>{if(await send("confirm-"+r.reconciliationId,"decide/"+r.reconciliationId,{decision:"CONFIRM"})){setStatus(t("saved"));await loadRecons();}})}><Check aria-hidden="true"/>{t("confirm")}</button>
     <button className="button" type="button" disabled={busy||!reasonPattern.test(rejectReason.trim())} onClick={()=>void run(async()=>{if(await send("reject-"+r.reconciliationId,"decide/"+r.reconciliationId,{decision:"REJECT",reasonCode:rejectReason.trim()})){setStatus(t("saved"));await loadRecons();}})}><X aria-hidden="true"/>{t("reject")}</button></div></div>}
   </section>)}
   <section className={styles.panel} aria-labelledby="md-lines"><h2 id="md-lines">{t("lines")}</h2>
    {lines.map((l,i)=><fieldset key={i} className={styles.grid}><legend>{i+1}</legend>
     <Select id={"l-s"+i} label={t("source")} value={l.sourceType} options={["REPORTED","PRESCRIBED","EXTERNAL"]} show={v=>label(lang,"src",v)} onChange={v=>setLine(i,{sourceType:v})}/>
     <Field id={"l-r"+i} label={t("reported")} value={l.reportedText} onChange={v=>setLine(i,{reportedText:v})}/>
     <Field id={"l-f"+i} label={t("formularyEntry")} value={l.formularyEntryId} onChange={v=>setLine(i,{formularyEntryId:v})}/>
     <Field id={"l-v"+i} label={t("formularyVersion")} value={l.formularyVersion} onChange={v=>setLine(i,{formularyVersion:v})}/>
     <Field id={"l-d"+i} label={t("doseText")} value={l.doseText} onChange={v=>setLine(i,{doseText:v})}/>
     <Field id={"l-t"+i} type="datetime-local" label={t("lastDose")} value={l.lastDoseAt} onChange={v=>setLine(i,{lastDoseAt:v})}/>
     <Field id={"l-src"+i} label={t("sourceRef")} value={l.sourceRef} onChange={v=>setLine(i,{sourceRef:v})}/>
     <label className={styles.field} htmlFor={"l-x"+i}><span><input id={"l-x"+i} type="checkbox" checked={l.discrepancy} onChange={e=>setLine(i,{discrepancy:e.target.checked})}/> {t("discrepancy")}</span></label>
     <Field id={"l-n"+i} label={t("discrepancyNote")} value={l.discrepancyNote} onChange={v=>setLine(i,{discrepancyNote:v})}/>
     <Select id={"l-p"+i} label={t("disposition")} value={l.disposition} options={["UNRESOLVED","CONTINUE","CHANGE","STOP"]} show={v=>label(lang,"dis",v)} onChange={v=>setLine(i,{disposition:v})}/>
     {lines.length>1&&<button className="button" type="button" onClick={()=>setLines(ls=>ls.filter((_,n)=>n!==i))}><Trash2 aria-hidden="true"/>{t("removeLine")}</button>}</fieldset>)}
    <div className={styles.actions}><button className="button" type="button" disabled={lines.length>=50} onClick={()=>setLines(ls=>[...ls,blankLine()])}><Plus aria-hidden="true"/>{t("addLine")}</button>
     <button className="button" type="button" disabled={busy} onClick={()=>void run(async()=>{const body=lines.map(lineBody);if(!uuid.test(patient.trim())||!uuid.test(encounter.trim())||body.some(b=>!b))return setError(t("invalid"));if(await send("prepare","prepare/"+patient.trim(),{encounterId:encounter.trim(),lines:body})){setStatus(t("saved"));setLines([blankLine()]);await loadRecons();}})}><Send aria-hidden="true"/>{t("prepare")}</button></div></section></>}

  {screen==="M08-S03"&&<section className={styles.panel} aria-labelledby="md-ed"><h2 id="md-ed">{t("s03")}</h2><div className={styles.grid}>
   <Field id="e-p" label={t("patient")} value={editor.patient} onChange={set("patient")}/><Field id="e-e" label={t("encounter")} value={editor.encounter} onChange={set("encounter")}/>
   <Field id="e-f" label={t("drug")} value={editor.entry} onChange={set("entry")}/><Field id="e-v" label={t("formularyVersion")} value={editor.entryVersion} onChange={set("entryVersion")}/>
   <Select id="e-pr" label={t("priority")} value={editor.priority} options={["routine","urgent","asap","stat"]} show={v=>v} onChange={set("priority")}/>
   <Field id="e-d" label={t("dose")} value={editor.dose} onChange={set("dose")}/><Field id="e-us" label={t("unitSystem")} value={editor.unitSystem} onChange={set("unitSystem")}/><Field id="e-uc" label={t("unitCode")} value={editor.unitCode} onChange={set("unitCode")}/>
   <Field id="e-rs" label={t("routeSystem")} value={editor.routeSystem} onChange={set("routeSystem")}/><Field id="e-rc" label={t("routeCode")} value={editor.routeCode} onChange={set("routeCode")}/>
   <Field id="e-fs" label={t("freqSystem")} value={editor.freqSystem} onChange={set("freqSystem")}/><Field id="e-fc" label={t("freqCode")} value={editor.freqCode} onChange={set("freqCode")}/>
   <label className={styles.field} htmlFor="e-an"><span><input id="e-an" type="checkbox" checked={editor.asNeeded} onChange={e=>setEditor(x=>({...x,asNeeded:e.target.checked}))}/> {t("asNeeded")}</span></label>
   <Field id="e-du" label={t("duration")} value={editor.duration} onChange={set("duration")}/><Field id="e-dus" label={t("unitSystem")} value={editor.durationSystem} onChange={set("durationSystem")}/><Field id="e-duc" label={t("durationUnit")} value={editor.durationUnit} onChange={set("durationUnit")}/>
   <Field id="e-q" label={t("dispenseQty")} value={editor.dispense} onChange={set("dispense")}/><Field id="e-qs" label={t("unitSystem")} value={editor.dispenseSystem} onChange={set("dispenseSystem")}/><Field id="e-qc" label={t("unitCode")} value={editor.dispenseUnit} onChange={set("dispenseUnit")}/>
   <Field id="e-i" label={t("indication")} value={editor.indication} onChange={set("indication")}/><Field id="e-dx" label={t("diagnosis")} value={editor.diagnosis} onChange={set("diagnosis")}/>
   <Field id="e-w" label={t("weight")} value={editor.weight} onChange={set("weight")}/><Field id="e-ws" label={t("unitSystem")} value={editor.weightSystem} onChange={set("weightSystem")}/><Field id="e-wu" label={t("weightUnit")} value={editor.weightUnit} onChange={set("weightUnit")}/>
  </div><div className={styles.actions}>
   <button className="button" type="button" disabled={busy} onClick={()=>void run(async()=>{const b=orderBody(editor);if(!b)return setError(t("invalid"));const z=created?await send<{orderId:string;version:number}>("revise","revise/"+created.orderId,{...b,ifVersion:created.version}):await send<{orderId:string;version:number}>("draft","draft",b);if(z){setCreated({orderId:z.orderId,version:z.version});setSavedEditor(JSON.stringify(editor));setStatus(t("saved"));}})}><Save aria-hidden="true"/>{t("saveDraft")}</button>
   <button className="button" type="button" disabled={busy||!created} onClick={()=>void run(async()=>{const z=await send<{outcome:string}>("assess","assess/"+created!.orderId,{ifVersion:created!.version});if(z){setStatus(t("outcome")+": "+label(lang,"oc",z.outcome));handOff({order:created!.orderId});router.push(here("M08-S04"));}})}><ShieldCheck aria-hidden="true"/>{t("requestAssessment")}</button></div></section>}

  {screen==="M08-S04"&&<MedicationSettings lang={lang==="fr"?"fr":"en"}/>}
  {screen==="M08-S04"&&<>{orderPicker}{detail&&<section className={styles.panel} aria-labelledby="md-rv"><h2 id="md-rv">{t("s04")}</h2>{orderSummary}
   {!latest?<p role="status">{t("noAssessment")}</p>:<>
    <h3>{t("freshness")}</h3><p>{t("outcome")}: {label(lang,"oc",latest.outcome)} ({t("safetyRevision")} {latest.safetyRevision})</p>
    {latest.inputVersions.every(i=>!i.missing&&!i.stale)?<p>{t("inputComplete")}</p>:<ul>{latest.inputVersions.filter(i=>i.missing||i.stale).map(i=><li key={i.inputId} style={wrap}>{i.inputId}: {i.missing?t("missing"):t("stale")}</li>)}</ul>}
    <h3>{t("findings")}</h3>{latest.findings.length===0?<p>{t("none")}</p>:<ul>{latest.findings.map((f,i)=><li key={i} style={wrap}>{f.code} ({f.severity}) {f.detailRef}</li>)}</ul>}
    <p>{t("ruleVersion")}: {latest.rulePackageVersion}<br/><span style={wrap}>{t("ruleHash")}: {latest.rulePackageHash}</span></p></>}
   <p>{t("reviewedRevision")}: {detail.currentRevision}</p>
   <div className={styles.grid}><Field id="md-ov" label={t("overrideReason")} value={override} onChange={setOverride}/></div>
   <div className={styles.actions}>
    <button className="button" type="button" disabled={busy||!latest} onClick={()=>void run(async()=>{if(await send("auth-"+detail.orderId+detail.version,"authorize/"+detail.orderId,{ifVersion:detail.version,basisRevision:detail.currentRevision,...(override.trim()?{overrideReasonCode:override.trim()}:{})})){setStatus(t("saved"));await loadDetail(detail.orderId);}})}><Check aria-hidden="true"/>{t("authorize")}</button>
    {detail.highAlert&&<button className="button" type="button" disabled={busy} onClick={()=>void run(async()=>{if(await send("check-"+detail.orderId+detail.version,"check/"+detail.orderId,{ifVersion:detail.version})){setStatus(t("saved"));await loadDetail(detail.orderId);}})}><UserCheck aria-hidden="true"/>{t("independentCheck")}</button>}
   </div></section>}</>}

  {screen==="M08-S05"&&<>{orderPicker}{detail&&<><section className={styles.panel} aria-labelledby="md-det"><h2 id="md-det">{t("signed")}</h2>{orderSummary}<div className={styles.actions}><Link href={here("M08-S06")} onClick={go({order:detail.orderId})} data-m08-target="M08-S06" className="button"><FilePen className="icon-md" aria-hidden="true"/>{t("requestChange")}</Link></div></section>
   <section className={styles.panel}><h2>{t("fulfilment")}</h2>{detail.fulfilment.length===0?<p>{t("none")}</p>:fulfilTable(detail.fulfilment)}</section>
   <section className={styles.panel}><h2>{t("administrations")}</h2><p role="status">{t("administrationsNA")}</p></section>
   <section className={styles.panel}><h2>{t("changes")}</h2><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("version")}</th><th>{t("status")}</th><th>{t("reasonCol")}</th><th>{t("effective")}</th><th>{t("recordedAt")}</th></tr></thead><tbody>{detail.versions.map(v=><tr key={v.version}><td>{v.version}</td><td>{label(lang,"st",v.status)}</td><td>{v.reasonCode??"-"}</td><td>{v.effectiveAt?showTime(v.effectiveAt):"-"}</td><td>{showTime(v.recordedAt)}</td></tr>)}</tbody></table></div></section></>}</>}

  {screen==="M08-S06"&&<>{orderPicker}{detail&&<section className={styles.panel} aria-labelledby="md-hold"><h2 id="md-hold">{t("s06")}</h2>{orderSummary}
   <h3>{t("pendingDispensing")}</h3>{detail.fulfilment.filter(f=>!f.decision).length===0?<p>{t("none")}</p>:fulfilTable(detail.fulfilment.filter(f=>!f.decision))}
   <h3>{t("releasedDoses")}</h3>{detail.fulfilment.filter(f=>f.decision==="AUTHORIZED_FOR_HANDOVER").length===0?<p>{t("none")}</p>:fulfilTable(detail.fulfilment.filter(f=>f.decision==="AUTHORIZED_FOR_HANDOVER"))}
   <div className={styles.grid}><Select id="md-act" label={t("action")} value={action} options={["HOLD","CANCEL","DISCONTINUE","COMPLETE"]} show={v=>label(lang,"act",v)} onChange={setAction}/><Field id="md-rc" label={t("reasonCode")} value={reasonCode} onChange={setReasonCode}/><Field id="md-eff" type="datetime-local" label={t("effectiveAt")} value={effectiveAt} onChange={setEffectiveAt}/></div>
   <div className={styles.actions}><button className="button" type="button" disabled={busy||!reasonPattern.test(reasonCode.trim())||!effectiveAt} onClick={()=>void run(async()=>{if(await send("tr-"+detail.orderId+detail.version+action,"transition/"+detail.orderId,{ifVersion:detail.version,action,reasonCode:reasonCode.trim(),effectiveAt:new Date(effectiveAt+"Z").toISOString()})){setStatus(t("saved"));await loadDetail(detail.orderId);}})}><Send aria-hidden="true"/>{t("submitChange")}</button></div></section>}</>}
 </main>;
}
