"use client";
/**
 * Notifications, exactly as drawn (2-doctor.html, the bell's page, 13 Dec 2026): the head "Notifications" with the person and the unread count,
 * Mark all read, Settings, Close; the tabs All / Unread / Action needed / Urgent / Read; the type and date filters; the list (Notification, Type,
 * When, Marks, Action: Open) with the preview beside it; and "Notification settings" (Back to list, Close, one line per kind).
 *
 * Read and command: the person's own inbox (/api/operations/proxy/connectors/M37/inbox) and its acknowledgement (POST …/<id>/acknowledge with
 * one Idempotency-Key per notification, kept until the server answers), the same as the bell. The inbox sends no type and no "action needed"
 * mark: those filters and tabs are drawn with the reason. The delivery choices have no read or write for the person: drawn, disabled.
 */
import {useCallback,useMemo,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {ArrowLeft,ArrowRight,Bell,BellRing,CheckCheck,Clock,Eye,MousePointerClick,Settings,Shapes,Tag,X} from "lucide-react";
import {uuidV4} from "../../../../lib/uuid";
import {csrfHeader} from "../../../../lib/clinical-bff";
import {showTime,facilityToday,useFacilityProfile} from "../../../../lib/facility-profile";
import {facilityDay} from "../../../../lib/facility-format";
import {useJsonRead} from "../DrawnMore";
import {Btn,Card,Head,Page,Panel,Pill,Table,Tabs,Unread,cx,fill,useLang,type Lang} from "./Kit";
import {NotificationPrefs} from "./NotificationPrefs";

type Item={id:string;title:string;patientName:string|null;severity:string;read:boolean;createdAt:string|null;deepLink:string|null;templateRef:string|null;state:string;ackDeadlineAt:string|null;escalated:boolean};
const str=(v:unknown)=>typeof v==="string"?v:null;
const inside=(v:string|null)=>v&&/^\/workforce\/[A-Za-z0-9/_?=&.-]*$/.test(v)?v:null;
function parseInbox(body:unknown):Item[]|null{
 const list=Array.isArray(body)?body:body&&typeof body==="object"?((body as {items?:unknown[]}).items??(body as {notifications?:unknown[]}).notifications??null):null;
 if(!Array.isArray(list))return null;
 return list.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"&&((x as Record<string,unknown>).item_id??(x as Record<string,unknown>).itemId??(x as Record<string,unknown>).notificationId??(x as Record<string,unknown>).id)!=null).map(x=>({
  id:String(x.item_id??x.itemId??x.notificationId??x.id),title:String(x.title??x.subject??x.template_ref??x.templateKey??x.message??""),patientName:str(x.patient_name)??str(x.patientName),
  severity:String(str(x.severity)??str(x.priority)??"MEDIUM").toUpperCase(),read:x.acknowledged===true||x.read===true||x.state==="ACKNOWLEDGED"||x.status==="ACKNOWLEDGED"||x.status==="READ",
  createdAt:str(x.created_at)??str(x.createdAt),deepLink:inside(str(x.deep_link)??str(x.deepLink)),
  templateRef:str(x.template_ref)??str(x.templateRef),state:String(str(x.state)??str(x.status)??"").toUpperCase(),
  ackDeadlineAt:str(x.ack_deadline_at)??str(x.ackDeadlineAt),escalated:!!(str(x.local_escalated_at)??str(x.localEscalatedAt))}));
}
const urgent=(i:Item)=>i.severity==="CRITICAL"||i.severity==="HIGH"||i.severity==="URGENT";
/** "Action needed", from the inbox's own fields (the reception Messages rule): delivered or escalated and not yet acknowledged. */
const actionNeeded=(i:Item)=>!i.read&&(i.state==="DELIVERED"||i.state==="ESCALATED"||i.escalated);
type Tab="all"|"unread"|"action"|"urgent"|"read";
const TEXT={
 en:{title:"Notifications",unreadN:"{n} unread",markAll:"Mark all read",settings:"Settings",close:"Close",tabs:"Notification lists",all:"All",unread:"Unread",action:"Action needed",urgent:"Urgent",read:"Read",
  types:"Type",allTypes:"All types",results:"Results",imaging:"Imaging",patients:"Patients",appointments:"Appointments",dates:"Date",allDates:"All dates",today:"Today",earlier:"Earlier",
  notification:"Notification",type:"Type",when:"When",marks:"Marks",actionCol:"Action",open:"Open",critical:"Critical",preview:"Choose a notification to preview it here.",what:"your notifications",
  partial:"Some notifications could not be marked read. Try again.",acknowledge:"Acknowledge",ackFailed:"Not acknowledged. Try again.",shown:"{n} shown",
  noType:"Not connected yet: the inbox sends no type for a notification.",noAction:"Not connected yet: the inbox sends no “action needed” mark.",
  settingsTitle:"Notification settings",backList:"Back to list",always:"Urgent and critical",alwaysLine:"Always on. They cannot be turned off.",ordinary:"Ordinary {k} notifications",stock:"Stock requests",
  noPrefs:"Not connected yet: your delivery choices have no read or write for you."},
 fr:{title:"Notifications",unreadN:"{n} non lues",markAll:"Tout marquer comme lu",settings:"Réglages",close:"Fermer",tabs:"Listes des notifications",all:"Toutes",unread:"Non lues",action:"Action requise",urgent:"Urgentes",read:"Lues",
  types:"Type",allTypes:"Tous les types",results:"Résultats",imaging:"Imagerie",patients:"Patients",appointments:"Rendez-vous",dates:"Date",allDates:"Toutes les dates",today:"Aujourd’hui",earlier:"Plus tôt",
  notification:"Notification",type:"Type",when:"Quand",marks:"Marques",actionCol:"Action",open:"Ouvrir",critical:"Critique",preview:"Choisissez une notification pour l’afficher ici.",what:"vos notifications",
  partial:"Certaines notifications n’ont pas pu être marquées comme lues. Réessayez.",acknowledge:"Acquitter",ackFailed:"Non acquittée. Réessayez.",shown:"{n} affichées",
  noType:"Pas encore relié : la boîte n’envoie pas le type d’une notification.",noAction:"Pas encore relié : la boîte n’envoie pas la marque « action requise ».",
  settingsTitle:"Réglages des notifications",backList:"Retour à la liste",always:"Urgentes et critiques",alwaysLine:"Toujours actives. Elles ne peuvent pas être coupées.",ordinary:"Notifications ordinaires : {k}",stock:"Demandes de stock",
  noPrefs:"Pas encore relié : vos choix de réception n’ont ni lecture ni écriture pour vous."},
} as const;

