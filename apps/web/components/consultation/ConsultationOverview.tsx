"use client";
/**
 * One doctor workspace for the opened encounter: patient banner, allergy status, latest vitals, vitals trend,
 * recent notes and the next clinical actions. Read-only. Every value comes from an existing BFF read
 * (registry, allergies, longitudinal observations and note index). No reference range or threshold lives here:
 * a value is flagged only when the clinical service itself marked it CRITICAL_LOW or CRITICAL_HIGH.
 * A part the role cannot read is simply left out.
 */
import Link from "next/link";
import {useEffect,useMemo,useState} from "react";
import {AlertTriangle,ClipboardList,FilePlus2,FlaskConical,HeartPulse,Lock,Pill,ScanLine,ShieldAlert,ShieldCheck,TestTube2,User} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {allergyCall} from "../../lib/allergies/client";
import {ageYears,sexLabel} from "../../lib/registry/patient-search";
import {stateLabel} from "../../lib/clinical/server-message";
import {interpretationText} from "../../lib/observations/source-reasons.mjs";
import {showTime} from "../../lib/facility-profile";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import VitalsTrendChart from "../observations/VitalsTrendChart";
import "./consultation-overview.css";

type Lang="en"|"fr";
type Obs={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;interpretation?:string};
type NoteMeta={id:string;status:string;title:string;confidential:boolean};
type Identity={name:string|null;age:number|null;sex:string|null};
type AllergyItem={clinicalStatus:string|null;verificationStatus:string;criticality:string|null;substance:{display:string|null;text:string|null}};
type AllergySummary={assessmentState:string;entries:AllergyItem[]};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
/** Same codes the capture form offers; the server owns every unit and limit. */
const VITALS=[
 {key:"temp",codes:["BODY_TEMPERATURE"],en:"Temperature",fr:"Température"},
 {key:"pulse",codes:["HEART_RATE"],en:"Pulse",fr:"Pouls"},
 {key:"resp",codes:["RESPIRATORY_RATE"],en:"Respiratory rate",fr:"Fréquence respiratoire"},
 {key:"bp",codes:["BP_SYSTOLIC","BP_DIASTOLIC"],en:"Blood pressure",fr:"Pression artérielle"},
 {key:"spo2",codes:["SPO2_ROOM_AIR"],en:"SpO2",fr:"SpO2"},
 {key:"glu",codes:["BLOOD_GLUCOSE"],en:"Blood glucose",fr:"Glycémie"},
 {key:"wt",codes:["BODY_WEIGHT"],en:"Weight",fr:"Poids"},
 {key:"pain",codes:["PAIN_SCORE"],en:"Pain",fr:"Douleur"}
] as const;
const T={
 en:{banner:"Patient",age:"yrs",unknown:"Name not known",allergies:"Allergies",vitals:"Latest vitals",noVitals:"No vitals recorded for this encounter yet.",trend:"Trend",
  notes:"Recent notes",noNotes:"No notes yet for this encounter.",actions:"Next steps",alerts:"Needs attention",unverified:"Not yet verified",critical:"Critical value",
  a_note:"Write a note",a_lab:"Order a test",a_img:"Order imaging",a_rx:"Prescribe",a_allergy:"Record an allergy",a_results:"View results",a_obs:"Record vitals",
  NOT_ASSESSED:"Allergies not yet assessed",UNKNOWN:"Allergy status unknown",NO_KNOWN_ALLERGIES:"No known allergies",HAS_ALLERGIES:"Has allergies",high:"high risk",
  chartFor:"Show trend for",loading:"Loading",confidential:"Confidential",and:"and more",critNote:"Recorded as critical by the clinical service"},
 fr:{banner:"Patient",age:"ans",unknown:"Nom inconnu",allergies:"Allergies",vitals:"Dernières constantes",noVitals:"Aucune constante enregistrée pour cette consultation.",trend:"Tendance",
  notes:"Notes récentes",noNotes:"Aucune note pour cette consultation.",actions:"Étapes suivantes",alerts:"À surveiller",unverified:"Non vérifiée",critical:"Valeur critique",
  a_note:"Écrire une note",a_lab:"Prescrire un examen",a_img:"Demander une imagerie",a_rx:"Prescrire un médicament",a_allergy:"Enregistrer une allergie",a_results:"Voir les résultats",a_obs:"Saisir des constantes",
  NOT_ASSESSED:"Allergies non évaluées",UNKNOWN:"Statut des allergies inconnu",NO_KNOWN_ALLERGIES:"Aucune allergie connue",HAS_ALLERGIES:"Allergies présentes",high:"risque élevé",
  chartFor:"Afficher la tendance de",loading:"Chargement",confidential:"Confidentielle",and:"et d’autres",critNote:"Marquée critique par le service clinique"}
} as const;
const ACTIONS=[
 ["note","M05-S02",FilePlus2,"a_note"],["lab","M11-S02",TestTube2,"a_lab"],["img","M12-S02",ScanLine,"a_img"],["rx","M08-S03",Pill,"a_rx"],
 ["allergy","M07-S02",ShieldAlert,"a_allergy"],["results","M11-S01",FlaskConical,"a_results"],["obs","M06-S01",HeartPulse,"a_obs"]
] as const;
const isCritical=(o?:Obs)=>o?.interpretation==="CRITICAL_LOW"||o?.interpretation==="CRITICAL_HIGH";
/** Newest verified row; when none is verified, the newest row, shown with its own status. */
function latest(rows:Obs[]):Obs|null{
 const time=(o:Obs)=>Date.parse(o.measuredAt)||0;
 const pick=(list:Obs[])=>list.reduce<Obs|null>((a,o)=>!a||time(o)>time(a)?o:a,null);
 return pick(rows.filter(o=>o.status==="VERIFIED"))??pick(rows.filter(o=>!/^(REJECTED|INVALIDATED|CORRECTED|SUPERSEDED)/.test(o.status)));
}
async function getJson(url:string,signal:AbortSignal):Promise<Record<string,unknown>|null>{
 try{
  const r=await fetch(url,{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal});
  if(r.status!==200)return null;
  const v:unknown=await r.json();
  return v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;
 }catch{return null;}
}

