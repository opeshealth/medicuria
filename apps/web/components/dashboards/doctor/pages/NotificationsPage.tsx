"use client";
/**
 * Notifications as drawn (2-doctor.html, the bell's "Notifications" page, 13 Dec 2026): the critical result banner (the platform's one
 * CriticalAlert), the head card with Back, "Notifications", "Everything that needs your attention" and "Mark all read", the Unread / Urgent /
 * All tabs, the list (title, patient · time · new, Urgent, Open) and "How I am told".
 *
 * Reads: the person's own inbox (/api/operations/proxy/connectors/M37/inbox, the same read and the same acknowledgement as the bell) and the
 * open critical laboratory values (/api/lab/proxy/critical/open). Open goes to the notification's own page. The escalation times of a
 * critical result are hospital settings this page cannot read yet, and the person's delivery choices have no read yet: both say so.
 */
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {ArrowLeft,ArrowRight,Bell,BellRing,CheckCheck,Mail,MessageSquare,Monitor,AlertTriangle,Inbox,List} from "lucide-react";
import {uuidV4} from "../../../../lib/uuid";
import {bff,csrfHeader} from "../../../../lib/clinical-bff";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {SOURCES,type Result} from "../../../../lib/dashboards/doctor.mjs";
import {showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {patientLabel,usePatientIdentities} from "../../../shared-pickers/pickers";
import {CriticalAlert,CriticalAlerts,StateMessage} from "../../kit";
import {DrawnCard,DrawnHead,DrawnTabs,drawn} from "../DrawnPage";
import {NotConnected,drawnMore,useJsonRead} from "../DrawnMore";
import {NotificationPrefs} from "../drawn/NotificationPrefs";
import {Pill,pageKit as k,usePageLang,type Lang} from "./PageKit";

type Item={id:string;title:string;patientName:string|null;severity:string;read:boolean;createdAt:string|null;deepLink:string|null};
const str=(v:unknown)=>typeof v==="string"?v:null;
/** Only an address inside the staff workspace is followed; anything else opens the notification's own page. */
const inside=(v:string|null)=>v&&/^\/workforce\/[A-Za-z0-9/_?=&.-]*$/.test(v)?v:null;
function parseInbox(body:unknown):Item[]|null{
 const list=Array.isArray(body)?body:body&&typeof body==="object"?((body as {items?:unknown[]}).items??(body as {notifications?:unknown[]}).notifications??null):null;
 if(!Array.isArray(list))return null;
 return list.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"&&((x as Record<string,unknown>).item_id??(x as Record<string,unknown>).itemId??(x as Record<string,unknown>).notificationId??(x as Record<string,unknown>).id)!=null).map(x=>({
  id:String(x.item_id??x.itemId??x.notificationId??x.id),
  title:String(x.title??x.subject??x.template_ref??x.templateKey??x.message??""),
  patientName:str(x.patient_name)??str(x.patientName),
  severity:String(str(x.severity)??str(x.priority)??"MEDIUM").toUpperCase(),
  read:x.acknowledged===true||x.read===true||x.state==="ACKNOWLEDGED"||x.status==="ACKNOWLEDGED"||x.status==="READ",
  createdAt:str(x.created_at)??str(x.createdAt),
  deepLink:inside(str(x.deep_link)??str(x.deepLink)),
 }));
}
const urgent=(i:Item)=>i.severity==="CRITICAL"||i.severity==="HIGH"||i.severity==="URGENT";
const LAB_CRITICAL=SOURCES.find(x=>x.id==="labCritical")!;
const pCrit=(body:unknown)=>LAB_CRITICAL.parse(body) as Result[]|null;
type Tab="unread"|"urgent"|"all";
const TEXT={
 en:{title:"Notifications",line:"Everything that needs your attention",back:"Back",markAll:"Mark all read",tabs:"Notification lists",unread:"Unread",urgent:"Urgent",all:"All",
  open:"Open",fresh:"new",none:"Nothing here.",reading:"Reading your notifications…",failed:"Your notifications could not be read. This does not mean there are none.",
  partial:"Some could not be marked as read. Try again.",untitled:"Notification",
  criticalTitle:"A critical result must be acknowledged with the action taken.",criticalDetail:"{who}, {what}: not acknowledged.",criticalResult:"critical laboratory value",
  ackNow:"Acknowledge now",escalationRule:"Not acknowledged after {min} minutes, it goes to {role}.",escalationNotYet:"When an unacknowledged critical result goes to the head of department and to the director is a hospital setting this page cannot read yet.",
  told:"How I am told",screen:"On screen",sms:"SMS for urgent items",email:"Email daily summary",
  criticalOn:"Critical results cannot be switched off."},
 fr:{title:"Notifications",line:"Tout ce qui demande votre attention",back:"Retour",markAll:"Tout marquer comme lu",tabs:"Listes de notifications",unread:"Non lues",urgent:"Urgentes",all:"Toutes",
  open:"Ouvrir",fresh:"nouveau",none:"Rien ici.",reading:"Lecture de vos notifications…",failed:"Vos notifications n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune.",
  partial:"Certaines n’ont pas pu être marquées comme lues. Réessayez.",untitled:"Notification",
  criticalTitle:"Un résultat critique doit être accusé avec la conduite tenue.",criticalDetail:"{who}, {what} : non accusé.",criticalResult:"valeur critique de laboratoire",
  ackNow:"Accuser réception maintenant",escalationRule:"Sans accusé après {min} minutes, il passe à {role}.",escalationNotYet:"Le délai après lequel un résultat critique non accusé passe au chef de service puis au directeur est un paramètre de l’hôpital que cette page ne peut pas encore lire.",
  told:"Comment je suis prévenu",screen:"À l’écran",sms:"SMS pour les urgences",email:"Résumé quotidien par e-mail",
  criticalOn:"Les résultats critiques ne peuvent pas être désactivés."},
} as const;

