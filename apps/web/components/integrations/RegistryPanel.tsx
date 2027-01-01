"use client";
/** Message types and deliveries, with the attempts and a new sending of a failed one. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {Archive,CalendarClock,LogIn,Play,Plus,Power,RefreshCw,RotateCcw,Send,Trash2} from "lucide-react";
import {showTime} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useCallback,useEffect,useState} from "react";
import {api,uuid,code,type Row} from "../../lib/integrations/client";
import {Badge,Button,Field,FormActions,FormError,FormSection,InFrontDialog,Panel,PanelAction,RequiredNote,StateMessage,WorklistTable,useConfirmDialog} from "../dashboards/kit";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {messageName,refusal,statusTone,word} from "./labels";
import styles from "../../app/workforce/integrations/integrations.module.css";

type Locale="en"|"fr";
type Any=Row&{direction?:string;adapter_code?:string;attempt_no?:number;outcome?:string;
 attempt_count?:number;resolution?:string;next_attempt_at?:string;deadline_at?:string;
 attempts_made?:number;replay_id?:string;mapping_version_id?:string};
type Picks={maps:Any[]|null;replays:Any[]|null;messages:Any[]|null;failure:ReadFailure|null};
const text={
 en:{loading:"Loading message types and deliveries",signin:"Sign in with your hospital account to see this list.",signIn:"Sign in",
  forbidden:"Your role cannot see these records. Ask an administrator if you need them.",error:"Message types and deliveries could not be loaded. Nothing was changed.",
  empty:"Nothing here yet.",refresh:"Refresh",ref:"Message",registry:"Message types",newType:"Register a message type",
  eventType:"Message type",direction:"Direction",adapter:"Connection code",mapping:"Approved mapping",
  create:"Register message type",activate:"Activate as second person",retire:"Retire",
  delivery:"Send approved messages again",replay:"Message approved for sending again",deadline:"Deadline in seconds",deadlineHint:"60 to 86400. Empty uses the hospital setting.",
  schedule:"Start timed attempts",dispatch:"Record one manual attempt",
  runDue:"Run due deliveries now",confirmRun:"Run the due deliveries now? Partners with a connection set up may be contacted.",
  schedules:"Planned attempts",attempts:"Delivery attempts",dead:"Messages that could not be delivered",
  discard:"Set aside",recommend:"Advise sending again",confirmDiscard:"Set aside for good the message {name}? This is recorded with your name and cannot be undone.",
  confirmOn:"{action}: {name}? The decision is recorded with your name.",
  status:"Status",outcome:"Outcome",actions:"Actions",invalid:"Check the marked fields.",badCode:"2 to 64 capital letters, digits or underscores, starting with a letter.",badDeadline:"Enter a whole number from 60 to 86400.",pickReplay:"Choose a message approved for sending again.",none:"None",choose:"Select",noReplays:"No approved message is waiting.",attemptNo:"Attempt",unnamed:"Message not in the recent list",claimed:"deliveries started: ",denied:"Not done: ",done:"Saved: ",
  noAdapter:"No partner connection is set up yet: a delivery with no connection fails and is set aside after {tries}.",
  triesSet:"the number of attempts set by the hospital",triesOne:"1 attempt",triesMany:"{n} attempts",
  next:"Next attempt",tries:"Attempts"},
 fr:{loading:"Chargement des types de messages et des remises",signin:"Connectez-vous avec votre compte hospitalier pour voir cette liste.",signIn:"Se connecter",
  forbidden:"Votre rôle ne permet pas de voir ces enregistrements. Adressez-vous à un administrateur si nécessaire.",error:"Les types de messages et les remises n’ont pas pu être chargés. Rien n’a été modifié.",
  empty:"Rien ici pour le moment.",refresh:"Actualiser",ref:"Message",registry:"Types de messages",newType:"Enregistrer un type de message",
  eventType:"Type de message",direction:"Sens",adapter:"Code de la connexion",mapping:"Correspondance approuvée",
  create:"Enregistrer le type de message",activate:"Activer en seconde personne",retire:"Retirer",
  delivery:"Renvoyer les messages approuvés",replay:"Message approuvé pour renvoi",deadline:"Délai en secondes",deadlineHint:"60 à 86400. Vide : paramètre de l'hôpital.",
  schedule:"Lancer les tentatives planifiées",dispatch:"Enregistrer une tentative manuelle",
  runDue:"Exécuter les remises échues",confirmRun:"Exécuter les remises échues maintenant ? Les partenaires dont la connexion est configurée peuvent être contactés.",
  schedules:"Tentatives planifiées",attempts:"Tentatives de remise",dead:"Messages non distribuables",
  discard:"Écarter",recommend:"Conseiller le renvoi",confirmDiscard:"Écarter définitivement le message {name} ? L'action est enregistrée avec votre nom et irréversible.",
  confirmOn:"{action} : {name} ? La décision est enregistrée avec votre nom.",
  status:"État",outcome:"Résultat",actions:"Actions",invalid:"Vérifiez les champs signalés.",badCode:"2 à 64 majuscules, chiffres ou tirets bas, en commençant par une lettre.",badDeadline:"Saisissez un nombre entier de 60 à 86400.",pickReplay:"Choisissez un message approuvé pour renvoi.",none:"Aucune",choose:"Choisir",noReplays:"Aucun message approuvé en attente.",attemptNo:"Tentative",unnamed:"Message hors de la liste récente",claimed:"remises lancées : ",denied:"Non effectué : ",done:"Enregistré : ",
  noAdapter:"Aucune connexion partenaire n'est encore configurée : une remise sans connexion échoue et le message est écarté après {tries}.",
  triesSet:"le nombre de tentatives fixé par l’hôpital",triesOne:"1 tentative",triesMany:"{n} tentatives",
  next:"Prochaine tentative",tries:"Tentatives"}
} as const;
type Lists={types:Any[];sched:Any[];att:Any[];dead:Any[]};
/** Message types, deliveries and undelivered messages of the message monitor. Each list is its own titled section. */
export function RegistryPanel({lang}:{lang:Locale}){
 const t=text[lang];
 const {ask,dialog}=useConfirmDialog(lang);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [lists,setLists]=useState<Lists>({types:[],sched:[],att:[],dead:[]});
 const [notice,setNotice]=useState("");const [saved,setSaved]=useState("");const [busy,setBusy]=useState(false);
 const [eventType,setEventType]=useState("");const [direction,setDirection]=useState("INBOUND");
 const [adapter,setAdapter]=useState("");const [mapping,setMapping]=useState("");
 const [replay,setReplay]=useState("");const [deadline,setDeadline]=useState("");
 const [picks,setPicks]=useState<Picks>({maps:null,replays:null,messages:null,failure:null});
 const [tried,setTried]=useState<""|"type"|"delivery">("");
 /** Tries of one delivery in force at this hospital; null while it is not known, and then no number is shown. */
 const [most,setMost]=useState<number|null>(null);
 const refresh=useCallback(async()=>{
  const names=["event_types","delivery_schedules","delivery_attempts","dead_letters"] as const;
  const res=await Promise.all(names.map(n=>api<Any[]>("GET",n,{query:{limit:50}})));
  const bad=res.find(r=>!r.ok);
  if(bad&&!bad.ok){
   setState(bad.status===401?stayOpen("ready","signin"):bad.status===403?"forbidden":"error");return;
  }
  const d=res.map(r=>r.ok?r.data:[]);
  setLists({types:d[0],sched:d[1],att:d[2],dead:d[3]});setState("ready");
  const [maps,replays,messages]=await Promise.all((["mapping_versions","replay_requests","messages"] as const).map(n=>api<Any[]>("GET",n,{query:{limit:100}})));
  const failed=[maps,replays,messages].find(r=>!r.ok);
  setPicks({maps:maps.ok?maps.data:null,replays:replays.ok?replays.data:null,messages:messages.ok?messages.data:null,
   failure:failed&&!failed.ok?{status:failed.status,code:failed.error}:null});
  const rules=await api<{settings?:{key:string;value:unknown}[]}>("GET","facility-settings");
  const value=rules.ok?rules.data?.settings?.find(x=>x.key==="delivery_max_attempts")?.value:null;
  setMost(typeof value==="number"?value:null);
 },[]);
 useEffect(()=>{void refresh();},[refresh]);
 useAutoRefresh(refresh,!busy&&state!=="signin"&&state!=="forbidden");
 /** The form open in front of the lists: a new message type, or the sending of an approved replay. Each opens from the head of its list. */
 const [front,setFront]=useState<null|"type"|"delivery">(null);
 const run=async(path:string,body:object)=>{
  if(busy)return;
  setBusy(true);setNotice("");setSaved("");
  try{
   const r=await api<{status?:string;claimed?:number}>("POST",path,{body});
   if(!r.ok){setNotice(t.denied+refusal(r.error,lang));return;}
   setTried("");
   await refresh();
   // Only what the service reported is shown; an answer with neither a state nor a count is not presented as done.
   if(!r.data?.status&&typeof r.data?.claimed!=="number"){setNotice(t.denied+refusal("invalid_response",lang));return;}
   setFront(null);setSaved(t.done+(r.data.status?word(lang,r.data.status):t.claimed+r.data.claimed));
  }finally{setBusy(false);}
 };
 const typeBad={eventType:!code.test(eventType),adapter:!!adapter&&!code.test(adapter)};
 const seconds=deadline.trim()===""?null:Number(deadline);
 const deadlineBad=seconds!==null&&(!Number.isInteger(seconds)||seconds<60||seconds>86400);
 const registerType=()=>{
  setTried("type");setNotice("");setSaved("");
  if(typeBad.eventType||typeBad.adapter||(mapping&&!uuid.test(mapping))){setNotice(t.invalid);return;}
  void run("event_types",{eventType,direction,adapterCode:adapter||null,mappingVersionId:mapping||null});
 };
 const withReplay=(path:string,extra:object={})=>{
  setTried("delivery");setNotice("");setSaved("");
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
 const messageOf=(id:unknown)=>{const m=picks.messages?.find(x=>x.id===id);return m?messageName(m):t.unnamed;};
 const confirmOn=(action:string,name:string)=>t.confirmOn.replace("{action}",action).replace("{name}",name);
 /** Puts a message type into use or retires it, after a confirmation, at the version read. */
 const decide=async(x:Any,command:"activate"|"retire")=>{
  const label=command==="activate"?t.activate:t.retire;
  const ok=await ask({title:label,message:confirmOn(label,x.event_type??t.eventType),confirmLabel:label,tone:command==="retire"?"danger":"primary"});
  if(ok)void run("event_types/"+x.id+"/"+command,{expectedVersion:x.version});
 };
 /** Settles a failed message: discard it, or recommend that it is sent again. Discarding is confirmed as a dangerous step. */
 const resolve=async(x:Any,resolution:"DISCARDED"|"REPLAY_RECOMMENDED")=>{
  const name=messageOf(x.message_id);
  const ok=resolution==="DISCARDED"
   ?await ask({title:t.discard,message:t.confirmDiscard.replace("{name}",name),confirmLabel:t.discard,tone:"danger"})
   :await ask({title:t.recommend,message:confirmOn(t.recommend,name),confirmLabel:t.recommend,tone:"primary"});
  if(ok)void run("dead_letters/"+x.id+"/resolve",{expectedVersion:x.version,resolution});
 };
 /** Planned tries ran out of time and a newer request of the same message is open: the service sends the newer one only. */
 const replaced=(r:Any)=>lists.sched.some(x=>x.replay_id===r.id&&x.status==="EXPIRED")&&(picks.replays??[]).some(q=>q.message_id===r.message_id&&
  q.id!==r.id&&["REQUESTED","APPROVED_PENDING_DELIVERY"].includes(q.status)&&q.created_at>r.created_at);
 const waiting=(picks.replays??[]).filter(r=>r.status==="APPROVED_PENDING_DELIVERY"&&!replaced(r));
 const tries=most===null?t.triesSet:most===1?t.triesOne:t.triesMany.replace("{n}",String(most));
 const maps=(picks.maps??[]).filter(m=>m.status==="APPROVED");
 const empty={kind:"empty",message:t.empty} as const;
 const badge=(c:unknown)=><Badge tone={statusTone(c)}>{word(lang,c)}</Badge>;
 if(state!=="ready")return <Panel title={t.registry}>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<StateMessage kind="login" message={t.signin} action={<a href="/login"><LogIn aria-hidden="true" className="icon-md"/> {t.signIn}</a>}/>}
  {state==="forbidden"&&<StateMessage kind="denied" message={t.forbidden}/>}
  {state==="error"&&<StateMessage kind="error" message={t.error} onRetry={()=>void refresh()} lang={lang}/>}
 </Panel>;
 return <>
  <Panel title={t.registry} description={t.noAdapter.replace("{tries}",tries)} action={<div className="button-row" data-head-actions="">
    <button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" onClick={()=>{setNotice("");setSaved("");setFront("type");}}><Plus aria-hidden="true"/>{t.newType}</button>
    <PanelAction icon={RefreshCw} onClick={()=>void refresh()}>{t.refresh}</PanelAction></div>}>
   <WorklistTable caption={t.registry} rows={lists.types} rowKey={x=>x.id} state={lists.types.length?undefined:empty} columns={[
    {key:"type",label:t.eventType,render:x=>x.event_type},
    {key:"direction",label:t.direction,render:x=>word(lang,x.direction)},
    {key:"status",label:t.status,render:x=>badge(x.status)},
    {key:"adapter",label:t.adapter,render:x=>x.adapter_code??"—"},
    {key:"actions",label:t.actions,render:x=>x.status==="DRAFT"?<Button icon={Power} disabled={busy} onClick={()=>void decide(x,"activate")}>{t.activate}</Button>:
     x.status==="ACTIVE"?<Button icon={Archive} variant="danger" disabled={busy} onClick={()=>void decide(x,"retire")}>{t.retire}</Button>:"—"}]}/>
  </Panel>
  {picks.failure&&<UnreadList failure={picks.failure} reading={false}/>}
  {!front&&<FormError message={notice}/>}{saved&&<p className={styles.status} role="status" aria-live="polite">{saved}</p>}
  <InFrontDialog open={front==="type"} onClose={()=>setFront(null)} title={t.newType} icon={Plus} lang={lang} busy={busy}>
  {front==="type"&&<FormError message={notice}/>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();registerType();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.newType} columns={2}>
    <Field label={t.eventType} lang={lang} required error={tried==="type"&&typeBad.eventType?t.badCode:null}><input value={eventType} maxLength={64} autoComplete="off" spellCheck={false}
     onChange={e=>setEventType(e.target.value.toUpperCase())}/></Field>
    <Field label={t.direction} lang={lang} required><select value={direction} onChange={e=>setDirection(e.target.value)}>
     <option value="INBOUND">{word(lang,"INBOUND")}</option><option value="OUTBOUND">{word(lang,"OUTBOUND")}</option></select></Field>
    <Field label={t.adapter} lang={lang} optional error={tried==="type"&&typeBad.adapter?t.badCode:null}><input value={adapter} maxLength={64} autoComplete="off" spellCheck={false}
     onChange={e=>setAdapter(e.target.value.toUpperCase())}/></Field>
    <Field label={t.mapping} lang={lang} optional><select value={mapping} onChange={e=>setMapping(e.target.value)}>
     <option value="">{t.none}</option>{maps.map(m=><option key={m.id} value={m.id}>{m.map_code} {m.map_version}</option>)}</select></Field>
   </FormSection>
   <FormActions primary={t.create} icon={<Plus aria-hidden="true"/>} busy={busy}/>
  </form>
  </InFrontDialog>
  <InFrontDialog open={front==="delivery"} onClose={()=>setFront(null)} title={t.delivery} icon={CalendarClock} lang={lang} busy={busy}>
  {front==="delivery"&&<FormError message={notice}/>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();startSchedule();}}>
   <FormSection legend={t.delivery} columns={2}>
    <Field label={t.replay} lang={lang} required hint={picks.replays&&!waiting.length?t.noReplays:undefined} error={tried==="delivery"&&!replay?t.pickReplay:null}>
     <select value={replay} onChange={e=>setReplay(e.target.value)}><option value="">{t.choose}</option>
      {waiting.map(r=><option key={r.id} value={r.id}>{messageOf(r.message_id)} · {word(lang,r.reason_code)}</option>)}</select></Field>
    <Field label={t.deadline} lang={lang} optional hint={t.deadlineHint} error={tried==="delivery"&&deadlineBad?t.badDeadline:null}>
     <input value={deadline} inputMode="numeric" maxLength={5} onChange={e=>setDeadline(e.target.value)}/></Field>
   </FormSection>
   <FormActions primary={t.schedule} icon={<CalendarClock aria-hidden="true"/>} busy={busy} secondary={<>
    <Button icon={Send} disabled={busy} onClick={()=>withReplay("deliveries/dispatch")}>{t.dispatch}</Button>
    <Button icon={Play} disabled={busy} onClick={()=>void runDue()}>{t.runDue}</Button></>}/>
  </form>
  </InFrontDialog>
  <Panel title={t.schedules} action={<button type="button" className="button-secondary" aria-haspopup="dialog" onClick={()=>{setNotice("");setSaved("");setFront("delivery");}}><CalendarClock aria-hidden="true"/>{t.delivery}</button>}>
   <WorklistTable caption={t.schedules} rows={lists.sched} rowKey={x=>x.id} state={lists.sched.length?undefined:empty} columns={[
    {key:"message",label:t.ref,render:x=>messageOf(x.message_id)},
    {key:"status",label:t.status,render:x=>badge(x.status)},
    {key:"tries",label:t.tries,numeric:true,render:x=>x.attempts_made??"—"},
    {key:"next",label:t.next,render:x=>x.next_attempt_at?showTime(x.next_attempt_at,{seconds:true}):"—"}]}/>
  </Panel>
  <Panel title={t.attempts}>
   <WorklistTable caption={t.attempts} rows={lists.att} rowKey={x=>x.id} state={lists.att.length?undefined:empty} columns={[
    {key:"message",label:t.ref,render:x=>messageOf(x.message_id)},
    {key:"no",label:t.attemptNo,numeric:true,render:x=>x.attempt_no??"—"},
    {key:"outcome",label:t.outcome,render:x=>badge(x.outcome)}]}/>
  </Panel>
  <Panel title={t.dead}>
   <WorklistTable caption={t.dead} rows={lists.dead} rowKey={x=>x.id} state={lists.dead.length?undefined:empty} columns={[
    {key:"message",label:t.ref,render:x=>messageOf(x.message_id)},
    {key:"status",label:t.status,render:x=><span className={styles.actions}>{badge(x.status)}{x.resolution&&badge(x.resolution)}</span>},
    {key:"tries",label:t.tries,numeric:true,render:x=>x.attempt_count??"—"},
    {key:"actions",label:t.actions,render:x=>x.status==="OPEN"?<span className={styles.actions}>
     <Button icon={RotateCcw} disabled={busy} onClick={()=>void resolve(x,"REPLAY_RECOMMENDED")}>{t.recommend}</Button>
     <Button icon={Trash2} variant="danger" disabled={busy} onClick={()=>void resolve(x,"DISCARDED")}>{t.discard}</Button></span>:"—"}]}/>
  </Panel>
  {dialog}
 </>;
}