export default function ConsultationOverview({patientId,encounterId,locale,onWriteNote}:{patientId:string;encounterId:string;locale:Lang;onWriteNote?:()=>void}){
 const t=T[locale];
 const sidebar=useSidebarRoutes();
 const [who,setWho]=useState<Identity|null>(null);
 const [allergy,setAllergy]=useState<AllergySummary|null>(null);
 const [obs,setObs]=useState<Record<string,Obs[]>>({});
 const [done,setDone]=useState(false);
 const [notes,setNotes]=useState<NoteMeta[]|null>(null);
 const [chart,setChart]=useState("");
 useEffect(()=>{
  if(!uuid.test(patientId)||!uuid.test(encounterId))return;
  const abort=new AbortController(),{signal}=abort;
  setWho(null);setAllergy(null);setObs({});setNotes(null);setDone(false);setChart("");
  void (async()=>{
   const base="/api/clinical/longitudinal/"+patientId+"/"+encounterId+"/";
   const identity=getJson("/api/registry/proxy/read/"+encodeURIComponent(patientId),signal).then(v=>{
    if(!v||v.patientId!==patientId||signal.aborted)return;
    const dob=typeof v.dateOfBirth==="string"?v.dateOfBirth:null;
    const est=Number.isInteger(v.estimatedAgeYears)?Number(v.estimatedAgeYears):null;
    setWho({name:typeof v.legalName==="string"&&v.legalName.trim()?v.legalName.trim().slice(0,120):null,age:ageYears(dob)??est,sex:typeof v.administrativeSex==="string"?v.administrativeSex:null});
   });
   const allergies=allergyCall<AllergySummary>("GET","summary/"+patientId).then(r=>{if(r.ok&&!signal.aborted&&r.data&&typeof r.data.assessmentState==="string")setAllergy({assessmentState:r.data.assessmentState,entries:Array.isArray(r.data.entries)?r.data.entries:[]});});
   const noteIndex=getJson(base+"note-index",signal).then(v=>{
    const list=(v?.data as {notes?:NoteMeta[]}|undefined)?.notes;
    if(!signal.aborted)setNotes(Array.isArray(list)?list:null);
   });
   const codes=VITALS.flatMap(v=>v.codes);
   const reads=codes.map(code=>getJson(base+"observations?code="+encodeURIComponent(code)+"&limit=50",signal).then(v=>{
    const rows=(v?.data as {observations?:Obs[]}|undefined)?.observations;
    if(Array.isArray(rows)&&rows.length&&!signal.aborted)setObs(prev=>({...prev,[code]:rows}));
   }));
   await Promise.allSettled([identity,allergies,noteIndex,...reads]);
   if(!signal.aborted)setDone(true);
  })();
  return()=>abort.abort();
 },[patientId,encounterId]);

 const tiles=useMemo(()=>VITALS.map(v=>{
  const found=v.codes.map(c=>({code:c,row:latest(obs[c]??[])}));
  if(found.every(f=>!f.row))return null;
  return {def:v,found};
 }).filter((x):x is NonNullable<typeof x>=>x!==null),[obs]);
 const chartDef=tiles.find(x=>x.def.key===chart)??tiles[0]??null;
 const chartRows=chartDef?chartDef.found.find(f=>f.row)?.code:undefined;
 const [chartCode,setChartCode]=useState("");
 useEffect(()=>{setChartCode("");},[chart]);
 const activeChartCode=chartCode&&chartDef?.def.codes.some(c=>c===chartCode)?chartCode:chartRows;
 const criticals=tiles.filter(x=>x.found.some(f=>isCritical(f.row??undefined)));
 const live=(allergy?.entries??[]).filter(e=>e.clinicalStatus==="active"&&e.verificationStatus!=="refuted"&&e.verificationStatus!=="entered-in-error");
 const allergyTone=!allergy?"":allergy.assessmentState==="HAS_ALLERGIES"?"danger":allergy.assessmentState==="NO_KNOWN_ALLERGIES"?"ok":"warn";
 const actions=ACTIONS.map(([key,screen,Icon,label])=>{let href="";try{href=screenPath(screen);}catch{return null;}return {key,screen,Icon,label,href};})
  .filter((a):a is NonNullable<typeof a>=>a!==null&&(sidebar.length===0||sidebar.includes(a.href)));
 const who2=who?.name??t.unknown;
 const sex=who?.sex?sexLabel(who.sex,locale):"";

 return <section className="cvw" aria-label={locale==="fr"?"Espace de consultation":"Consultation workspace"}>
  <header className="cvw-banner">
   <span className="cvw-avatar" aria-hidden="true"><User size={20}/></span>
   <div className="cvw-who"><h2>{who2}</h2><p>{[who?.age!=null?who.age+" "+t.age:"",sex&&sex!=="—"?sex:""].filter(Boolean).join(" · ")}</p></div>
   {allergy&&<span className={"cvw-chip cvw-"+allergyTone}>{allergyTone==="ok"?<ShieldCheck size={20} aria-hidden="true"/>:<AlertTriangle size={20} aria-hidden="true"/>}{(t as Record<string,string>)[allergy.assessmentState]??t.UNKNOWN}</span>}
  </header>
  {allergy&&live.length>0&&<p className="cvw-allergies"><strong>{t.allergies}:</strong> {live.slice(0,5).map((e,i)=>{const n=e.substance.display||e.substance.text||"—";return <span key={i} className={e.criticality==="high"?"cvw-high":undefined}>{n}{e.criticality==="high"?" ("+t.high+")":""}{i<Math.min(live.length,5)-1?", ":""}</span>;})}{live.length>5?" … "+t.and:""}</p>}
  {criticals.length>0&&<div className="cvw-alert" role="alert"><AlertTriangle size={20} aria-hidden="true"/><div><strong>{t.alerts}</strong><p>{criticals.map(c=>c.def[locale]).join(", ")} — {t.critNote}</p></div></div>}

  <h3 className="cvw-h"><HeartPulse size={20} aria-hidden="true"/>{t.vitals}</h3>
  {tiles.length===0?<p className="cvw-empty" role="status">{done?t.noVitals:t.loading}</p>:
   <ul className="cvw-tiles">{tiles.map(({def,found})=>{
    const rows=found.map(f=>f.row);
    const crit=rows.some(r=>isCritical(r??undefined));
    const first=rows.find(Boolean) as Obs;
    const unit=first.unit;
    const value=def.key==="bp"?(found.map(f=>f.row?.value??"—").join("/")):first.value;
    const unverified=rows.some(r=>r&&r.status!=="VERIFIED");
    const selected=chartDef?.def.key===def.key;
    return <li key={def.key}><button type="button" className={"cvw-tile"+(crit?" cvw-crit":"")+(selected?" cvw-sel":"")} aria-pressed={selected} aria-label={t.chartFor+" "+def[locale]} onClick={()=>setChart(def.key)}>
     <span className="cvw-tile-name">{def[locale]}</span>
     <span className="cvw-tile-val">{value}<small>{unit}</small></span>
     <span className="cvw-tile-meta">{showTime(first.measuredAt)}</span>
     {crit&&<span className="cvw-tag cvw-tag-danger"><AlertTriangle size={20} aria-hidden="true"/>{first.interpretation&&isCritical(first)?interpretationText(first.interpretation,locale):t.critical}</span>}
     {unverified&&<span className="cvw-tag">{t.unverified}: {stateLabel(first.status,locale)}</span>}
    </button></li>;})}</ul>}
  {chartDef&&chartDef.def.codes.length>1&&<div className="cvw-pick" role="group" aria-label={t.trend}>{chartDef.def.codes.map(c=><button key={c} type="button" className="cvw-pickbtn" aria-pressed={activeChartCode===c} onClick={()=>setChartCode(c)}>{c==="BP_SYSTOLIC"?(locale==="fr"?"Systolique":"Systolic"):(locale==="fr"?"Diastolique":"Diastolic")}</button>)}</div>}
  {chartDef&&activeChartCode&&obs[activeChartCode]&&<VitalsTrendChart rows={obs[activeChartCode]} locale={locale}/>}

  <div className="cvw-cols">
   <div>
    <h3 className="cvw-h"><ClipboardList size={20} aria-hidden="true"/>{t.notes}</h3>
    {notes===null?(done?null:<p className="cvw-empty" role="status">{t.loading}</p>):notes.length===0?<p className="cvw-empty">{t.noNotes}</p>:
     <ul className="cvw-notes">{notes.slice(0,5).map(n=><li key={n.id}><Link href={screenPath(n.status==="DRAFT"?"M05-S02":"M05-S04")} onClick={()=>setPatientHandoff(patientId)} className="cvw-note-title">{n.confidential&&<Lock size={20} aria-label={t.confidential}/>}{n.title||"—"}</Link><span className="cvw-tag">{stateLabel(n.status,locale)}</span></li>)}</ul>}
   </div>
   {actions.length>0&&<div>
    <h3 className="cvw-h">{t.actions}</h3>
    <ul className="cvw-actions">{actions.map(({key,Icon,label,href})=><li key={key}><Link href={href} className={key==="note"?"cvw-primary":"cvw-secondary"} onClick={()=>{if(key==="note"&&onWriteNote)onWriteNote();else setPatientHandoff(patientId);}}><Icon size={20} aria-hidden="true"/>{t[label]}</Link></li>)}</ul>
   </div>}
  </div>
 </section>;
}