export function NotificationsPage({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const lang=usePageLang(asked),t=TEXT[lang];
 const [again,setAgain]=useState(0);
 const inbox=useJsonRead<Item[]>("/api/operations/proxy/connectors/M37/inbox",parseInbox,again);
 const now=useMemo(()=>new Date(),[]);
 const critical=useJsonRead<Result[]>(LAB_CRITICAL.url(now),pCrit);
 const openCritical=(critical.data??[]).filter(r=>r.status==="OPEN"||r.status==="");
 const who=usePatientIdentities(openCritical.map(r=>r.patientId));
 const items=inbox.data??[];
 const [tab,setTab]=useState<Tab>("unread"),[busy,setBusy]=useState(false),[problem,setProblem]=useState("");
 const keys=useRef(new Map<string,string>());
 const ack=useCallback(async(id:string)=>{let key=keys.current.get(id);if(!key){key=uuidV4();keys.current.set(id,key);}
  try{const r=await fetch("/api/operations/proxy/connectors/M37/"+encodeURIComponent(id)+"/acknowledge",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},credentials:"same-origin",body:"{}"});
   if(r.status>0&&r.status<500)keys.current.delete(id);return r.ok;}catch{return false;}},[]);
 const markAll=async()=>{const unread=items.filter(i=>!i.read);if(!unread.length)return;setBusy(true);setProblem("");
  let ok=0;for(const i of unread)if(await ack(i.id))ok++;
  setBusy(false);if(ok<unread.length)setProblem(t.partial);setAgain(n=>n+1);};
 useEffect(()=>{setProblem("");},[tab]);
 const list=tab==="unread"?items.filter(i=>!i.read):tab==="urgent"?items.filter(urgent):items;
 const ready=inbox.phase==="ready";
 const first=openCritical[0];
 // The hospital's critical-result escalation timers (M11 ESCALATION_TIMER, active versions only), read through the lab config read.
 const [timers,setTimers]=useState<{min:number;role:string}[]|null>(null);
 useEffect(()=>{if(!first)return;let live=true;
  void bff<{versions?:Record<string,unknown>[]}>("lab","GET","config/ESCALATION_TIMER").then(r=>{if(!live||!r.ok||!Array.isArray(r.data?.versions))return;
   setTimers(r.data.versions.filter(v=>v.status==="ACTIVE"&&typeof v.timerSeconds==="number"&&typeof v.escalateToRoleCode==="string")
    .map(v=>({min:Math.round((v.timerSeconds as number)/60),role:(v.escalateToRoleCode as string).replace(/_/g," ").toLowerCase()})).sort((a,b)=>a.min-b.min));});
  return()=>{live=false;};},[first]);
 const detailPath=screenPath("M37-S02");
 return <div className={drawnMore.page} data-drawn-notifications="">
  {first&&<CriticalAlerts label={t.criticalTitle}><CriticalAlert id={first.id} title={t.criticalTitle}
   detail={t.criticalDetail.replace("{who}",patientLabel(who[first.patientId]?{...who[first.patientId],age:null}:undefined,lang)).replace("{what}",first.interpretation??t.criticalResult)}
   href={screenPath("M11-S08")} actionLabel={t.ackNow}/></CriticalAlerts>}
  {first&&(timers&&timers.length?<p role="note">{timers.map(x=>t.escalationRule.replace("{min}",String(x.min)).replace("{role}",x.role)).join(" ")}</p>:<NotConnected>{t.escalationNotYet}</NotConnected>)}
  <DrawnHead icon={BellRing} title={t.title} line={t.line} id="nt-title" actions={<>
   <button type="button" className="button-secondary" onClick={()=>window.history.back()}><ArrowLeft aria-hidden="true"/>{t.back}</button>
   <button type="button" className="button-primary" disabled={busy||!items.some(i=>!i.read)} aria-busy={busy||undefined} onClick={()=>void markAll()}><CheckCheck aria-hidden="true"/>{t.markAll}</button></>}/>
  <DrawnTabs idPrefix="nt" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"unread",label:t.unread,icon:Inbox,count:ready?items.filter(i=>!i.read).length:undefined},{key:"urgent",label:t.urgent,icon:AlertTriangle,count:ready?items.filter(urgent).length:undefined},
   {key:"all",label:t.all,icon:List,count:ready?items.length:undefined}]}/>
  <div id={"nt-panel-"+tab} role="tabpanel" aria-labelledby={"nt-tab-"+tab}>
   <DrawnCard icon={Bell} title={{unread:t.unread,urgent:t.urgent,all:t.all}[tab]} titleId="nt-list-h">
    {problem&&<StateMessage kind="error" message={problem}/>}
    {inbox.phase==="reading"&&<StateMessage kind="loading" message={t.reading}/>}
    {(inbox.phase==="failed"||inbox.phase==="denied"||inbox.phase==="off"||inbox.phase==="login")&&<StateMessage kind="unavailable" message={t.failed} onRetry={()=>setAgain(n=>n+1)} lang={lang}/>}
    {ready&&(list.length===0?<p className={drawnMore.none}>{t.none}</p>:<ul className={k.lines}>{list.map(i=><li key={i.id}>
     <span><b>{i.title||t.untitled}</b><small>{[i.patientName,i.createdAt?showTime(i.createdAt,{part:"time"}):null,i.read?null:t.fresh].filter(Boolean).join(" · ")}</small></span>
     {urgent(i)&&<Pill tone="urgent">{t.urgent}</Pill>}
     <Link href={i.deepLink??detailPath+"?notification="+encodeURIComponent(i.id)} prefetch={false} className={"button-primary "+drawn.rowAction}><ArrowRight aria-hidden="true"/>{t.open}</Link>
    </li>)}</ul>)}
   </DrawnCard>
  </div>
  <DrawnCard icon={MessageSquare} title={t.told} titleId="nt-told-h">
   <ul className={k.settings}><li><span><Monitor aria-hidden="true" width={16} height={16}/> {t.screen}</span></li><li><span><MessageSquare aria-hidden="true" width={16} height={16}/> {t.sms}</span></li><li><span><Mail aria-hidden="true" width={16} height={16}/> {t.email}</span></li></ul>
   <NotificationPrefs lang={lang}/>
   <p className={k.muted}><b>{t.criticalOn}</b></p>
  </DrawnCard>
 </div>;
}
export default NotificationsPage;
