"use client";
import {Archive,CalendarClock,Play,Plus,Power,RefreshCw,RotateCcw,Send,Trash2} from "lucide-react";
import {showTime} from "../../lib/facility-profile";
import {stateWord} from "../reliability/state-words";
import {RefusalState} from "../app-shell/RefusalState";
import {useCallback,useEffect,useState} from "react";
import {api,uuid,code,type Row} from "../../lib/integrations/client";
import {Field,FormActions,FormError,FormSection,RequiredNote,useConfirmDialog} from "../dashboards/kit";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {messageName,refusal} from "./labels";
import actions from "../shared-pickers/actions.module.css";
import styles from "../../app/workforce/integrations/integrations.module.css";
import v24 from "./v24.module.css";

type Locale="en"|"fr";
type Any=Row&{direction?:string;adapter_code?:string;attempt_no?:number;outcome?:string;
 attempt_count?:number;resolution?:string;next_attempt_at?:string;deadline_at?:string;
 attempts_made?:number;replay_id?:string;mapping_version_id?:string};
type Picks={maps:Any[]|null;replays:Any[]|null;messages:Any[]|null;failure:ReadFailure|null};
const text={
 en:{title:"Event-type registry, delivery and dead letters",loading:"Loading",signin:"Hospital login required.",
  forbidden:"Your role cannot access these records.",error:"Integration service unavailable",
  empty:"No authorized records found.",refresh:"Refresh",ref:"Message",registry:"Event-type registry",
  eventType:"Event type",direction:"Direction",adapter:"Adapter code (optional)",mapping:"Approved mapping (optional)",
  create:"Register event type (draft)",activate:"Activate (independent checker)",retire:"Retire",
  delivery:"Delivery of approved replays",replay:"Approved replay",deadline:"Deadline in seconds (optional)",deadlineHint:"60 to 86400. Empty uses the hospital setting.",
  schedule:"Start bounded retry schedule",dispatch:"Record one manual attempt",
  runDue:"Run due deliveries now",confirmRun:"Run the delivery worker now? Configured adapters may contact partners.",
  schedules:"Retry schedules",attempts:"Delivery attempts",dead:"Dead letters",
  discard:"Discard",recommend:"Recommend replay",confirmDiscard:"Discard this dead letter permanently? This is recorded and cannot be undone.",
  status:"Status",invalid:"Check the marked fields.",badCode:"2 to 64 capital letters, digits or underscores, starting with a letter.",badDeadline:"Enter a whole number from 60 to 86400.",pickReplay:"Choose an approved replay.",none:"None",choose:"Select",noReplays:"No approved replay is waiting.",attemptNo:"Attempt",unnamed:"Message not in the recent list",claimed:"deliveries claimed: ",denied:"Action denied: ",done:"Server accepted: ",
  noAdapter:"No network adapter is shipped; unconfigured delivery fails closed and dead-letters after 3 attempts.",
  next:"Next attempt",tries:"Attempts",select:"Select"},
 fr:{title:"Registre des événements, livraisons et lettres mortes",loading:"Chargement",signin:"Connexion hospitalière requise.",
  forbidden:"Votre rôle ne permet pas cet accès.",error:"Service d'intégration indisponible",
  empty:"Aucun enregistrement autorisé.",refresh:"Actualiser",ref:"Message",registry:"Registre des types d'événements",
  eventType:"Type d'événement",direction:"Direction",adapter:"Code de l'adaptateur (facultatif)",mapping:"Correspondance approuvée (facultatif)",
  create:"Enregistrer le type (brouillon)",activate:"Activer (contrôleur indépendant)",retire:"Retirer",
  delivery:"Livraison des reprises approuvées",replay:"Reprise approuvée",deadline:"Délai en secondes (facultatif)",deadlineHint:"60 à 86400. Vide : paramètre de l'hôpital.",
  schedule:"Lancer le calendrier de reprises borné",dispatch:"Enregistrer une tentative manuelle",
  runDue:"Exécuter les livraisons échues",confirmRun:"Exécuter le traitement maintenant ? Les adaptateurs configurés peuvent contacter les partenaires.",
  schedules:"Calendriers de reprise",attempts:"Tentatives de livraison",dead:"Lettres mortes",
  discard:"Écarter",recommend:"Recommander la reprise",confirmDiscard:"Écarter définitivement cette lettre morte ? L'action est journalisée et irréversible.",
  status:"État",invalid:"Vérifiez les champs signalés.",badCode:"2 à 64 majuscules, chiffres ou tirets bas, en commençant par une lettre.",badDeadline:"Saisissez un nombre entier de 60 à 86400.",pickReplay:"Choisissez une reprise approuvée.",none:"Aucune",choose:"Choisir",noReplays:"Aucune reprise approuvée en attente.",attemptNo:"Tentative",unnamed:"Message hors de la liste récente",claimed:"livraisons prises en charge : ",denied:"Action refusée : ",done:"Accepté par le serveur : ",
  noAdapter:"Aucun adaptateur réseau n'est livré ; une livraison non configurée échoue en sécurité et passe en lettre morte après 3 tentatives.",
  next:"Prochaine tentative",tries:"Tentatives",select:"Sélectionner"}
} as const;
type Lists={types:Any[];sched:Any[];att:Any[];dead:Any[]};
export function RegistryPanel({lang}:{lang:Locale}){
 const t=text[lang];
 const {ask,dialog}=useConfirmDialog(lang);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [lists,setLists]=useState<Lists>({types:[],sched:[],att:[],dead:[]});
 const [notice,setNotice]=useState("");const [busy,setBusy]=useState(false);
 const [eventType,setEventType]=useState("");const [direction,setDirection]=useState("INBOUND");
 const [adapter,setAdapter]=useState("");const [mapping,setMapping]=useState("");
 const [replay,setReplay]=useState("");const [deadline,setDeadline]=useState("");
 const [picks,setPicks]=useState<Picks>({maps:null,replays:null,messages:null,failure:null});
 const [tried,setTried]=useState<""|"type"|"delivery">("");
 const refresh=useCallback(async()=>{
  const names=["event_types","delivery_schedules","delivery_attempts","dead_letters"] as const;
  const res=await Promise.all(names.map(n=>api<Any[]>("GET",n,{query:{limit:50}})));
  const bad=res.find(r=>!r.ok);
  if(bad&&!bad.ok){
   setState(bad.status===401?"signin":bad.status===403?"forbidden":"error");setNotice(bad.error);return;
  }
  const d=res.map(r=>r.ok?r.data:[]);
  setLists({types:d[0],sched:d[1],att:d[2],dead:d[3]});setState("ready");
  const [maps,replays,messages]=await Promise.all((["mapping_versions","replay_requests","messages"] as const).map(n=>api<Any[]>("GET",n,{query:{limit:100}})));
  const failed=[maps,replays,messages].find(r=>!r.ok);
  setPicks({maps:maps.ok?maps.data:null,replays:replays.ok?replays.data:null,messages:messages.ok?messages.data:null,
   failure:failed&&!failed.ok?{status:failed.status,code:failed.error}:null});
 },[]);
 useEffect(()=>{void refresh();},[refresh]);
 const run=async(path:string,body:object)=>{
  if(busy)return;
  setBusy(true);setNotice("");
  try{
   const r=await api<{status?:string;claimed?:number}>("POST",path,{body});
   if(!r.ok){setNotice(t.denied+refusal(r.error,lang));return;}
   setTried("");
   await refresh();
   setNotice(t.done+(r.data.status?stateWord(lang,r.data.status):t.claimed+(r.data.claimed??0)));
  }finally{setBusy(false);}
 };
 const typeBad={eventType:!code.test(eventType),adapter:!!adapter&&!code.test(adapter)};
 const seconds=deadline.trim()===""?null:Number(deadline);
 const deadlineBad=seconds!==null&&(!Number.isInteger(seconds)||seconds<60||seconds>86400);
 const registerType=()=>{
  setTried("type");setNotice("");
  if(typeBad.eventType||typeBad.adapter||(mapping&&!uuid.test(mapping))){setNotice(t.invalid);return;}
  void run("event_types",{eventType,direction,adapterCode:adapter||null,mappingVersionId:mapping||null});
 };
 const withReplay=(path:string,extra:object={})=>{
  setTried("delivery");setNotice("");
  if(!uuid.test(replay)){setNotice(t.pickReplay);return;}
  void run(path,{replayId:replay,...extra});
 };
 const startSchedule=()=>{
  if(deadlineBad){setTried("delivery");setNotice(t.invalid);return;}
  withReplay("deliveries/schedule",{deadlineSeconds:seconds});
 };
 const runDue=async()=>{
  const ok=await ask({title:t.runDue,message:t.confirmRun,confirmLabel:t.runDue,tone:"primary"});
  if(ok)void run("deliveries/run-due",{limit:10});
 };
 const resolve=async(x:Any,resolution:"DISCARDED"|"REPLAY_RECOMMENDED")=>{
  if(resolution==="DISCARDED"){
   const ok=await ask({title:t.discard,message:t.confirmDiscard,confirmLabel:t.discard,tone:"danger"});
   if(!ok)return;
  }
  void run("dead_letters/"+x.id+"/resolve",{expectedVersion:x.version,resolution});
 };
 const messageOf=(id:unknown)=>{const m=picks.messages?.find(x=>x.id===id);return m?messageName(m):t.unnamed;};
 const waiting=(picks.replays??[]).filter(r=>r.status==="APPROVED_PENDING_DELIVERY");
 const maps=(picks.maps??[]).filter(m=>m.status==="APPROVED");
 return <section className={styles.panel} aria-labelledby="m35-registry-h">
  <div className={styles.head}><h2 id="m35-registry-h">{t.title}</h2>
   <button type="button" className={actions.secondary+" "+v24.secondary} disabled={busy} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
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
       onClick={()=>{void ask({title:t.retire,message:`${t.retire} ${x.event_type}?`,confirmLabel:t.retire,tone:"danger"}).then(ok=>{if(ok)void run("event_types/"+x.id+"/retire",{expectedVersion:x.version});});}}><Archive aria-hidden="true"/>{t.retire}</button>}
     </td></tr>)}</tbody></table></div>}
   {picks.failure&&<UnreadList failure={picks.failure} reading={false}/>}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();registerType();}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.registry} columns={2}>
     <Field label={t.eventType} lang={lang} required error={tried==="type"&&typeBad.eventType?t.badCode:null}><input value={eventType} maxLength={64} autoComplete="off" spellCheck={false}
      onChange={e=>setEventType(e.target.value.toUpperCase())}/></Field>
     <Field label={t.direction} lang={lang} required><select value={direction} onChange={e=>setDirection(e.target.value)}>
      <option value="INBOUND">{stateWord(lang,"INBOUND")}</option><option value="OUTBOUND">{stateWord(lang,"OUTBOUND")}</option></select></Field>
     <Field label={t.adapter} lang={lang} error={tried==="type"&&typeBad.adapter?t.badCode:null}><input value={adapter} maxLength={64} autoComplete="off" spellCheck={false}
      onChange={e=>setAdapter(e.target.value.toUpperCase())}/></Field>
     <Field label={t.mapping} lang={lang}><select value={mapping} onChange={e=>setMapping(e.target.value)}>
      <option value="">{t.none}</option>{maps.map(m=><option key={m.id} value={m.id}>{m.map_code} {m.map_version}</option>)}</select></Field>
    </FormSection>
    <FormActions primary={t.create} primaryClassName={v24.primary} icon={<Plus aria-hidden="true"/>} busy={busy}/>
   </form>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();startSchedule();}}>
    <FormSection legend={t.delivery} columns={2}>
     <Field label={t.replay} lang={lang} required hint={picks.replays&&!waiting.length?t.noReplays:undefined} error={tried==="delivery"&&!replay?t.pickReplay:null}>
      <select value={replay} onChange={e=>setReplay(e.target.value)}><option value="">{t.choose}</option>
       {waiting.map(r=><option key={r.id} value={r.id}>{messageOf(r.message_id)} · {r.reason_code}</option>)}</select></Field>
     <Field label={t.deadline} lang={lang} hint={t.deadlineHint} error={tried==="delivery"&&deadlineBad?t.badDeadline:null}>
      <input value={deadline} inputMode="numeric" maxLength={5} onChange={e=>setDeadline(e.target.value)}/></Field>
    </FormSection>
    <FormActions primary={t.schedule} primaryClassName={v24.primary} icon={<CalendarClock aria-hidden="true"/>} busy={busy} secondary={<>
     <button type="button" className={actions.secondary+" "+v24.secondary} disabled={busy} onClick={()=>withReplay("deliveries/dispatch")}><Send aria-hidden="true"/>{t.dispatch}</button>
     <button type="button" className={actions.secondary+" "+v24.secondary} disabled={busy} onClick={()=>void runDue()}><Play aria-hidden="true"/>{t.runDue}</button></>}/>
   </form>
   <h3>{t.schedules}</h3>
   {!lists.sched.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.ref}</th><th>{t.status}</th><th>{t.tries}</th><th>{t.next}</th></tr></thead>
    <tbody>{lists.sched.map(x=><tr key={x.id}><td>{messageOf(x.message_id)}</td><td>{stateWord(lang,x.status)}</td>
     <td>{x.attempts_made}</td><td>{x.next_attempt_at?showTime(x.next_attempt_at,{seconds:true}):"—"}</td></tr>)}</tbody></table></div>}
   <h3>{t.attempts}</h3>
   {!lists.att.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.ref}</th><th>{t.attemptNo}</th><th>{t.status}</th></tr></thead>
    <tbody>{lists.att.map(x=><tr key={x.id}><td>{messageOf(x.message_id)}</td><td>{x.attempt_no}</td><td>{stateWord(lang,x.outcome)}</td></tr>)}</tbody></table></div>}
   <h3>{t.dead}</h3>
   {!lists.dead.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.ref}</th><th>{t.status}</th><th>{t.tries}</th><th>{t.select}</th></tr></thead>
    <tbody>{lists.dead.map(x=><tr key={x.id}><td>{messageOf(x.message_id)}</td>
     <td>{stateWord(lang,x.status)}{x.resolution?" / "+stateWord(lang,x.resolution):""}</td><td>{x.attempt_count}</td><td>
      {x.status==="OPEN"&&<div className={v24.actions}><button type="button" className={v24.primary} disabled={busy} onClick={()=>void resolve(x,"REPLAY_RECOMMENDED")}><RotateCcw aria-hidden="true"/>{t.recommend}</button>
       <button type="button" className={v24.secondary} disabled={busy} onClick={()=>void resolve(x,"DISCARDED")}><Trash2 aria-hidden="true"/>{t.discard}</button></div>}
     </td></tr>)}</tbody></table></div>}
   {notice.startsWith(t.done)?<p className={styles.notice} role="status" aria-live="polite">{notice}</p>:<FormError message={notice}/>}
  </>}
  {dialog}
 </section>;
}
