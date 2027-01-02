"use client";
/** Notifications: the person's own inbox, the delivery queue and its failures, and the sending rules. A retry keeps its key until the server
   gives a definite answer, so a lost reply does not send twice. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {refusedMessage} from "../../lib/clinical/server-message";
import {clientIntents,requestIntent} from "../../lib/uuid";
import {answerCode} from "../../lib/answer-lost";
import {stateWord} from "../reliability/state-words";
import {noticeKind} from "../../lib/app-shell/notice-words";
import {screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {joinFirstPage} from "../../lib/app-shell/first-page.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import {AlarmClock,BellRing,MessagesSquare,CalendarClock,Check,CheckCheck,ChevronDown,Eye,FilePlus,RefreshCw,RotateCcw,Save,Send} from "lucide-react";
import {PersonalInbox} from "./PersonalInbox";
import {DeliveryLimits,ProviderShare} from "./ProviderShare";
import {RoleRoutes} from "./RoleRoutes";
import {CriticalNoteRule} from "./CriticalNoteRule";
import {UrgentAlertReceivers} from "./UrgentAlertReceivers";
import {AlertCover} from "./AlertCover";
import {DetailPanel} from "../ui/DetailPanel";
import styles from "../../app/workforce/referrals/referrals.module.css";
import v24 from "./notification-actions.module.css";
import {facilityInputToIso,CheckField,FacilityDateTimeInput,Field as KitField,FormSection,StateMessage,useConfirmDialog} from "../dashboards/kit";
export type Screen="M37-S01"|"M37-S02"|"M37-S03"|"M37-S04";
type Locale="en"|"fr";
type Job={item_id:string;channel:string;state:string;template_ref:string|null;delivery_attempts:number;max_attempts:number;next_attempt_at:string|null;
 last_error_code:string|null;last_error_class:string|null;sent_at:string|null;delivered_at:string|null;ack_deadline_at:string|null;escalated_at:string|null;dead_lettered_at:string|null;created_at:string};
type Attempt={attempt_id:string;attempt_no:number;provider:string;outcome:string;error_code:string|null;created_at:string};
type Settings={internal:boolean;email:boolean;sms:boolean;push:boolean;locale:string;ack:number;receipt:number;revision:number};
type Receipt={receipt_id:string;provider:string;event_type:string;occurred_at:string;applied:boolean;received_at:string};
// Exactly the notification_jobs.state CHECK in operations-core migration V014 (a test compares them); BOUNCED is a receipt event, not a state.
const STATES=["QUEUED","SENT","DELIVERED","ACKNOWLEDGED","FAILED","RETRYING","ESCALATED","DEAD_LETTERED"] as const;
const FAILURE_STATES=["FAILED","RETRYING","ESCALATED","DEAD_LETTERED"] as const;
const CHANNELS=["internal","email","sms","push"] as const;
const dict={
 en:{language:"Language",refresh:"Refresh",loading:"Loading",state:"State",all:"All states",channel:"Channel",template:"Template",attempts:"Attempts",created:"Created",select:"Select",
  signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",unavailable:"Notification service unavailable.",empty:"No notifications in this view.",
  more:"Show more",ok:"Done.",refused:"Action refused: ",noSelection:"Select a notification first.",invalid:"Check the entered values.",
  warning:"Sent means the delivery service accepted the message. Delivered means the delivery service confirmed it, or an internal message reached the inbox of the person. Acknowledged means a person confirmed reading it. None of these is a clinical review.",
  attemptsTitle:"Delivery attempts",receiptsTitle:"Provider receipts",none:"None recorded.",ack:"Acknowledge (I have read and will act)",
  deadline:"Acknowledge by",error:"Last error",applied:"applied",ignored:"recorded, not applied",
  tplRef:"Template name",tplLocale:"Language",tplBody:"Template body (no patient data)",register:"Register template version",tplVersion:"Version to activate",activate:"Activate version (another person than the author, unless the hospital settings allow it)",
  prefTitle:"Recipient channel consent",recipient:"Recipient reference",optedIn:"Recipient opted in",restricted:"Allow restricted content",scope:"Consent scope",savePref:"Save preference",
  sweepEsc:"Escalate overdue acknowledgements",sweepUnc:"Retry unconfirmed sends",dispatch:"Send due notifications",escalated:"Escalated",retried:"Retried",dead:"Stopped: needs a person",
  redrive:"Send this stopped notification again",reason:"Reason for sending again (8 to 200 characters, no patient data)",settingsTitle:"Hospital delivery channels and timing",chInternal:"Internal channel enabled",chEmail:"E-mail channel enabled",chSms:"SMS channel enabled",chPush:"Push channel enabled",ackWin:"Acknowledgement window (minutes)",rcptWin:"Receipt wait (minutes)",saveSettings:"Save settings",revision:"Times these settings were changed",settingsNote:"External channels stay off until a hospital enables them here AND a provider is configured.",
  retrying:"Retrying",failuresTitle:"Failed, retrying, escalated and stopped",sent:"Sent",nextAttempt:"Next attempt",scheduleAt:"Send at (your local time)",schedule:"Schedule this waiting notification",scheduleInvalid:"Choose a time in the future.",scheduleConfirm:"Schedule this notification for ",confirmRedrive:"Send this stopped notification again? Consent, channel and template are checked again before anything is sent.",confirmDispatch:"Send all due notifications now?",confirmSweep:"Run this check now?",notCertified:"Not clinically certified; no live provider is connected unless configured.",
  selectAll:"Select all waiting",ackSelected:"Acknowledge selected",batchDone:"Acknowledged",batchPartial:"acknowledged, failed",open:"Open",noTemplate:"No template"},
 fr:{language:"Langue",refresh:"Actualiser",loading:"Chargement",state:"État",all:"Tous les états",channel:"Canal",template:"Modèle",attempts:"Tentatives",created:"Créé",select:"Sélectionner",
  signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",unavailable:"Service de notifications indisponible.",empty:"Aucune notification dans cette vue.",
  more:"Charger la suite",ok:"C'est fait.",refused:"Action refusée : ",noSelection:"Sélectionnez d'abord une notification.",invalid:"Vérifiez les valeurs saisies.",
  warning:"Envoyé signifie que le service d'envoi a accepté le message. Livré signifie que le service d'envoi l'a confirmé ou, pour un message interne, qu'il est arrivé dans la boîte de la personne. Acquitté signifie qu'une personne a confirmé l'avoir lu. Aucun n'équivaut à une revue clinique.",
  attemptsTitle:"Tentatives de livraison",receiptsTitle:"Accusés du fournisseur",none:"Aucun enregistrement.",ack:"Acquitter (j'ai lu et j'agirai)",
  deadline:"À acquitter avant",error:"Dernière erreur",applied:"appliqué",ignored:"enregistré, non appliqué",
  tplRef:"Nom du modèle",tplLocale:"Langue",tplBody:"Corps du modèle (sans données patient)",register:"Enregistrer une version du modèle",tplVersion:"Version à activer",activate:"Activer la version (une autre personne que l'auteur, sauf si les paramètres de l'hôpital le permettent)",
  prefTitle:"Consentement canal du destinataire",recipient:"Référence du destinataire",optedIn:"Le destinataire a accepté",restricted:"Autoriser le contenu restreint",scope:"Portée du consentement",savePref:"Enregistrer la préférence",
  sweepEsc:"Escalader les accusés en retard",sweepUnc:"Relancer les envois non confirmés",dispatch:"Envoyer les notifications dues",escalated:"Escaladées",retried:"Relancées",dead:"Arrêtée : une personne doit agir",
  redrive:"Envoyer de nouveau cette notification arrêtée",reason:"Motif du nouvel envoi (8 à 200 caractères, sans donnée patient)",settingsTitle:"Canaux et délais de livraison de l'hôpital",chInternal:"Canal interne activé",chEmail:"Canal courriel activé",chSms:"Canal SMS activé",chPush:"Canal notification push activé",ackWin:"Délai d'accusé de réception (minutes)",rcptWin:"Attente d'accusé fournisseur (minutes)",saveSettings:"Enregistrer les paramètres",revision:"Nombre de modifications de ces paramètres",settingsNote:"Les canaux externes restent désactivés tant que l'hôpital ne les active pas ici ET qu'un fournisseur n'est pas configuré.",
  retrying:"Nouvel essai",failuresTitle:"Échecs, nouveaux essais, escalades et arrêts",sent:"Envoyé",nextAttempt:"Prochaine tentative",scheduleAt:"Envoyer le (heure locale)",schedule:"Planifier cette notification en attente",scheduleInvalid:"Choisissez une heure future.",scheduleConfirm:"Planifier cette notification pour le ",confirmRedrive:"Envoyer de nouveau cette notification arrêtée ? Le consentement, le canal et le modèle seront revérifiés avant tout envoi.",confirmDispatch:"Envoyer maintenant toutes les notifications dues ?",confirmSweep:"Lancer cette vérification maintenant ?",notCertified:"Non certifié cliniquement ; aucun fournisseur réel n'est connecté sauf configuration.",
  selectAll:"Tout sélectionner (en attente)",ackSelected:"Acquitter la sélection",batchDone:"Acquittées",batchPartial:"acquittées, échecs",open:"Ouvrir",noTemplate:"Sans modèle"}
} as const;
function csrf(){
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
type Res<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
/**
 * One call to the notification service through the operations proxy. Refusals come back as a result, never as an exception. A write keeps its
 * idempotency key until a definite answer, so pressing again after a lost reply sends the same command.
 */
