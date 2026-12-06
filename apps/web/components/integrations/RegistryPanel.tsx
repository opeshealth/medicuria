"use client";
import {Archive,CalendarClock,Play,Plus,Power,RefreshCw,RotateCcw,Send,Trash2} from "lucide-react";
import {showTime} from "../../lib/facility-profile";
import {stateWord} from "../reliability/state-words";
import {RefusalState} from "../app-shell/RefusalState";
import {useCallback,useEffect,useState} from "react";
import {api,uuid,code,type Row} from "../../lib/integrations/client";
import styles from "../../app/workforce/integrations/integrations.module.css";
import v24 from "./v24.module.css";

type Locale="en"|"fr";
type Any=Row&{direction?:string;adapter_code?:string;attempt_no?:number;outcome?:string;
 attempt_count?:number;resolution?:string;next_attempt_at?:string;deadline_at?:string;
 attempts_made?:number;replay_id?:string;mapping_version_id?:string};
const text={
 en:{title:"Event-type registry, delivery and dead letters",loading:"Loading",signin:"Hospital login required.",
  forbidden:"Your role cannot access these records.",error:"Integration service unavailable",
  empty:"No authorized records found.",refresh:"Refresh",ref:"Reference",registry:"Event-type registry",
  eventType:"Event type",direction:"Direction",adapter:"Adapter code (optional)",mapping:"Approved mapping ID (optional)",
  create:"Register event type (draft)",activate:"Activate (independent checker)",retire:"Retire",
  delivery:"Delivery of approved replays",replay:"Approved replay ID",deadline:"Deadline seconds (60-86400; empty uses the hospital setting)",
  schedule:"Start bounded retry schedule",dispatch:"Record one manual attempt",
  runDue:"Run due deliveries now",confirmRun:"Run the delivery worker now? Configured adapters may contact partners.",
  schedules:"Retry schedules",attempts:"Delivery attempts",dead:"Dead letters",
  discard:"Discard",recommend:"Recommend replay",confirmDiscard:"Discard this dead letter permanently? This is recorded and cannot be undone.",
  status:"Status",invalid:"Check IDs, codes and deadline.",denied:"Action denied: ",done:"Server accepted: ",
  noAdapter:"No network adapter is shipped; unconfigured delivery fails closed and dead-letters after 3 attempts.",
  next:"Next attempt",tries:"Attempts",select:"Select"},
 fr:{title:"Registre des événements, livraisons et lettres mortes",loading:"Chargement",signin:"Connexion hospitalière requise.",
  forbidden:"Votre rôle ne permet pas cet accès.",error:"Service d'intégration indisponible",
  empty:"Aucun enregistrement autorisé.",refresh:"Actualiser",ref:"Référence",registry:"Registre des types d'événements",
  eventType:"Type d'événement",direction:"Direction",adapter:"Code de l'adaptateur (facultatif)",mapping:"Identifiant de correspondance approuvée (facultatif)",
  create:"Enregistrer le type (brouillon)",activate:"Activer (contrôleur indépendant)",retire:"Retirer",
  delivery:"Livraison des reprises approuvées",replay:"Identifiant de la reprise approuvée",deadline:"Délai en secondes (60-86400 ; vide : paramètre de l'hôpital)",
  schedule:"Lancer le calendrier de reprises borné",dispatch:"Enregistrer une tentative manuelle",
  runDue:"Exécuter les livraisons échues",confirmRun:"Exécuter le traitement maintenant ? Les adaptateurs configurés peuvent contacter les partenaires.",
  schedules:"Calendriers de reprise",attempts:"Tentatives de livraison",dead:"Lettres mortes",
  discard:"Écarter",recommend:"Recommander la reprise",confirmDiscard:"Écarter définitivement cette lettre morte ? L'action est journalisée et irréversible.",
  status:"État",invalid:"Vérifiez les identifiants, codes et délai.",denied:"Action refusée : ",done:"Accepté par le serveur : ",
  noAdapter:"Aucun adaptateur réseau n'est livré ; une livraison non configurée échoue en sécurité et passe en lettre morte après 3 tentatives.",
  next:"Prochaine tentative",tries:"Tentatives",select:"Sélectionner"}
} as const;
type Lists={types:Any[];sched:Any[];att:Any[];dead:Any[]};
export function RegistryPanel({lang}:{lang:Locale}){
 const t=text[lang];
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [lists,setLists]=useState<Lists>({types:[],sched:[],att:[],dead:[]});
 const [notice,setNotice]=useState("");const [busy,setBusy]=useState(false);
 const [eventType,setEventType]=useState("");const [direction,setDirection]=useState("INBOUND");
 const [adapter,setAdapter]=useState("");const [mapping,setMapping]=useState("");
 const [replay,setReplay]=useState("");const [deadline,setDeadline]=useState("");
 const refresh=useCallback(async()=>{
  const names=["event_types","delivery_schedules","delivery_attempts","dead_letters"] as const;
  const res=await Promise.all(names.map(n=>api<Any[]>("GET",n,{query:{limit:50}})));
  const bad=res.find(r=>!r.ok);
  if(bad&&!bad.ok){
   setState(bad.status===401?"signin":bad.status===403?"forbidden":"error");setNotice(bad.error);return;
  }
  const d=res.map(r=>r.ok?r.data:[]);
  setLists({types:d[0],sched:d[1],att:d[2],dead:d[3]});setState("ready");
 },[]);
 useEffect(()=>{void refresh();},[refresh]);
 const run=async(path:string,body:object)=>{
  if(busy)return;
  setBusy(true);setNotice("");
  try{
   const r=await api<{status?:string;claimed?:number}>("POST",path,{body});
   if(!r.ok){setNotice(t.denied+r.error.replaceAll("_"," "));return;}
   await refresh();
   setNotice(t.done+(r.data.status??("claimed "+(r.data.claimed??0))));
  }finally{setBusy(false);}
 };
 const registerType=()=>{
  if(!code.test(eventType)||(adapter&&!code.test(adapter))||(mapping&&!uuid.test(mapping))){setNotice(t.invalid);return;}
  void run("event_types",{eventType,direction,adapterCode:adapter||null,mappingVersionId:mapping||null});
 };
 const withReplay=(path:string,extra:object={})=>{
  if(!uuid.test(replay)){setNotice(t.invalid);return;}
  void run(path,{replayId:replay,...extra});
 };
 const startSchedule=()=>{
  const n=deadline.trim()===""?null:Number(deadline);
  if(n!==null&&(!Number.isInteger(n)||n<60||n>86400)){setNotice(t.invalid);return;}
  withReplay("deliveries/schedule",{deadlineSeconds:n});
 };
 const runDue=()=>{if(window.confirm(t.confirmRun))void run("deliveries/run-due",{limit:10});};
 const resolve=(x:Any,resolution:"DISCARDED"|"REPLAY_RECOMMENDED")=>{
  if(resolution==="DISCARDED"&&!window.confirm(t.confirmDiscard))return;
  void run("dead_letters/"+x.id+"/resolve",{expectedVersion:x.version,resolution});
 };
 return <section className={styles.panel} aria-labelledby="m35-registry-h">
  <div className={styles.head}><h2 id="m35-registry-h">{t.title}</h2>
   <button type="button" className={v24.secondary} disabled={busy} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  <p className={styles.warning}>{t.noAdapter}</p>
  {state==="loading"&&<p role="status">{t.loading}…</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><p>{t.error}</p><RefusalState code={notice}/></div>}
  {state==="ready"&&<>
   <h3>{t.registry}</h3>
   {!lists.types.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.eventType}</th><th>{t.direction}</th><th>{t.status}</th><th>{t.adapter}</th><th>{t.select}</th></tr></thead>
    <tbody>{lists.types.map(x=><tr key={x.id}><td>{x.event_type}</td><td>{stateWord(lang,x.direction)}</td><td>{stateWord(lang,x.status)}</td>
     <td>{x.adapter_code??"—"}</td><td>
      {x.status==="DRAFT"&&<button type="button" className={v24.primary} disabled={busy}
       onClick={()=>void run("event_types/"+x.id+"/activate",{expectedVersion:x.version})}><Power aria-hidden="true"/>{t.activate}</button>}
      {x.status==="ACTIVE"&&<button type="button" className={v24.secondary} disabled={busy}
       onClick={()=>{if(window.confirm(t.retire+"?"))void run("event_types/"+x.id+"/retire",{expectedVersion:x.version});}}><Archive aria-hidden="true"/>{t.retire}</button>}
     </td></tr>)}</tbody></table></div>}
   <form onSubmit={e=>{e.preventDefault();registerType();}}>
    <div className={styles.grid}>
     <label className={styles.field}>{t.eventType}<input value={eventType} autoComplete="off" spellCheck={false}
      onChange={e=>setEventType(e.target.value)}/></label>
     <label className={styles.field}>{t.direction}<select value={direction} onChange={e=>setDirection(e.target.value)}>
      <option value="INBOUND">{stateWord(lang,"INBOUND")}</option><option value="OUTBOUND">{stateWord(lang,"OUTBOUND")}</option></select></label>
     <label className={styles.field}>{t.adapter}<input value={adapter} autoComplete="off" spellCheck={false}
      onChange={e=>setAdapter(e.target.value)}/></label>
     <label className={styles.field}>{t.mapping}<input value={mapping} autoComplete="off" spellCheck={false}
      onChange={e=>setMapping(e.target.value)}/></label>
    </div>
    <div className={v24.actions}><button type="submit" className={v24.primary} disabled={busy}><Plus aria-hidden="true"/>{t.create}</button></div>
   </form>
   <h3>{t.delivery}</h3>
   <div className={styles.grid}>
    <label className={styles.field}>{t.replay}<input value={replay} autoComplete="off" spellCheck={false}
     onChange={e=>setReplay(e.target.value)}/></label>
    <label className={styles.field}>{t.deadline}<input value={deadline} inputMode="numeric"
     onChange={e=>setDeadline(e.target.value)}/></label>
   </div>
   <div className={v24.actions}>
    <button type="button" className={v24.primary} disabled={busy} onClick={startSchedule}><CalendarClock aria-hidden="true"/>{t.schedule}</button>
    <button type="button" className={v24.secondary} disabled={busy} onClick={()=>withReplay("deliveries/dispatch")}><Send aria-hidden="true"/>{t.dispatch}</button>
    <button type="button" className={v24.secondary} disabled={busy} onClick={runDue}><Play aria-hidden="true"/>{t.runDue}</button>
   </div>
   <h3>{t.schedules}</h3>
   {!lists.sched.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.ref}</th><th>{t.status}</th><th>{t.tries}</th><th>{t.next}</th></tr></thead>
    <tbody>{lists.sched.map(x=><tr key={x.id}><td>{x.id.slice(0,8)}</td><td>{stateWord(lang,x.status)}</td>
     <td>{x.attempts_made}</td><td>{x.next_attempt_at?showTime(x.next_attempt_at,{seconds:true}):"—"}</td></tr>)}</tbody></table></div>}
   <h3>{t.attempts}</h3>
   {!lists.att.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.ref}</th><th>#</th><th>{t.status}</th></tr></thead>
    <tbody>{lists.att.map(x=><tr key={x.id}><td>{x.id.slice(0,8)}</td><td>{x.attempt_no}</td><td>{stateWord(lang,x.outcome)}</td></tr>)}</tbody></table></div>}
   <h3>{t.dead}</h3>
   {!lists.dead.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.ref}</th><th>{t.status}</th><th>{t.tries}</th><th>{t.select}</th></tr></thead>
    <tbody>{lists.dead.map(x=><tr key={x.id}><td>{x.id.slice(0,8)}</td>
     <td>{stateWord(lang,x.status)}{x.resolution?" / "+stateWord(lang,x.resolution):""}</td><td>{x.attempt_count}</td><td>
      {x.status==="OPEN"&&<div className={v24.actions}><button type="button" className={v24.primary} disabled={busy} onClick={()=>resolve(x,"REPLAY_RECOMMENDED")}><RotateCcw aria-hidden="true"/>{t.recommend}</button>
       <button type="button" className={v24.secondary} disabled={busy} onClick={()=>resolve(x,"DISCARDED")}><Trash2 aria-hidden="true"/>{t.discard}</button></div>}
     </td></tr>)}</tbody></table></div>}
   {notice&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
  </>}
 </section>;
}
