"use client";
import {useShellLangSync} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {csrfHeader,uuid} from "../../lib/clinical-bff";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {takeEncounterContext} from "./encounter-context";

/** M04-S02 check-in and activation, M04-S03 admission request, approval and bed proposal. Only the existing BFF routes; the server stays authoritative for
 * permissions, maker-checker and every state transition. A disabled action names its missing prerequisite. */
type Locale="en"|"fr";
type Phase="idle"|"loading"|"ready"|"saving"|"done"|"signin"|"denied"|"conflict"|"invalid"|"unavailable";
const dict={
 en:{language:"Language",patient:"Patient identifier (UUID)",encounter:"Encounter identifier (UUID)",load:"Load encounter",stage:"Status",revision:"Revision",idle:"No encounter loaded.",loading:"Loading",ready:"Encounter loaded.",saving:"Submitting",done:"Accepted by the service at revision",
  signin:"Hospital sign-in required.",denied:"Not found, or your role is not permitted.",conflict:"Refused: the encounter is not in the required state, or it changed. Reload before retrying.",invalid:"Check the entered values.",unavailable:"Encounter service unavailable, or the command was refused. Nothing was changed.",
  needLoad:"Load the encounter first.",needPlanned:"Available only while the encounter status is PLANNED.",needActive:"Available only while the encounter status is ACTIVE.",
  stateTitle:"Encounter check-in and activation",checkin:"Check in",activate:"Activate encounter",
  admissionTitle:"Admission",reason:"Admission reason",needReason:"Enter the admission reason.",request:"Request admission",approve:"Approve admission",bed:"Bed UUID",needBed:"Enter a valid bed UUID.",propose:"Propose bed",
  makerChecker:"Approval needs its own right and is made by a different person from the requester; the server enforces this.",nav:"Encounter workstations",
  S01:"Encounter worklist",S02:"Encounter overview",S03:"Admission assessment",S04:"Bed board",title:"Admission assessment",notCertified:"Not clinically certified; synthetic engineering evidence only."},
 fr:{language:"Langue",patient:"Identifiant du patient (UUID)",encounter:"Identifiant de la consultation (UUID)",load:"Charger la consultation",stage:"Statut",revision:"Révision",idle:"Aucune consultation chargée.",loading:"Chargement",ready:"Consultation chargée.",saving:"Envoi",done:"Acceptée par le service à la révision",
  signin:"Connexion hospitalière requise.",denied:"Introuvable, ou votre rôle n'est pas autorisé.",conflict:"Refusé : la consultation n'est pas dans l'état requis, ou elle a changé. Rechargez avant de réessayer.",invalid:"Vérifiez les valeurs saisies.",unavailable:"Service des consultations indisponible, ou commande refusée. Rien n'a été modifié.",
  needLoad:"Chargez d'abord la consultation.",needPlanned:"Disponible uniquement lorsque le statut de la consultation est PLANNED.",needActive:"Disponible uniquement lorsque le statut de la consultation est ACTIVE.",
  stateTitle:"Enregistrement et activation de la consultation",checkin:"Enregistrer l'arrivée",activate:"Activer la consultation",
  admissionTitle:"Admission",reason:"Motif d'admission",needReason:"Saisissez le motif d'admission.",request:"Demander l'admission",approve:"Approuver l'admission",bed:"UUID du lit",needBed:"Saisissez un UUID de lit valide.",propose:"Proposer le lit",
  makerChecker:"L'approbation exige un droit distinct et une personne différente du demandeur ; le serveur l'impose.",nav:"Postes de consultation",
  S01:"Liste de travail des consultations",S02:"Vue générale de la consultation",S03:"Évaluation d'admission",S04:"Tableau des lits",title:"Évaluation d'admission",notCertified:"Non certifié cliniquement ; preuves d'ingénierie synthétiques uniquement."}
} as const;
type Dict=(typeof dict)[Locale];

function useEncounter(){
 const [patient,setPatient]=useState(""),[encounter,setEncounter]=useState("");
 const [revision,setRevision]=useState<number|null>(null),[stage,setStage]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[detail,setDetail]=useState("");
 useEffect(()=>{const c=takeEncounterContext();if(c){setPatient(c.patient);setEncounter(c.encounter);}},[]);
 const ids=uuid.test(patient)&&uuid.test(encounter);
 const base="/api/clinical/longitudinal/"+patient.toLowerCase()+"/"+encounter.toLowerCase();
 const failure=(status:number):Phase=>status===401?"signin":status===403||status===404?"denied":status===409?"conflict":status===400?"invalid":"unavailable";
 const read=useCallback(async():Promise<boolean>=>{
  const r=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error"});
  if(r.status!==200){setRevision(null);setStage("");setPhase(failure(r.status));return false;}
  const j=await r.json();
  if(!Number.isSafeInteger(j.data?.revision)||typeof j.data?.stage!=="string"){setRevision(null);setStage("");setPhase("unavailable");return false;}
  setRevision(j.data.revision);setStage(j.data.stage);return true;
 },[base]);
 const load=useCallback(async()=>{
  if(!ids){setPhase("invalid");return;}
  setPhase("loading");setDetail("");
  try{if(await read())setPhase("ready");}catch{setPhase("unavailable");}
 },[ids,read]);
 const command=useCallback(async(route:"encounter-commands"|"adt-commands",operation:string,inputs:Record<string,string>)=>{
  if(revision===null)return;
  setPhase("saving");setDetail("");
  try{
   const r=await fetch(base+"/"+route,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
    body:JSON.stringify({commandId:crypto.randomUUID(),expectedRevision:revision,operation,inputs})});
   if(r.status!==200){setPhase(failure(r.status));return;}
   const j=await r.json();
   if(!Number.isSafeInteger(j.revision)){setPhase("unavailable");return;}
   await read();
   setDetail(String(j.revision));setPhase("done");
  }catch{setPhase("unavailable");}
 },[base,read,revision]);
 return {patient,setPatient,encounter,setEncounter,revision,stage,phase,detail,load,command,busy:phase==="loading"||phase==="saving"};
}
type Encounter=ReturnType<typeof useEncounter>;