export async function api<T>(method:"GET"|"POST"|"PUT",path:string,body?:unknown,query?:Record<string,string|number>):Promise<Res<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const qs=new URLSearchParams();Object.entries(query||{}).forEach(([k,v])=>qs.set(k,String(v)));
 const headers:Record<string,string>={Accept:"application/json"};
 // SY-12: one Idempotency-Key per intent (same method, address and content) until a definite answer; the proxy forwards it.
 const intent=requestIntent(method,path,body??{});
 if(method!=="GET"){headers["Content-Type"]="application/json";headers["x-synq-ops-csrf"]=csrf();headers["Idempotency-Key"]=clientIntents.id(intent);}
 try{
  const res=await fetch("/api/operations/proxy/"+path+(qs.size?"?"+qs.toString():""),{method,headers,credentials:"same-origin",cache:"no-store",body:method!=="GET"?JSON.stringify(body??{}):undefined});
  if(method!=="GET")clientIntents.settle(intent,res.status);
  if(res.status===204)return {ok:true,data:undefined as T,status:204};
  let v:unknown;try{v=await res.json();}catch{return {ok:false,error:answerCode("operations",method,path,"invalid_response"),status:503};}
  if(res.ok)return {ok:true,data:v as T,status:res.status};
  const e=v as {error?:unknown;code?:unknown;message?:unknown};
  return {ok:false,error:typeof e?.error==="string"?answerCode("operations",method,path,e.error):typeof e?.code==="string"?e.code:"request_failed",status:res.status};
 }catch{return {ok:false,error:answerCode("operations",method,path,"operations_unavailable"),status:0};}
}
export type NotificationApi=typeof api;
function Field({id,label,value,onChange,lang,numeric}:{id:string;label:string;value:string;onChange:(v:string)=>void;lang:Locale;numeric?:boolean}){
 return <KitField label={label} lang={lang}><input id={id} value={value} inputMode={numeric?"numeric":undefined} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></KitField>;
}
/**
 * The notification screens M37: own inbox, delivery queue, failures and delivery settings. A message is sent again only after the person confirms it.
 */
