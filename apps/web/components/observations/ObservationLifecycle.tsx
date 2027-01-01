"use client";
import {useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {uuidV4} from "../../lib/uuid";
import {Ban,Check,Eraser,Languages,RotateCcw,Send,X} from "lucide-react";
import {stateLabel,observationStep} from "../../lib/clinical/server-message";
import {OutsideShell} from "../app-shell/ShellControls";
import {EncounterPicker,PatientPicker} from "../shared-pickers/pickers";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import "./observation-governance.css";
import {csrfHeader} from "../../lib/clinical-bff";
import {allReadings} from "../../lib/clinical/vitals-line.mjs";
import {observationReason} from "../../lib/observations/source-reasons.mjs";
import {FacilityDateTimeInput,Field,FormActions,FormSection,StateMessage,confirmAccessible,useConfirmDialog} from "../dashboards/kit";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {fullAddress,linkAddress} from "../../lib/patient-context/plain-address.ts";
import {PRESETS} from "./ObservationCapture";

/**
 * M06-S03 Observation verification and M06-S05 Observation correction. Writes go only to /observation-lifecycle,
 * which mirrors existing ObservationActions operations. The record service decides who may verify (never the author),
 * which state allows a transition, and records the audit trail. This component holds no threshold, unit list, plausibility rule or default.
 * It shows the recorded value as stored; a normalized value and device association are not exposed by the backend read model and are not invented here.
 */
type Phase="idle"|"loading"|"ready"|"saving"|"done"|"login"|"denied"|"held"|"refused"|"unavailable"|"invalid";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
type Row={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;replaces:string|null};
const t={
 en:{lang:"Français",clear:"Clear selection",
  idle:"Choose a patient and a visit.",loading:"Loading…",ready:"Choose a measurement, then the value to act on.",saving:"Saving…",done:"Recorded.",
  login:"Sign in to continue.",denied:"Not found, or your role does not allow this.",
  held:"Not applied: the record changed, this step is not allowed now, or you may not act on your own entry.",
  refused:"This request was not accepted. Nothing was changed.",unavailable:"The patient record could not be reached just now.",
  invalid:"Complete every required field.",partial:"Part of the correction was recorded. It stays unverified. Step:",code:"Measurement",value:"Recorded value",unit:"Unit",at:"Measurement time",status:"Status",replaces:"Correction",
  vTitle:"Observation verification",vNote:"Verify or reject a pending observation. The author may do it, unless your hospital asks for a second person. Corrections keep the original value. Nothing here is clinical approval.",
  verify:"Verify observation",reject:"Reject observation",recheck:"Request recheck",reason:"Reason (required to reject or request a recheck)",
  cTitle:"Observation correction",cNote:"A correction is a new observation that points to the original, which is kept. It needs independent verification before it is relied on.",
  corrected:"Corrected value",submit:"Submit correction",correctionReason:"Reason for the correction",
  verifyCorrection:"Verify correction",invTitle:"Invalidate a value",invalidate:"Invalidate the value",invReason:"Reason for invalidation",isCorrection:"Yes",history:"History of this value",pickMeasure:"Measurement",pickNone:"Choose a measurement",pickRow:"Recorded values",choose:"Choose",listFailed:"The recorded values could not be loaded.",listEmpty:"No value recorded for this measurement.",corrPick:"Correction to verify",invPick:"Value to invalidate",select:"Select…",confirmFor:"for",yes:"Confirm"},
 fr:{lang:"English",clear:"Effacer la sélection",
  idle:"Choisissez un patient et un séjour.",loading:"Chargement…",ready:"Choisissez une mesure, puis la valeur concernée.",saving:"Enregistrement…",done:"Enregistré.",
  login:"Connectez-vous pour continuer.",denied:"Introuvable, ou votre rôle ne le permet pas.",
  held:"Non appliqué : le dossier a changé, cette étape n’est pas permise maintenant, ou vous ne pouvez pas agir sur votre propre saisie.",
  refused:"Cette demande n’a pas été acceptée. Rien n’a été modifié.",unavailable:"Le dossier du patient n’a pas pu être consulté à l’instant.",
  invalid:"Renseignez chaque champ obligatoire.",partial:"Une partie de la correction est enregistrée. Elle reste non vérifiée. Étape :",
  code:"Mesure",value:"Valeur enregistrée",unit:"Unité",at:"Heure de mesure",status:"Statut",replaces:"Correction",
  vTitle:"Vérification d’observation",vNote:"Vérifiez ou rejetez une observation en attente. L’auteur peut le faire, sauf si votre hôpital demande une seconde personne. Les corrections conservent la valeur d’origine. Aucune approbation clinique ici.",
  verify:"Vérifier l’observation",reject:"Rejeter l’observation",recheck:"Demander un contrôle",reason:"Motif (obligatoire pour rejeter ou demander un contrôle)",
  cTitle:"Correction d’observation",cNote:"Une correction est une nouvelle observation qui renvoie à l’originale, conservée. Elle exige une vérification indépendante avant d’être utilisée.",
  corrected:"Valeur corrigée",submit:"Soumettre la correction",correctionReason:"Motif de la correction",
  verifyCorrection:"Vérifier la correction",invTitle:"Invalider une valeur",invalidate:"Invalider la valeur",invReason:"Motif de l’invalidation",isCorrection:"Oui",history:"Historique de cette valeur",pickMeasure:"Mesure",pickNone:"Choisir une mesure",pickRow:"Valeurs enregistrées",choose:"Choisir",listFailed:"Les valeurs enregistrées n’ont pas pu être chargées.",listEmpty:"Aucune valeur enregistrée pour cette mesure.",corrPick:"Correction à vérifier",invPick:"Valeur à invalider",select:"Sélectionner…",confirmFor:"pour",yes:"Confirmer"}
};
function phaseFor(status:number):Phase{return status===401?"login":status===403||status===404?"denied":status===409?"held":status===422?"refused":"unavailable";}
type Step={operation:string;inputs:Record<string,string>};

export type ObservationSelection={patient:string;encounter:string};
export type ObservationPaneProps={initialContext?:ObservationSelection|null;embedded?:boolean;externalBusy?:boolean;onBusyChange?:(busy:boolean)=>void;onCommandComplete?:()=>void;onAccessDenied?:()=>void;onClearContext?:()=>void;onContextGuard?:(guard:(()=>boolean|Promise<boolean>)|null)=>void};

/**
 * One chosen visit with its readings and commands. An answer that arrives after another patient was chosen is thrown away, and an answer about
 * another patient or visit is refused.
 */
function useEncounter(props:ObservationPaneProps={},lang="en"){
 const [patient,setPatientValue]=useState(""),[encounter,setEncounterValue]=useState(""),[revision,setRevision]=useState<number|null>(null);
 const [phase,setPhase]=useState<Phase>("idle"),[message,setMessage]=useState(""),[loadedFor,setLoadedFor]=useState(""),[generation,setGeneration]=useState(0);
 const epoch=useRef(0),pending=useRef(false),activeScope=useRef("");const scope=patient+"/"+encounter;activeScope.current=scope;
 const incoming=props.initialContext,contextMatches=incoming===undefined||!!incoming&&incoming.patient===patient&&incoming.encounter===encounter;
 const guard=useRef<()=>boolean|Promise<boolean>>(()=>true);
 const clear=useCallback(()=>{epoch.current++;setRevision(null);setLoadedFor("");setGeneration(n=>n+1);setMessage("");},[]);
 const changeContext=useCallback((nextPatient:string,nextEncounter:string)=>{if(pending.current)return;void Promise.resolve(guard.current()).then(ok=>{if(!ok||pending.current)return;clear();activeScope.current=nextPatient+"/"+nextEncounter;setPatientValue(nextPatient);setEncounterValue(nextEncounter);setPhase("idle");});},[clear]);
 const setPatient=(value:string)=>changeContext(value,"");const setEncounter=(value:string)=>changeContext(patient,value);
 const deny=useCallback((status:number)=>{if(status===401){setPhase("login");return;}clear();activeScope.current="/";setPatientValue("");setEncounterValue("");setPhase("denied");props.onAccessDenied?.();},[clear,props.onAccessDenied]);
 useForgetOnNewPerson(()=>deny(403));
 useEffect(()=>()=>{epoch.current++;},[]);
 const ids=uuid.test(patient)&&uuid.test(encounter),loaded=contextMatches&&!props.externalBusy&&loadedFor===scope&&revision!==null;
 const base="/api/clinical/longitudinal/"+patient+"/"+encounter;
 const load=useCallback(async()=>{
  if(pending.current||!contextMatches||props.externalBusy)return;if(!ids){setPhase("invalid");return;}
  const ticket=++epoch.current,requested=scope;setRevision(null);setLoadedFor("");setPhase("loading");setMessage("");
  try{
   const r=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(ticket!==epoch.current||activeScope.current!==requested)return;
   if(r.status!==200){if([401,403,404].includes(r.status))deny(r.status);else setPhase(phaseFor(r.status));return;}
   const j=await r.json();if(ticket!==epoch.current||activeScope.current!==requested)return;
   if(j.patientId!==patient||j.encounterId!==encounter||!Number.isSafeInteger(j.data?.revision)||j.data.revision<0){clear();setPhase("unavailable");return;}
   setRevision(j.data.revision);setLoadedFor(requested);setPhase("ready");
  }catch{if(ticket===epoch.current&&activeScope.current===requested)setPhase("unavailable");}
 },[base,ids,patient,encounter,scope,deny,clear,contextMatches,props.externalBusy]);
 useEffect(()=>{if(incoming===undefined)return;clear();activeScope.current=incoming?incoming.patient+"/"+incoming.encounter:"/";setPatientValue(incoming?.patient??"");setEncounterValue(incoming?.encounter??"");setPhase("idle");},[incoming?.patient,incoming?.encounter,clear]);
 useEffect(()=>{if(incoming&&contextMatches&&ids&&loadedFor!==scope&&phase==="idle")void load();},[incoming,contextMatches,ids,loadedFor,scope,phase,load]);
 useLayoutEffect(()=>{
  props.onBusyChange?.(phase==="loading"||phase==="saving");
  return ()=>props.onBusyChange?.(false);
 },[phase,props.onBusyChange]);
 /** Existing lifecycle steps are authorised by the record service and use only the loaded encounter revision. */
 const run=useCallback(async(steps:Step[],partial:string):Promise<boolean>=>{
  if(pending.current)return false;
  if(!loaded||revision===null||activeScope.current!==scope){setPhase("invalid");return false;}
  pending.current=true;setPhase("saving");setMessage("");const requested=scope;let rev=revision;
  try{
   for(let i=0;i<steps.length;i++){
    try{
     const r=await fetch(base+"/observation-lifecycle",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({commandId:uuidV4(),expectedRevision:rev,operation:steps[i].operation,inputs:steps[i].inputs})});
     if(activeScope.current!==requested)return false;
     if(r.status!==200){if([401,403,404].includes(r.status)){deny(r.status);return false;}const why=await observationReason(r,lang);if(activeScope.current!==requested)return false;if(i>0){setPhase("unavailable");setMessage(partial+" "+observationStep(steps[i].operation,lang)+(why?". "+why:""));setRevision(rev);return false;}setPhase(phaseFor(r.status));setMessage(why);return false;}
     const j=await r.json();if(!Number.isSafeInteger(j.revision)||j.revision<1){setPhase("unavailable");return false;}rev=j.revision;
    }catch{setPhase("unavailable");if(i>0)setMessage(partial+" "+observationStep(steps[i].operation,lang));return false;}
   }
   setRevision(rev);setPhase("done");setMessage(String(rev));props.onCommandComplete?.();return true;
  }finally{pending.current=false;}
 },[base,revision,loaded,scope,deny,props.onCommandComplete,lang]);
 const inspect=useCallback(async(id:string):Promise<Row[]|null>=>{
  if(pending.current)return null;if(!ids||!loaded||!uuid.test(id)){setPhase("invalid");return null;}
  const ticket=++epoch.current,requested=scope;setPhase("loading");setMessage("");
  try{
   const r=await fetch(base+"/observations/"+id+"/lineage",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(ticket!==epoch.current||activeScope.current!==requested)return null;
   if(r.status!==200){if([401,403,404].includes(r.status))deny(r.status);else setPhase(phaseFor(r.status));return null;}
   const j=await r.json();if(ticket!==epoch.current||activeScope.current!==requested)return null;
   const rows=j.data?.lineage;if(j.patientId!==patient||j.encounterId!==encounter||!Array.isArray(rows)||!rows.some((x:Row)=>x.id===id)){clear();setPhase("unavailable");return null;}
   setPhase("ready");return rows as Row[];
  }catch{if(ticket===epoch.current&&activeScope.current===requested)setPhase("unavailable");return null;}
 },[base,ids,loaded,scope,patient,encounter,deny,clear]);
 const cancelInspect=()=>{epoch.current++;};
 return {patient,setPatient,encounter,setEncounter,revision,setRevision,phase,setPhase,message,setMessage,ids,load,run,inspect,loaded,generation,cancelInspect,changeContext,guard,props,pending};
}

/** Asks before unsaved input is lost by a link, a reload or another patient. While a save is running the change is refused. */
function useDraftGuard(e:ReturnType<typeof useEncounter>,dirty:boolean,lang:"en"|"fr"){
 const latest=useRef({dirty,busy:false,lang});latest.current={dirty,busy:e.phase==="saving"||e.phase==="loading"||!!e.props.externalBusy,lang};
 const confirmChange=useCallback(():Promise<boolean>=>{
  const state=latest.current;
  if(e.pending.current||state.busy)return Promise.resolve(false);
  if(!state.dirty)return Promise.resolve(true);
  return confirmAccessible(state.lang==="fr"?"Abandonner les modifications non enregistrées ?":"Discard unsaved changes?",state.lang);
 },[e.pending]);
 e.guard.current=confirmChange;
 // "Change patient" of the reader above asks the same question as this pane: a refusal without a word would look like a dead button.
 useEffect(()=>{e.props.onContextGuard?.(confirmChange);return()=>e.props.onContextGuard?.(null);},[e.props.onContextGuard,confirmChange]);
 useEffect(()=>{const unload=(event:BeforeUnloadEvent)=>{if(latest.current.dirty||latest.current.busy){event.preventDefault();event.returnValue="";}};const navigate=(event:MouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;const anchor=(event.target as Element|null)?.closest?.("a[href]");if(!(anchor instanceof HTMLAnchorElement)||anchor.hasAttribute("download")||anchor.target&&anchor.target!=="_self")return;const next=linkAddress(anchor);if(next.origin===location.origin&&next.pathname===fullAddress().pathname&&next.search===fullAddress().search&&next.hash)return;if(e.pending.current||latest.current.busy){event.preventDefault();event.stopImmediatePropagation();return;}if(latest.current.dirty){event.preventDefault();event.stopImmediatePropagation();const href=anchor.href;void confirmChange().then(ok=>{if(ok)window.location.assign(href);});}};window.addEventListener("beforeunload",unload);document.addEventListener("click",navigate,true);return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",navigate,true);};},[confirmChange,e.pending]);
}
/** The patient and visit choice, shown only when no page above has already chosen them. */
function Context({e,x,lang}:{e:ReturnType<typeof useEncounter>;x:typeof t.en;lang:"en"|"fr"}){
 const {embedded}=e.props,{ids,phase,loaded,load}=e;
 // Standing alone, the visit loads as soon as a patient and a visit are chosen. Embedded, the reader above supplies both.
 useEffect(()=>{if(!embedded&&ids&&phase==="idle"&&!loaded)void load();},[embedded,ids,phase,loaded,load]);
 const shown=phase==="loading"||phase==="login"||phase==="denied"||(phase==="unavailable"&&!e.message);
 return <>
  {!embedded&&<div className="syn-m06-context"><PatientPicker id="obsl-patient" lang={lang} value={e.patient} onChange={e.setPatient}/>
   <EncounterPicker id="obsl-encounter" lang={lang} patient={e.patient} value={e.encounter} onChange={e.setEncounter}/></div>}
  {(e.patient||e.encounter)&&<div className="syn-m06-actions">
   <button type="button" className="button button-secondary" onClick={()=>{if(embedded){void Promise.resolve(e.guard.current()).then(ok=>{if(ok)e.props.onClearContext?.();});}else e.changeContext("","");}}><Eraser aria-hidden="true"/>{x.clear}</button>
  </div>}
  {phase==="loading"&&<StateMessage kind="loading" message={x.loading} lang={lang}/>}
  {(phase==="login"||phase==="denied")&&<StateMessage kind={phase} message={x[phase]} lang={lang}/>}
  {phase==="unavailable"&&<StateMessage kind="error" message={x.unavailable} onRetry={()=>{void load();}} lang={lang}/>}
  <div role="status" aria-live="polite" data-m06-lifecycle-status={phase}>{shown?"":phase==="unavailable"?"":x[phase]}{phase!=="done"&&e.message&&<span> {e.message}</span>}</div>
 </>;
}
/* What belongs to the visit before is emptied (e.generation) before the new page is shown: done later, it could wipe a choice made at once. */
/** The recorded values of one measurement, to pick the one to act on. Staff never type a record reference. */
function Chooser({e,x,lang,value,onChoose}:{e:ReturnType<typeof useEncounter>;x:typeof t.en;lang:"en"|"fr";value:string;onChoose:(id:string)=>void}){
 const [code,setCode]=useState(""),[list,setList]=useState<Row[]>([]),[state,setState]=useState<"idle"|"loading"|"ready"|"failed">("idle"),[turn,setTurn]=useState(0);
 const url=e.loaded&&code?"/api/clinical/longitudinal/"+e.patient+"/"+e.encounter:"";
 useLayoutEffect(()=>{setCode("");},[e.generation]);
 useEffect(()=>{
  if(!url){setList([]);setState("idle");return;}
  let live=true;setState("loading");
  // Every page: the reading to act on is most often the newest one, and it stands on the last page.
  allReadings(url,code,async a=>{const r=await fetch(a,{credentials:"same-origin",cache:"no-store",redirect:"error"});return r.status===200?r.json():null;}).then(rows=>{
   if(!live)return;
   if(!rows){setList([]);setState("failed");return;}
   setList(rows as unknown as Row[]);setState("ready");
  }).catch(()=>{if(live){setList([]);setState("failed");}});
  return()=>{live=false;};
 },[url,code,e.revision,turn]);
 return <div className="syn-m06-plain">
  <label>{x.pickMeasure}<select value={code} onChange={ev=>{setCode(ev.target.value);onChoose("");}}><option value="">{x.pickNone}</option>{PRESETS.map(p=><option key={p[0]} value={p[0]}>{lang==="fr"?p[3]:p[2]}</option>)}</select></label>
  {state==="loading"&&<StateMessage kind="loading" message={x.loading} lang={lang}/>}
  {state==="failed"&&<StateMessage kind="error" message={x.listFailed} onRetry={()=>setTurn(n=>n+1)} lang={lang}/>}
  {state==="ready"&&list.length===0&&<StateMessage kind="empty" message={x.listEmpty} lang={lang}/>}
  {list.length>0&&<div className="syn-m06-scroll"><table className="list-rows"><caption>{x.pickRow}</caption><thead><tr><th scope="col">{x.value}</th><th scope="col">{x.unit}</th><th scope="col">{x.at}</th><th scope="col">{x.status}</th><th scope="col"><span className="visually-hidden">{x.choose}</span></th></tr></thead>
   <tbody>{list.map(r=><tr key={r.id} data-chosen={r.id===value||undefined}><td>{r.value}</td><td>{r.unit}</td><td><time dateTime={r.measuredAt}>{showTime(r.measuredAt)}</time></td><td>{stateLabel(r.status,lang)}</td>
    <td data-action=""><button type="button" className="button button-secondary" aria-pressed={r.id===value} onClick={()=>onChoose(r.id)}><Check aria-hidden="true"/>{x.choose}</button></td></tr>)}</tbody></table></div>}
 </div>;
}
const measureName=(code:string,lang:string)=>{const p=PRESETS.find(q=>q[0]===code);return p?(lang==="fr"?p[3]:p[2]):code;};
function Lineage({rows,x,lang="en"}:{rows:Row[];x:typeof t.en;lang?:string}){
 return <div className="syn-m06-scroll"><table className="list-rows"><caption>{x.history}</caption><thead><tr><th scope="col">{x.code}</th><th scope="col">{x.value}</th><th scope="col">{x.unit}</th>
  <th scope="col">{x.at}</th><th scope="col">{x.status}</th><th scope="col">{x.replaces}</th></tr></thead>
  <tbody>{rows.map(r=><tr key={r.id}><td>{measureName(r.code,lang)}</td><td>{r.value}</td><td>{r.unit}</td><td><time dateTime={r.measuredAt}>{showTime(r.measuredAt)}</time></td><td>{stateLabel(r.status,lang)}</td><td>{r.replaces?x.isCorrection:"—"}</td></tr>)}</tbody></table></div>;
}

/** Verifies readings that were entered but not yet confirmed. The clinical service decides who may verify. */
export function ObservationVerification(props:ObservationPaneProps={}){
 const [lang,setLang]=useShellLanguage(),x=t[lang];
 const e=useEncounter(props,lang);
 const {ask,dialog}=useConfirmDialog(lang),nameOf=usePatientNames([e.patient]);useFacilityProfile();
 const [obs,setObs]=useState(""),[reason,setReason]=useState(""),[rows,setRows]=useState<Row[]>([]);
 const busy=e.phase==="loading"||e.phase==="saving"||!!props.externalBusy;
 const ready=e.loaded&&uuid.test(obs);
 useDraftGuard(e,!!(obs||reason),lang);
 useLayoutEffect(()=>{setObs("");setReason("");setRows([]);},[e.generation]);
 const choose=(id:string)=>{e.cancelInspect();setRows([]);setObs(id);if(id)void e.inspect(id).then(r=>{if(r)setRows(r);});};
 const act=useCallback(async(label:string,operation:string,needsReason:boolean)=>{
  const why=reason.trim();
  if(!ready||(needsReason&&!why)){e.setPhase("invalid");return;}
  if(!await ask({title:label,message:label+" "+x.confirmFor+" "+nameOf(e.patient)+(lang==="fr"?" ?":"?"),confirmLabel:x.yes,tone:"primary"}))return;
  const ok=await e.run([{operation,inputs:needsReason?{observationId:obs,reason:why}:{observationId:obs}}],"");
  if(ok){const r=await e.inspect(obs);if(r){setRows(r);e.setPhase("done");}}
 },[ready,reason,obs,e,ask,nameOf,lang,x]);
 return <section className="syn-m06" lang={lang} aria-labelledby="m06-v-h" data-real-screen-id="M06-S03">
  <header><h2 id="m06-v-h">{x.vTitle}</h2><OutsideShell><button type="button" className="button button-secondary" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  <p role="note" className="text-helper">{x.vNote}</p>
  <fieldset className="syn-m06-plain" disabled={busy}>
  <Context lang={lang} e={e} x={x}/>
  {e.loaded&&<>
   <Chooser e={e} x={x} lang={lang} value={obs} onChoose={choose}/>
   {rows.length>0&&<Lineage rows={rows} x={x} lang={lang}/>}
   {ready&&<><label>{x.reason}<input value={reason} onChange={ev=>setReason(ev.target.value)} maxLength={512} autoComplete="off"/></label>
   <div className="syn-m06-actions">
    <button type="button" className="button button-primary" disabled={busy} onClick={()=>{void act(x.verify,"observation.verify",false);}}><Check aria-hidden="true"/>{x.verify}</button>
    <button type="button" className="button button-secondary" disabled={busy} onClick={()=>{void act(x.reject,"observation.reject",true);}}><X aria-hidden="true"/>{x.reject}</button>
    <button type="button" className="button button-secondary" disabled={busy} onClick={()=>{void act(x.recheck,"observation.request_recheck",true);}}><RotateCcw aria-hidden="true"/>{x.recheck}</button>
   </div></>}</>}
 </fieldset>
 {dialog}
 </section>;
}

/** Corrects a reading or marks it as invalid, always with a reason. The first value is kept in the history; nothing is overwritten. */
export function ObservationCorrection(props:ObservationPaneProps={}){
 const [lang,setLang]=useShellLanguage(),x=t[lang];
 const e=useEncounter(props,lang);
 const {ask,dialog}=useConfirmDialog(lang),nameOf=usePatientNames([e.patient]);useFacilityProfile();
 const [prior,setPrior]=useState(""),[rows,setRows]=useState<Row[]>([]);
 const [value,setValue]=useState(""),[at,setAt]=useState(""),[why,setWhy]=useState("");
 const [corr,setCorr]=useState(""),[invId,setInvId]=useState(""),[invWhy,setInvWhy]=useState("");
 const busy=e.phase==="loading"||e.phase==="saving"||!!props.externalBusy;
 useLayoutEffect(()=>{setPrior("");setRows([]);setValue("");setAt("");setWhy("");setCorr("");setInvId("");setInvWhy("");},[e.generation]);
 useDraftGuard(e,!!(prior||value||at||why||corr||invId||invWhy),lang);
 const draft=useRef<{key:string;id:string}|null>(null);
 const original=rows.find(r=>r.id===prior)??null;
 const complete=e.loaded&&original!==null&&value.trim()&&at&&why.trim();
 const choose=(id:string)=>{e.cancelInspect();setRows([]);setPrior(id);setCorr("");setInvId("");if(id)void e.inspect(id).then(r=>{if(r)setRows(r);});};
 const sure=(label:string)=>ask({title:label,message:label+" "+x.confirmFor+" "+nameOf(e.patient)+(lang==="fr"?" ?":"?"),confirmLabel:x.yes,tone:"primary"});
 const rowLabel=(r:Row)=>r.value+" "+r.unit+" · "+showTime(r.measuredAt)+" · "+stateLabel(r.status,lang);
 const submit=useCallback(async()=>{
  if(!complete||!original){e.setPhase("invalid");return;}
  const measured=new Date(at);
  if(!Number.isFinite(measured.getTime())){e.setPhase("invalid");return;}
  // The same draft keeps its id when it is submitted again, so a critical value whose alert answer was lost raises no second alert.
  const key=original.id+"|"+measured.toISOString()+"|"+value.trim();
  if(draft.current?.key!==key)draft.current={key,id:uuidV4()};
  const observationId=draft.current.id;
  const ok=await e.run([
   {operation:"observation.capture_correction",inputs:{observationId,priorId:original.id,code:original.code,unit:original.unit,value:value.trim(),measuredAt:measured.toISOString()}},
   {operation:"observation.add_metadata",inputs:{observationId,key:"correction-reason",metadata:why.trim()}},
   {operation:"observation.attach_source",inputs:{observationId,source:"MANUAL_ENTRY"}},
   {operation:"observation.request_verification",inputs:{observationId}}
  ],x.partial);
  if(ok){setCorr(observationId);setValue("");setWhy("");const r=await e.inspect(original.id);if(r){setRows(r);e.setPhase("done");}}
 },[complete,original,at,value,why,e,x.partial]);
 const corrections=rows.filter(r=>r.replaces);
 return <section className="syn-m06" lang={lang} aria-labelledby="m06-c-h" data-real-screen-id="M06-S05">
  <header><h2 id="m06-c-h">{x.cTitle}</h2><OutsideShell><button type="button" className="button button-secondary" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  <p role="note" className="text-helper">{x.cNote}</p>
  <fieldset className="syn-m06-plain" disabled={busy}>
  <Context lang={lang} e={e} x={x}/>
  {e.loaded&&<>
   <Chooser e={e} x={x} lang={lang} value={prior} onChoose={choose}/>
   {rows.length>0&&<Lineage rows={rows} x={x} lang={lang}/>}
   {original&&<form className="form-stack" noValidate onSubmit={ev=>{ev.preventDefault();void sure(x.submit).then(ok=>{if(ok)void submit();});}} aria-label={x.cTitle}>
    <FormSection legend={x.cTitle} columns={2}>
     <dl className="field-wide"><dt>{x.code}</dt><dd>{measureName(original.code,lang)}</dd><dt>{x.unit}</dt><dd>{original.unit}</dd><dt>{x.value}</dt><dd>{original.value}</dd></dl>
     <Field label={x.corrected} lang={lang} required><input value={value} maxLength={256} inputMode="decimal" onChange={ev=>setValue(ev.target.value)} autoComplete="off"/></Field>
     <FacilityDateTimeInput label={x.at} lang={lang} value={at} onChange={setAt}/>
     <Field label={x.correctionReason} lang={lang} required wide><input value={why} maxLength={512} onChange={ev=>setWhy(ev.target.value)} autoComplete="off"/></Field>
    </FormSection>
    <FormActions primary={x.submit} icon={<Send aria-hidden="true"/>} busy={e.phase==="saving"} busyLabel={x.saving} disabled={busy||!complete}/>
   </form>}
   {corrections.length>0&&<form className="form-stack" noValidate onSubmit={ev=>{ev.preventDefault();if(!uuid.test(corr)){e.setPhase("invalid");return;}void sure(x.verifyCorrection).then(ok=>{if(ok)void e.run([{operation:"observation.verify_correction",inputs:{observationId:corr}}],"");});}} aria-label={x.verifyCorrection}>
    <FormSection legend={x.verifyCorrection}>
     <Field label={x.corrPick} lang={lang} required><select value={corr} onChange={ev=>setCorr(ev.target.value)}><option value="">{x.select}</option>{corrections.map(r=><option key={r.id} value={r.id}>{rowLabel(r)}</option>)}</select></Field>
    </FormSection>
    <div className="syn-m06-actions"><button type="submit" className="button button-secondary" disabled={busy||!uuid.test(corr)}><Check aria-hidden="true"/>{x.verifyCorrection}</button></div>
   </form>}
   {rows.length>0&&<form className="form-stack" noValidate onSubmit={ev=>{ev.preventDefault();if(!uuid.test(invId)||!invWhy.trim()){e.setPhase("invalid");return;}void ask({title:x.invalidate,message:x.invalidate+" "+x.confirmFor+" "+nameOf(e.patient)+(lang==="fr"?" ?":"?"),confirmLabel:x.yes,tone:"danger"}).then(ok=>{if(ok)void e.run([{operation:"observation.invalidate",inputs:{observationId:invId,reason:invWhy.trim()}}],"");});}} aria-label={x.invTitle}>
    <FormSection legend={x.invTitle} columns={2}>
     <Field label={x.invPick} lang={lang} required><select value={invId} onChange={ev=>setInvId(ev.target.value)}><option value="">{x.select}</option>{rows.map(r=><option key={r.id} value={r.id}>{rowLabel(r)}</option>)}</select></Field>
     <Field label={x.invReason} lang={lang} required><input value={invWhy} maxLength={512} onChange={ev=>setInvWhy(ev.target.value)} autoComplete="off"/></Field>
    </FormSection>
    <div className="syn-m06-actions"><button type="submit" className="button button-danger" disabled={busy||!uuid.test(invId)||!invWhy.trim()}><Ban aria-hidden="true"/>{x.invalidate}</button></div>
   </form>}</>}
 </fieldset>
 {dialog}
 </section>;
}