export function DoctorNotifications({lang:asked}:{lang?:Lang}){
 const hospital=useFacilityProfile();
 const lang=useLang(asked),t=TEXT[lang];
 const router=useRouter();
 const [again,setAgain]=useState(0);
 const inbox=useJsonRead<Item[]>("/api/operations/proxy/connectors/M37/inbox",parseInbox,again);
 const items=useMemo(()=>inbox.data??[],[inbox.data]);
 const [tab,setTab]=useState<Tab>("all"),[day,setDay]=useState<"all"|"today"|"earlier">("all"),[busy,setBusy]=useState(false),[problem,setProblem]=useState(""),[chosen,setChosen]=useState<string|null>(null),[view,setView]=useState<"list"|"settings">("list"),[typeF,setTypeF]=useState("");
 const keys=useRef(new Map<string,string>());
 const ack=useCallback(async(id:string)=>{let key=keys.current.get(id);if(!key){key=uuidV4();keys.current.set(id,key);}
  try{const r=await fetch("/api/operations/proxy/connectors/M37/"+encodeURIComponent(id)+"/acknowledge",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},credentials:"same-origin",body:"{}"});
   if(r.status>0&&r.status<500)keys.current.delete(id);return r.ok;}catch{return false;}},[]);
 const markAll=async()=>{const unread=items.filter(i=>!i.read);if(!unread.length)return;setBusy(true);setProblem("");
  let ok=0;for(const i of unread)if(await ack(i.id))ok++;
  setBusy(false);if(ok<unread.length)setProblem(t.partial);setAgain(n=>n+1);};
 const ackOne=async(id:string)=>{setBusy(true);setProblem("");const ok=await ack(id);setBusy(false);if(!ok)setProblem(t.ackFailed);setAgain(n=>n+1);};
 const today=facilityToday(),zone=hospital.timeZone??null;
 const byTab=tab==="unread"?items.filter(i=>!i.read):tab==="urgent"?items.filter(urgent):tab==="read"?items.filter(i=>i.read):tab==="action"?items.filter(actionNeeded):items;
 const types=useMemo(()=>[...new Set(items.map(i=>i.templateRef).filter((x):x is string=>!!x))].sort(),[items]);
 const list=byTab.filter(i=>(!typeF||i.templateRef===typeF)&&(day==="all"||!i.createdAt?day==="all":(facilityDay(i.createdAt,zone)===today)===(day==="today")));
 const ready=inbox.phase==="ready";
 const pick=items.find(i=>i.id===chosen)??null;
 const head=<Head icon={BellRing} title={view==="list"?t.title:t.settingsTitle} line={view==="list"&&ready?fill(t.unreadN,{n:items.filter(i=>!i.read).length}):undefined} id="nt-title" actions={view==="list"?<>
  <Btn primary tall icon={CheckCheck} busy={busy} why={ready&&!items.some(i=>!i.read)?t.unreadN.replace("{n}","0"):null} onClick={()=>void markAll()}>{t.markAll}</Btn>
  <Btn tall icon={Settings} onClick={()=>setView("settings")}>{t.settings}</Btn><Btn tall icon={X} onClick={()=>router.back()}>{t.close}</Btn></>
  :<><Btn tall icon={ArrowLeft} onClick={()=>setView("list")}>{t.backList}</Btn><Btn tall icon={X} onClick={()=>router.back()}>{t.close}</Btn></>}/>;
 if(view==="settings")return <Page data-drawn-doctor="notification-settings">{head}
  <Card icon={Settings} title={t.settingsTitle} id="nt-set">
   <NotificationPrefs lang={lang}/>
  </Card><div className={cx.end}/></Page>;
 return <Page data-drawn-doctor="notifications">{head}
  <Tabs idPrefix="nt" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"all",label:t.all,icon:Bell,count:ready?items.length:null},{key:"unread",label:t.unread,icon:Bell,count:ready?items.filter(i=>!i.read).length:null},
   {key:"action",label:t.action,icon:Bell,count:ready?items.filter(actionNeeded).length:null},{key:"urgent",label:t.urgent,icon:Bell,count:ready?items.filter(urgent).length:null},{key:"read",label:t.read,icon:Bell,count:ready?items.filter(i=>i.read).length:null}]}/>
  <div className={cx.bar}>
   <label className={cx.f}><span style={{flex:"none",whiteSpace:"nowrap"}}>{t.types}</span> <select className={cx.in} value={typeF} onChange={e=>setTypeF(e.target.value)} disabled={!types.length} aria-describedby={types.length?undefined:"nt-notype"}><option value="">{t.allTypes}</option>{types.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
   {!types.length&&<span id="nt-notype" className={cx.why}>{t.noType}</span>}
   <label className={cx.f}><span style={{flex:"none",whiteSpace:"nowrap"}}>{t.dates}</span> <select className={cx.in} value={day} onChange={e=>setDay(e.target.value as typeof day)}><option value="all">{t.allDates}</option><option value="today">{t.today}</option><option value="earlier">{t.earlier}</option></select></label>
  </div>
  <Panel idPrefix="nt" active={tab}>
   <div className={cx.grid2}>
    <Card icon={Bell} title={t.title} id="nt-list">
     {problem&&<p className={cx.note} role="alert">{problem}</p>}
     <Unread phase={inbox.phase} lang={lang} what={t.what}/>
     {ready&&<><Table lang={lang} caption={t.title} empty={list.length===0} cols={[{icon:Bell,label:t.notification},{icon:Shapes,label:t.type},{icon:Clock,label:t.when},{icon:Tag,label:t.marks},{icon:MousePointerClick,label:t.actionCol}]}>
      {list.map(i=><tr key={i.id} data-unread={i.read?undefined:""}><td><b className={cx.n}>{i.title||"—"}</b>{i.patientName&&<small>{i.patientName}</small>}</td>
       <td>{i.templateRef||<><span aria-hidden="true">—</span><span className={cx.why}>{t.noType}</span></>}</td><td>{i.createdAt?showTime(i.createdAt):"—"}</td>
       <td>{urgent(i)&&<Pill tone="urg">{i.severity==="CRITICAL"?t.critical:t.urgent}</Pill>}</td>
       <td><span data-row-actions=""><Btn primary icon={Eye} onClick={()=>setChosen(i.id)}>{t.open}</Btn></span></td></tr>)}
     </Table><p className={cx.showing}>{fill(t.shown,{n:list.length})}</p></>}
    </Card>
    <Card icon={Eye} title={pick?pick.title||t.notification:t.notification} id="nt-preview">
     {!pick?<p className={cx.empty}>{t.preview}</p>:<>
      {pick.patientName&&<p>{pick.patientName}</p>}<small>{pick.createdAt?showTime(pick.createdAt):"—"}</small>
      <div className={cx.acts}>{!pick.read&&<Btn primary tall icon={CheckCheck} busy={busy} onClick={()=>void ackOne(pick.id)}>{t.acknowledge}</Btn>}{pick.deepLink&&<Btn tall icon={ArrowRight} href={pick.deepLink}>{t.open}</Btn>}</div></>}
    </Card>
   </div>
  </Panel>
  <div className={cx.end}/>
 </Page>;
}
export default DoctorNotifications;