export function NotificationWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const {ask,dialog}=useConfirmDialog(lang);
 const failuresView=screen==="M37-S04",personal=screen==="M37-S01"||screen==="M37-S02";const [inbox,setInbox]=useState(false);
 const [rows,setRows]=useState<Job[]>([]),[state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [filter,setFilter]=useState(""),[sel,setSel]=useState<Job|null>(null),[attempts,setAttempts]=useState<Attempt[]>([]),[receipts,setReceipts]=useState<Receipt[]>([]);
 const [unread,setUnread]=useState<{attempts?:ReadFailure;receipts?:ReadFailure}>({});
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[when,setWhen]=useState("");
 const [cfg,setCfg]=useState<Settings|null>(null),[reason,setReason]=useState("");
 const [f,setF]=useState({ref:"",locale:"en",body:"",version:"",recipient:"",channel:"internal",opted:true,restricted:false,scope:"operational-notifications"});
 const [checkedIds,setCheckedIds]=useState<string[]>([]);
 // the filter is always valid for the current screen: the failures view offers only failure states and defaults to the one needing a person
 const eff=failuresView?((FAILURE_STATES as readonly string[]).includes(filter)?filter:"DEAD_LETTERED"):((STATES as readonly string[]).includes(filter)?filter:"");
 const onScreen=useRef<Job[]>([]);onScreen.current=rows;
 const load=useCallback(async(after?:Job,quiet=false)=>{
  const q:Record<string,string|number>={limit:25};
  if(eff)q.state=eff;
  if(after){q.afterAt=new Date(after.created_at).toISOString();q.afterId=after.item_id;}
  const r=await api<Job[]>("GET","connectors/M37/queue",undefined,q);
  if(r.ok){
   setRows(after?[...onScreen.current,...r.data]:joinFirstPage(r.data,quiet?onScreen.current:[],25,(j:Job)=>j.item_id).rows);setState("ready");if(!after)setCheckedIds([]);}
  else if(r.status===401){setNotice(r.error);setState(stayOpen("ready","signin"));}
  else if(!quiet||r.status===403){setRows([]);setNotice(r.error);setState(r.status===403?"forbidden":"error");}
 },[eff]);
 // The list keeps itself fresh. A timed read never drops ticked rows or pages already shown, and a passing failure leaves the list as it is.
 useAutoRefresh(()=>load(undefined,state==="ready"),screen!=="M37-S03"&&(state==="ready"||state==="error")&&!busy&&checkedIds.length===0);
 const loadSettings=useCallback(async()=>{
  const r=await api<Settings>("GET","connectors/M37/settings");
  if(r.ok){setCfg(r.data);setState("ready");}
  else{setNotice(r.error);setState(r.status===401?stayOpen("ready","signin"):r.status===403?"forbidden":"error");}
 },[]);
 useEffect(()=>{if(screen!=="M37-S03")void load();else void loadSettings();},[load,loadSettings,screen]);
 const pick=async(j:Job)=>{
  setSel(j);setAttempts([]);setReceipts([]);
  const [a,r]=await Promise.all([api<Attempt[]>("GET","connectors/M37/"+j.item_id+"/attempts",undefined,{limit:50}),api<Receipt[]>("GET","connectors/M37/"+j.item_id+"/receipts",undefined,{limit:50})]);
  if(a.ok)setAttempts(a.data);else setNotice(refusedMessage(t.refused,a.error,lang));
  if(r.ok)setReceipts(r.data);
  setUnread({attempts:a.ok?undefined:{status:a.status,code:a.error},receipts:r.ok?undefined:{status:r.status,code:r.error}});
 };
 // Resolves true only when the service confirmed the action, so a refused schedule or redrive keeps what the person typed.
 const run=async<T,>(method:"POST"|"PUT",path:string,body?:unknown,after?:(d:T)=>string):Promise<boolean>=>{
  if(busy)return false;setBusy(true);setNotice("");
  try{
   const r=await api<T>(method,path,body);
   if(!r.ok){setNotice(refusedMessage(t.refused,r.error,lang));return false;}
   setNotice(after?after(r.data):t.ok);if(screen!=="M37-S03")await load();if(sel)await pick(sel);
   return true;
  }finally{setBusy(false);}
 };
 // How far ahead is a hospital setting (message_plan_ahead_days): the service refuses a later date and says so.
 const scheduleIt=async()=>{
  if(!sel){setNotice(t.noSelection);return;}
  const d=new Date(facilityInputToIso(when));const now=Date.now();
  if(!when||Number.isNaN(d.getTime())||d.getTime()<=now){setNotice(t.scheduleInvalid);return;}
  const ok=await ask({title:t.schedule,message:t.scheduleConfirm+showTime(d)+"?",confirmLabel:t.schedule,tone:"primary"});
  if(!ok)return;
  void run("POST","connectors/M37/"+sel.item_id+"/schedule",{at:d.toISOString()}).then(ok=>{if(ok)setWhen("");});
 };
 const ack=()=>{if(!sel){setNotice(t.noSelection);return;}void run("POST","connectors/M37/"+sel.item_id+"/acknowledge");};
 const ackSelected=async()=>{
  if(busy||!checkedIds.length)return;
  setBusy(true);setNotice("");
  try{
   // Audit SY-12: one acknowledgement at a time, so a long selection never floods the service; acknowledging twice changes nothing.
   let okCount=0;
   for(const id of checkedIds){const r=await api("POST","connectors/M37/"+id+"/acknowledge");if(r.ok)okCount++;}
   const failCount=checkedIds.length-okCount;
   setNotice(failCount===0?`${t.batchDone}: ${okCount}`:`${okCount} ${t.batchPartial}: ${failCount}`);
   if(okCount>0)await load();
  }finally{setBusy(false);}
 };
 const register=()=>{
  if(!f.ref.trim()||f.ref.length>160||!f.body.trim()){setNotice(t.invalid);return;}
  void run<{version:number}>("POST","connectors/M37/templates",{templateRef:f.ref.trim(),locale:f.locale,body:f.body},d=>t.ok+" v"+d.version);
 };
 const activate=()=>{
  const v=Number(f.version);if(!f.ref.trim()||!Number.isInteger(v)||v<1){setNotice(t.invalid);return;}
  void run("POST","connectors/M37/templates/activate",{templateRef:f.ref.trim(),locale:f.locale,version:v});
 };
 const savePref=()=>{
  if(!f.recipient.trim()||f.recipient.length>160||!f.scope.trim()){setNotice(t.invalid);return;}
  void run("PUT","connectors/M37/preferences",{recipientRef:f.recipient.trim(),channel:f.channel,optedIn:f.opted,allowRestricted:f.opted&&f.restricted,consentScope:f.scope.trim(),locale:f.locale});
 };
 const saveSettings=async()=>{
  if(!cfg||busy)return;
  if(!Number.isInteger(cfg.ack)||cfg.ack<1||cfg.ack>1440||!Number.isInteger(cfg.receipt)||cfg.receipt<1||cfg.receipt>240){setNotice(t.invalid);return;}
  setBusy(true);setNotice("");
  try{
   const r=await api<{revision:number}>("PUT","connectors/M37/settings",{internalEnabled:cfg.internal,emailEnabled:cfg.email,smsEnabled:cfg.sms,pushEnabled:cfg.push,
    defaultLocale:cfg.locale,ackWindowMinutes:cfg.ack,receiptWaitMinutes:cfg.receipt,expectedRevision:cfg.revision});
   if(!r.ok){setNotice(refusedMessage(t.refused,r.error,lang));return;}
   setNotice(t.ok);await loadSettings();
  }finally{setBusy(false);}
 };
 const redrive=async()=>{
  if(!sel){setNotice(t.noSelection);return;}
  const why=reason.trim();if(why.length<8||why.length>200){setNotice(t.invalid);return;}
  const ok=await ask({title:t.redrive,message:t.confirmRedrive,confirmLabel:t.redrive,tone:"danger"});
  if(!ok)return;
  void run("POST","connectors/M37/"+sel.item_id+"/redrive",{reason:why}).then(ok=>{if(ok)setReason("");});
 };
 const label=(s:string)=>stateWord(lang,s);
 const shown=rows;
 return <section className={styles.root} lang={lang}>
  <div className={styles.head+" "+v24.rdHead}><div className={v24.rdTitle}><span className={v24.rdMark}><MessagesSquare aria-hidden="true"/></span><h1 data-module-id="M37" data-screen-id={screen}>{screenLabel(screen,lang)}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <div aria-live="polite">{notice&&state!=="error"&&<p className={styles.notice} role="status">{/^[a-z0-9]+(_[a-z0-9]+)+$/.test(notice)?refusedMessage("",notice,lang):notice}</p>}</div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {personal&&<PersonalInbox api={api} lang={lang} onAvailable={setInbox}/>}
  {state==="forbidden"&&!(personal&&inbox)&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState code={notice}/></div>}
  {state==="ready"&&screen!=="M37-S03"&&<div className={styles.panel}>
   <div className={styles.head}><h2>{failuresView?t.failuresTitle:"Notifications"}</h2>
    <div className={styles.actions}>
     {rows.some(j=>["DELIVERED","ESCALATED"].includes(j.state))&&<button type="button" className={v24.secondary} disabled={busy} onClick={()=>{const ackIds=rows.filter(j=>["DELIVERED","ESCALATED"].includes(j.state)).map(j=>j.item_id);const all=ackIds.every(id=>checkedIds.includes(id));setCheckedIds(all?[]:ackIds);}}><CheckCheck className="icon-md" aria-hidden="true"/>{t.selectAll}</button>}
     {checkedIds.length>0&&<button type="button" className={v24.primary} disabled={busy} onClick={()=>void ackSelected()}><Check className="icon-md" aria-hidden="true"/>{t.ackSelected} ({checkedIds.length})</button>}
     <button type="button" className={v24.secondary} disabled={busy} onClick={()=>void load()}><RefreshCw className="icon-md" aria-hidden="true"/>{t.refresh}</button>
    </div>
   </div>
   <label className={styles.field} htmlFor="n-filter">{t.state}<select id="n-filter" value={eff} onChange={e=>setFilter(e.target.value)}>{!failuresView&&<option value="">{t.all}</option>}{(failuresView?FAILURE_STATES:STATES).map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
   {!shown.length?<StateMessage kind="empty" message={t.empty}/>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th><span className="visually-hidden">{t.select}</span></th><th>{t.open}</th><th>{t.state}</th><th>{t.channel}</th><th>{t.template}</th><th>{t.attempts}</th><th>{t.sent}</th><th>{t.created}</th></tr></thead>
    <tbody>{shown.map(j=>{const ackable=["DELIVERED","ESCALATED"].includes(j.state);return <tr key={j.item_id}>
     <td><input type="checkbox" aria-label={t.select+": "+(noticeKind(j.template_ref,lang)||t.noTemplate)+", "+showTime(j.created_at)} disabled={!ackable||busy} checked={checkedIds.includes(j.item_id)} onChange={e=>setCheckedIds(prev=>e.target.checked?[...prev,j.item_id]:prev.filter(x=>x!==j.item_id))}/></td>
     <td><button type="button" className="button-open" aria-haspopup="dialog" onClick={()=>void pick(j)}><Eye className="icon-md" aria-hidden="true"/>{t.open}<span className="visually-hidden">: {noticeKind(j.template_ref,lang)||t.noTemplate}, {showTime(j.created_at)}</span></button></td>
     <td>{label(j.state)}</td><td>{stateWord(lang,j.channel)}</td><td>{noticeKind(j.template_ref,lang)||"—"}</td><td>{j.delivery_attempts}/{j.max_attempts}</td><td>{j.sent_at?showTime(j.sent_at):"—"}</td><td>{showTime(j.created_at)}</td></tr>;})}</tbody></table></div>}
   {rows.length>=25&&<div className={styles.actions}><button type="button" className={v24.secondary} disabled={busy} onClick={()=>void load(rows[rows.length-1])}><ChevronDown className="icon-md" aria-hidden="true"/>{t.more}</button></div>}
  </div>}
  {/* The chosen notification opens in front of the list, not below it. */}
  <DetailPanel open={!!sel&&screen!=="M37-S03"} onClose={()=>setSel(null)} title={noticeKind(sel?.template_ref,lang)||t.noTemplate} closeLabel={lang==="fr"?"Fermer":"Close"}>
  {sel&&<div className={styles.details}>
   {notice&&<p className={styles.notice} role="status">{notice}</p>}
   <dl>
    <div><dt>{t.template}</dt><dd>{noticeKind(sel.template_ref,lang)||t.noTemplate}</dd></div><div><dt>{t.created}</dt><dd>{showTime(sel.created_at)}</dd></div><div><dt>{t.state}</dt><dd>{label(sel.state)}</dd></div>
    {sel.next_attempt_at&&<div><dt>{t.nextAttempt}</dt><dd>{showTime(sel.next_attempt_at)}</dd></div>}
    {sel.ack_deadline_at&&<div><dt>{t.deadline}</dt><dd>{showTime(sel.ack_deadline_at)}</dd></div>}
    {sel.last_error_class&&<div><dt>{t.error}</dt><dd>{stateWord(lang,sel.last_error_class)}{sel.last_error_code?" · "+stateWord(lang,sel.last_error_code):""}</dd></div>}
    {sel.state==="DEAD_LETTERED"&&<div><dt>{t.dead}</dt><dd>{sel.dead_lettered_at?showTime(sel.dead_lettered_at):""}</dd></div>}
   </dl>
   <h3>{t.attemptsTitle}</h3>{unread.attempts?<UnreadList failure={unread.attempts}/>:!attempts.length?<p className={styles.muted}>{t.none}</p>:<ul>{attempts.map(a=><li key={a.attempt_id}>#{a.attempt_no} · {a.provider} · {label(a.outcome)}{a.error_code?" · "+label(a.error_code):""} · {showTime(a.created_at)}</li>)}</ul>}
   <h3>{t.receiptsTitle}</h3>{unread.receipts?<UnreadList failure={unread.receipts}/>:!receipts.length?<p className={styles.muted}>{t.none}</p>:<ul>{receipts.map(r=><li key={r.receipt_id}>{label(r.event_type)} · {r.provider} · {r.applied?t.applied:t.ignored} · {showTime(r.received_at)}</li>)}</ul>}
   {(screen==="M37-S02"||screen==="M37-S04")&&<div className={styles.actions}><button type="button" className={v24.primary} disabled={busy||!["DELIVERED","ESCALATED"].includes(sel.state)} onClick={ack}><Check className="icon-md" aria-hidden="true"/>{t.ack}</button></div>}
   {screen==="M37-S02"&&sel.state==="QUEUED"&&<div className={styles.grid}>
    <FacilityDateTimeInput id="sch-at" label={t.scheduleAt} lang={lang} value={when} onChange={setWhen}/>
    <div className={styles.actions}><button type="button" className={v24.primary} disabled={busy||!when} onClick={()=>void scheduleIt()}><CalendarClock className="icon-md" aria-hidden="true"/>{t.schedule}</button></div></div>}
   {screen==="M37-S04"&&sel.state==="DEAD_LETTERED"&&<div className={styles.grid}>
    <label className={styles.field} htmlFor="rd-why">{t.reason}<input id="rd-why" value={reason} maxLength={200} spellCheck={false} autoComplete="off" onChange={e=>setReason(e.target.value)}/></label>
    <div className={styles.actions}><button type="button" className={v24.primary} disabled={busy} onClick={()=>void redrive()}><RotateCcw className="icon-md" aria-hidden="true"/>{t.redrive}</button></div></div>}
  </div>}
  </DetailPanel>
  {screen==="M37-S04"&&<div className={styles.panel}><div className={styles.actions}>
    <button type="button" className={v24.primary} disabled={busy} onClick={()=>{void ask({title:t.sweepEsc,message:t.confirmSweep,confirmLabel:t.sweepEsc,tone:"primary"}).then(ok=>{if(ok)void run<{escalated:number}>("POST","connectors/M37/escalations/sweep",{},d=>t.escalated+": "+d.escalated);});}}><BellRing className="icon-md" aria-hidden="true"/>{t.sweepEsc}</button>
    <button type="button" className={v24.secondary} disabled={busy} onClick={()=>{void ask({title:t.sweepUnc,message:t.confirmSweep,confirmLabel:t.sweepUnc,tone:"primary"}).then(ok=>{if(ok)void run<{retried:number}>("POST","connectors/M37/unconfirmed/sweep",{},d=>t.retried+": "+d.retried);});}}><AlarmClock className="icon-md" aria-hidden="true"/>{t.sweepUnc}</button>
    <button type="button" className={v24.secondary} disabled={busy} onClick={()=>{void ask({title:t.dispatch,message:t.confirmDispatch,confirmLabel:t.dispatch,tone:"primary"}).then(ok=>{if(ok)void run("POST","connectors/M37/dispatch",{});});}}><Send className="icon-md" aria-hidden="true"/>{t.dispatch}</button></div></div>}
  {screen==="M37-S03"&&cfg&&<><ProviderShare api={api} lang={lang}/><DeliveryLimits api={api} lang={lang}/><RoleRoutes api={api} lang={lang}/><AlertCover api={api} lang={lang} revision={cfg.revision} onRevision={revision=>setCfg(c=>c&&{...c,revision})}/><UrgentAlertReceivers api={api} lang={lang} revision={cfg.revision} onRevision={revision=>setCfg(c=>c&&{...c,revision})}/><CriticalNoteRule api={api} lang={lang} revision={cfg.revision} onRevision={revision=>setCfg(c=>c&&{...c,revision})}/><ReceiptKeys lang={lang}/></>}
  {screen==="M37-S03"&&cfg&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void saveSettings();}}>
   <FormSection legend={t.settingsTitle} columns={2} note={t.settingsNote}>
    {([["internal",t.chInternal],["email",t.chEmail],["sms",t.chSms],["push",t.chPush]] as const).map(([k,l])=><CheckField key={k} id={"cfg-"+k} lang={lang} label={l} checked={cfg[k]} onChange={v=>setCfg({...cfg,[k]:v})}/>)}
    <Field lang={lang} numeric id="cfg-ack" label={t.ackWin} value={String(cfg.ack)} onChange={v=>setCfg({...cfg,ack:Number(v)})}/>
    <Field lang={lang} numeric id="cfg-rcpt" label={t.rcptWin} value={String(cfg.receipt)} onChange={v=>setCfg({...cfg,receipt:Number(v)})}/>
   </FormSection>
   <p className={styles.muted}>{t.revision}: {cfg.revision}</p>
   <div className="form-actions"><button type="submit" className={v24.primary} disabled={busy}><Save className="icon-md" aria-hidden="true"/>{t.saveSettings}</button></div>
  </form>}
  {screen==="M37-S03"&&<div className="form-stack">
   <FormSection legend={lang==="fr"?"Modèle de message":"Message template"} columns={2}>
    <Field lang={lang} id="tp-ref" label={t.tplRef} value={f.ref} onChange={v=>setF(s=>({...s,ref:v}))}/>
    <KitField label={t.tplLocale} lang={lang}><select id="tp-loc" value={f.locale} onChange={e=>setF(s=>({...s,locale:e.target.value}))}><option value="en">English</option><option value="fr">Français</option></select></KitField>
    <KitField label={t.tplBody} lang={lang} wide><textarea id="tp-body" rows={4} value={f.body} maxLength={2000} onChange={e=>setF(s=>({...s,body:e.target.value}))}/></KitField>
    <Field lang={lang} numeric id="tp-ver" label={t.tplVersion} value={f.version} onChange={v=>setF(s=>({...s,version:v}))}/>
    <div className="form-actions field-wide"><button type="button" className={v24.primary} disabled={busy} onClick={register}><FilePlus className="icon-md" aria-hidden="true"/>{t.register}</button><button type="button" className={v24.secondary} disabled={busy} onClick={activate}><Check className="icon-md" aria-hidden="true"/>{t.activate}</button></div>
   </FormSection>
   <FormSection legend={t.prefTitle} columns={2}>
    <Field lang={lang} id="pf-rec" label={t.recipient} value={f.recipient} onChange={v=>setF(s=>({...s,recipient:v}))}/>
    <KitField label={t.channel} lang={lang}><select id="pf-ch" value={f.channel} onChange={e=>setF(s=>({...s,channel:e.target.value}))}>{CHANNELS.map(c=><option key={c} value={c}>{stateWord(lang,c)}</option>)}</select></KitField>
    <Field lang={lang} id="pf-scope" label={t.scope} value={f.scope} onChange={v=>setF(s=>({...s,scope:v}))}/>
    <CheckField id="pf-opt" lang={lang} label={t.optedIn} checked={f.opted} onChange={v=>setF(s=>({...s,opted:v}))}/>
    <div className="field-check"><label htmlFor="pf-res"><input id="pf-res" type="checkbox" checked={f.restricted&&f.opted} disabled={!f.opted} onChange={e=>setF(s=>({...s,restricted:e.target.checked}))}/> <span>{t.restricted}</span></label></div>
    <div className="form-actions field-wide"><button type="button" className={v24.primary} disabled={busy} onClick={savePref}><Save className="icon-md" aria-hidden="true"/>{t.savePref}</button></div>
   </FormSection>
  </div>}
  <p className={styles.footer}>{t.notCertified}</p>
  {dialog}
 </section>;
}

/** M37-S03: whether receipt keys are set. The keys are deployment secrets (secret store); this screen never shows or edits them. */
function ReceiptKeys({lang}:{lang:"en"|"fr"}){
 const [state,setState]=useState<{configured:boolean;keyCount:number}|null|"error">(null);
 useEffect(()=>{void api<{configured:boolean;keyCount:number}>("GET","connectors/M37/receipt-keys").then(r=>setState(r.ok?r.data:"error"));},[]);
 const fr=lang==="fr";
 if(state===null)return null;
 return <div className={styles.panel} role="status"><h3>{fr?"Clés de reçu signé":"Signed receipt keys"}</h3>
  <p>{state==="error"?(fr?"État non disponible.":"Status not available."):state.configured?(fr?"Les clés de reçu sont définies ("+state.keyCount+"). Elles restent dans le coffre de secrets.":"Receipt keys are set ("+state.keyCount+"). They stay in the secret store.")
   :(fr?"Les clés de reçu ne sont pas définies : les reçus des fournisseurs sont refusés.":"Receipt keys are not set: provider receipts are refused.")}</p></div>;
}
