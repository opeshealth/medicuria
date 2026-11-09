"use client";
import {useCallback,useState} from "react";
import Link from "next/link";
import "./observation-governance.css";
import {csrfHeader} from "../../lib/clinical-bff";

/** M06-S01 Observation capture. Writes only through the strict BFF; the backend decides admission, quarantine and escalation.
 * No clinical threshold, unit list or default policy exists in this component. */
type Phase="idle"|"loading"|"ready"|"saving"|"done"|"login"|"denied"|"held"|"refused"|"unavailable"|"invalid";
type Kind="numeric"|"text"|"categorical";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
const SOURCES=["MANUAL_ENTRY","PATIENT_REPORTED","DEVICE_VERIFIED"] as const;
const t={
 en:{title:"Observation capture",patient:"Patient UUID",encounter:"Encounter UUID",load:"Load encounter",clear:"Clear patient context",code:"Observation code",
  kind:"Value type",numeric:"Numeric",text:"Text",categorical:"Categorical",value:"Value",unit:"Unit",at:"Measurement time",method:"Method / context",
  source:"Source",MANUAL_ENTRY:"Manual entry",PATIENT_REPORTED:"Patient reported",DEVICE_VERIFIED:"Device verified",detail:"Source detail (optional)",device:"Device identifier",
  submit:"Record observation",idle:"No encounter loaded",loading:"Loading",ready:"Encounter loaded. A second person verifies before the value is relied on.",saving:"Submitting",
  done:"Observation recorded and sent for verification at revision",login:"Staff authentication required",denied:"Not found, or your role is not permitted",
  held:"Not recorded: the value was held for second-person review or the record changed. Reload before retrying.",refused:"The server refused this observation. Nothing was recorded.",
  unavailable:"Clinical source is not connected or returned an invalid record. Nothing was saved.",invalid:"Enter valid identifiers and complete every required field",
  partial:"Recorded, but a follow-up step did not complete. The observation stays unverified. Step:",
  note:"The server decides admission, plausibility and quarantine from reviewed policies. Nothing here is clinical approval.",lang:"Français"},
 fr:{title:"Saisie d’observation",patient:"UUID du patient",encounter:"UUID de la consultation",load:"Charger la consultation",clear:"Effacer le contexte patient",code:"Code d’observation",
  kind:"Type de valeur",numeric:"Numérique",text:"Texte",categorical:"Catégoriel",value:"Valeur",unit:"Unité",at:"Heure de mesure",method:"Méthode / contexte",
  source:"Source",MANUAL_ENTRY:"Saisie manuelle",PATIENT_REPORTED:"Déclarée par le patient",DEVICE_VERIFIED:"Appareil vérifié",detail:"Détail de la source (facultatif)",device:"Identifiant de l’appareil",
  submit:"Enregistrer l’observation",idle:"Aucune consultation chargée",loading:"Chargement",ready:"Consultation chargée. Une seconde personne vérifie avant que la valeur soit utilisée.",saving:"Envoi",
  done:"Observation enregistrée et envoyée en vérification à la révision",login:"Authentification du personnel requise",denied:"Introuvable, ou votre rôle n’est pas autorisé",
  held:"Non enregistrée : la valeur est retenue pour revue par une seconde personne ou le dossier a changé. Rechargez avant de réessayer.",refused:"Le serveur a refusé cette observation. Rien n’a été enregistré.",
  unavailable:"Source clinique non connectée ou dossier invalide. Rien n’a été enregistré.",invalid:"Saisir des identifiants valides et tous les champs requis",
  partial:"Enregistrée, mais une étape de suivi n’a pas abouti. L’observation reste non vérifiée. Étape :",
  note:"Le serveur décide de l’admission, de la plausibilité et de la mise en quarantaine selon des politiques révisées. Aucune approbation clinique ici.",lang:"English"}
};
type Step={operation:string;inputs:Record<string,string>};
export default function ObservationCapture(){
 const [lang,setLang]=useState<"en"|"fr">("en"),x=t[lang];
 const [patient,setPatient]=useState(""),[encounter,setEncounter]=useState("");
 const [revision,setRevision]=useState<number|null>(null);
 const [code,setCode]=useState(""),[kind,setKind]=useState<Kind>("numeric"),[value,setValue]=useState(""),[unit,setUnit]=useState(""),[at,setAt]=useState("");
 const [method,setMethod]=useState(""),[source,setSource]=useState<(typeof SOURCES)[number]>("MANUAL_ENTRY"),[detail,setDetail]=useState(""),[device,setDevice]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[message,setMessage]=useState("");
 const ids=uuid.test(patient)&&uuid.test(encounter);
 const base="/api/clinical/longitudinal/"+patient+"/"+encounter;
 const busy=phase==="loading"||phase==="saving";
 const load=useCallback(async()=>{
  if(!ids){setPhase("invalid");return;}
  setPhase("loading");setMessage("");
  try{
   const r=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status===401){setPhase("login");return;}
   if(r.status===403||r.status===404){setPhase("denied");return;}
   if(r.status!==200){setPhase("unavailable");return;}
   const j=await r.json();
   if(j.patientId!==patient||j.encounterId!==encounter||!Number.isSafeInteger(j.data?.revision)){setPhase("unavailable");return;}
   setRevision(j.data.revision);setPhase("ready");
  }catch{setPhase("unavailable");}
 },[base,ids,patient,encounter]);
 const complete=ids&&revision!==null&&code.trim()&&value.trim()&&unit.trim()&&at&&(source!=="DEVICE_VERIFIED"||device.trim());
 const submit=useCallback(async()=>{
  if(!complete||revision===null){setPhase("invalid");return;}
  const measured=new Date(at);
  if(!Number.isFinite(measured.getTime())){setPhase("invalid");return;}
  const observationId=crypto.randomUUID();
  const op=kind==="numeric"?"observation.capture_numeric":kind==="text"?"observation.capture_text":"observation.capture_categorical";
  const steps:Step[]=[{operation:op,inputs:{observationId,code:code.trim(),unit:unit.trim(),value:value.trim(),measuredAt:measured.toISOString()}}];
  if(source==="DEVICE_VERIFIED")steps.push({operation:"observation.attach_device",inputs:{observationId,device:device.trim()}});
  steps.push({operation:"observation.attach_source",inputs:{observationId,source:detail.trim()?source+":"+detail.trim():source}});
  if(method.trim())steps.push({operation:"observation.record_context",inputs:{observationId,context:method.trim()}});
  steps.push({operation:"observation.request_verification",inputs:{observationId}});
  setPhase("saving");setMessage("");
  let rev=revision;
  for(let i=0;i<steps.length;i++){
   try{
    const r=await fetch(base+"/observation-commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
     headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
     body:JSON.stringify({commandId:crypto.randomUUID(),expectedRevision:rev,operation:steps[i].operation,inputs:steps[i].inputs})});
    if(r.status===401){setPhase("login");return;}
    if(r.status===403||r.status===404){setPhase("denied");return;}
    if(r.status!==200){
     const first=i===0;
     if(!first){setPhase("unavailable");setMessage(x.partial+" "+steps[i].operation);setRevision(rev);return;}
     setPhase(r.status===409?"held":r.status===422?"refused":"unavailable");return;
    }
    const j=await r.json();
    if(!Number.isSafeInteger(j.revision)||j.revision<1){setPhase("unavailable");return;}
    rev=j.revision;
   }catch{setPhase("unavailable");if(i>0)setMessage(x.partial+" "+steps[i].operation);return;}
  }
  setRevision(rev);setValue("");setPhase("done");setMessage(String(rev));
 },[complete,revision,at,kind,code,unit,value,source,device,detail,method,base,x.partial]);
 const status=phase==="done"?x.done+" "+message:phase==="ready"?x.ready:x[phase];
 return <main className="syn-m06" lang={lang} data-real-screen-id="M06-S01">
  <nav><Link href="/workforce/clinical">←</Link> <strong>M06-S01</strong></nav>
  <header><h1>{x.title}</h1>
   <button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}>{x.lang}</button></header>
  <p role="note">{x.note}</p>
  <form noValidate onSubmit={e=>{e.preventDefault();void load();}}>
   <label>{x.patient}<input value={patient} onChange={e=>setPatient(e.target.value.trim().toLowerCase())} maxLength={36} autoComplete="off" spellCheck={false}/></label>
   <label>{x.encounter}<input value={encounter} onChange={e=>setEncounter(e.target.value.trim().toLowerCase())} maxLength={36} autoComplete="off" spellCheck={false}/></label>
   <div className="syn-m06-actions">
    <button type="submit" disabled={busy}>{x.load}</button>
    <button type="button" onClick={()=>{setPatient("");setEncounter("");setRevision(null);setValue("");setPhase("idle");setMessage("");}}>{x.clear}</button>
   </div>
  </form>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{status}{phase!=="done"&&message&&<span> {message}</span>}</div>
  {revision!==null&&<form noValidate onSubmit={e=>{e.preventDefault();void submit();}} aria-label={x.title}>
   <label>{x.code}<input value={code} maxLength={128} onChange={e=>setCode(e.target.value)} autoComplete="off"/></label>
   <label>{x.kind}<select value={kind} onChange={e=>setKind(e.target.value as Kind)}>
    <option value="numeric">{x.numeric}</option><option value="text">{x.text}</option><option value="categorical">{x.categorical}</option></select></label>
   <label>{x.value}<input value={value} maxLength={256} inputMode={kind==="numeric"?"decimal":"text"} onChange={e=>setValue(e.target.value)} autoComplete="off"/></label>
   <label>{x.unit}<input value={unit} maxLength={64} onChange={e=>setUnit(e.target.value)} autoComplete="off"/></label>
   <label>{x.at}<input type="datetime-local" value={at} onChange={e=>setAt(e.target.value)}/></label>
   <label>{x.method}<input value={method} maxLength={256} onChange={e=>setMethod(e.target.value)} autoComplete="off"/></label>
   <label>{x.source}<select value={source} onChange={e=>setSource(e.target.value as (typeof SOURCES)[number])}>
    {SOURCES.map(s=><option key={s} value={s}>{x[s]}</option>)}</select></label>
   {source==="DEVICE_VERIFIED"&&<label>{x.device}<input value={device} maxLength={128} onChange={e=>setDevice(e.target.value)} autoComplete="off"/></label>}
   <label>{x.detail}<input value={detail} maxLength={100} onChange={e=>setDetail(e.target.value)} autoComplete="off"/></label>
   <button type="submit" disabled={busy||!complete}>{x.submit}</button>
  </form>}
 </main>;
}