function Context({e,t,prefix}:{e:Encounter;t:Dict;prefix:string}){
 const message=e.phase==="done"?t.done+" "+e.detail:t[e.phase];
 return <>
  <div className={styles.grid}>
   <label className={styles.field} htmlFor={prefix+"-patient"}>{t.patient}<input id={prefix+"-patient"} value={e.patient} maxLength={36} spellCheck={false} autoComplete="off" onChange={v=>e.setPatient(v.target.value.trim())}/></label>
   <label className={styles.field} htmlFor={prefix+"-encounter"}>{t.encounter}<input id={prefix+"-encounter"} value={e.encounter} maxLength={36} spellCheck={false} autoComplete="off" onChange={v=>e.setEncounter(v.target.value.trim())}/></label>
  </div>
  <div className={styles.actions}><button type="button" disabled={e.busy} onClick={()=>void e.load()}>{t.load}</button></div>
  <div role="status" aria-live="polite" data-encounter-status={e.phase}>{message}</div>
  {e.revision!==null&&<p>{t.stage}: <strong data-encounter-stage={e.stage}>{e.stage}</strong> · {t.revision}: {e.revision}</p>}
 </>;
}
function Action({id,label,reason,busy,onClick}:{id:string;label:string;reason:string;busy:boolean;onClick:()=>void}){
 return <span><button type="button" disabled={busy||Boolean(reason)} aria-describedby={reason?id+"-why":undefined} onClick={onClick}>{label}</button>{reason&&<small id={id+"-why"}> {reason}</small>}</span>;
}

/** Follows the language of the screen this panel is mounted under, so a screen never carries two language controls. */
function useHostLanguage():Locale{
 const [lang,setLang]=useState<Locale>("en");useShellLangSync(setLang);
 const host=useRef<MutationObserver|null>(null);
 useEffect(()=>{
  const main=document.querySelector("main");
  if(!main)return;
  const sync=()=>setLang(main.lang==="fr"?"fr":"en");
  sync();
  host.current=new MutationObserver(sync);
  host.current.observe(main,{attributes:true,attributeFilter:["lang"]});
  return ()=>host.current?.disconnect();
 },[]);
 return lang;
}

export function EncounterStatePanel(){
 const lang=useHostLanguage(),t=dict[lang],e=useEncounter();
 const planned=e.revision===null?t.needLoad:e.stage!=="PLANNED"?t.needPlanned:"";
 return <section className={styles.panel} lang={lang} aria-label={t.stateTitle}><h2>{t.stateTitle}</h2>
  <Context e={e} t={t} prefix="es"/>
  <div className={styles.actions}>
   <Action id="es-checkin" label={t.checkin} reason={planned} busy={e.busy} onClick={()=>void e.command("encounter-commands","encounter.checkin",{})}/>
   <Action id="es-activate" label={t.activate} reason={planned} busy={e.busy} onClick={()=>void e.command("encounter-commands","encounter.activate",{})}/>
  </div>
 </section>;
}

export function AdmissionWorkbench(){
 const [lang,setLang]=useState<Locale>("en"),t=dict[lang],e=useEncounter();
 const [reason,setReason]=useState(""),[bed,setBed]=useState("");
 const active=e.revision===null?t.needLoad:e.stage!=="ACTIVE"?t.needActive:"";
 return <main className={styles.root} lang={lang} data-real-screen-id="M04-S03">
  <div className={styles.head}><div><p className={styles.eyebrow}>SYNQORIA · M04 · M04-S03</p><h1>{t.title}</h1></div>
   <label className={styles.lang}>{t.language}<select value={lang} onChange={v=>setLang(v.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></div>
  <p className={styles.warning} role="note">{t.makerChecker}</p>
  <nav className={styles.nav} aria-label={t.nav}>{(["S01","S02","S03","S04"] as const).map(s=><Link key={s} href={"/workforce/clinical/M04-"+s} aria-current={s==="S03"?"page":undefined}>M04-{s} — {t[s]}</Link>)}</nav>
  <div className={styles.panel}><Context e={e} t={t} prefix="ad"/></div>
  <div className={styles.panel}><h2>{t.admissionTitle}</h2>
   <div className={styles.grid}>
    <label className={styles.field} htmlFor="ad-reason">{t.reason}<input id="ad-reason" value={reason} maxLength={1000} autoComplete="off" onChange={v=>setReason(v.target.value)}/></label>
    <label className={styles.field} htmlFor="ad-bed">{t.bed}<input id="ad-bed" value={bed} maxLength={36} spellCheck={false} autoComplete="off" onChange={v=>setBed(v.target.value.trim())}/></label>
   </div>
   <div className={styles.actions}>
    <Action id="ad-request" label={t.request} reason={active||(reason.trim()?"":t.needReason)} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.request_admission",{reason:reason.trim()})}/>
    <Action id="ad-approve" label={t.approve} reason={active} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.approve_admission",{})}/>
    <Action id="ad-propose" label={t.propose} reason={active||(uuid.test(bed)?"":t.needBed)} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.propose_bed",{bedId:bed.toLowerCase()})}/>
   </div>
  </div>
  <p className={styles.footer}>{t.notCertified}</p>
 </main>;
}
