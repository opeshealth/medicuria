"use client";
/**
 * Notifications, exactly as drawn (2-doctor.html, the bell's page, 13 Dec 2026): the head "Notifications" with the person and the unread count,
 * Mark all read, Settings, Close; the tabs All / Unread / Action needed / Urgent / Read; the type and date filters; the list (Notification, Type,
 * When, Marks, Action: Open) with the preview beside it; and "Notification settings" (Back to list, Close, one line per kind).
 *
 * Read and command: the person's own inbox (/api/operations/proxy/connectors/M37/inbox) and its acknowledgement (POST …/<id>/acknowledge with
 * one Idempotency-Key per notification, kept until the server answers), the same as the bell. The inbox sends no type and no "action needed"
 * mark: those filters and tabs are drawn with the reason. The delivery choices have no read or write for the person: drawn, disabled.
 *
 * For the receptionist (useDrawnReception) the page follows 4-reception.html: search, marks, pages of 8, and one notification as its own page
 * (What happened, Linked record, Action required with the note, History) with a printed record. The bell opens it on ?item=<id>. Who did what and
 * when comes from GET …/<id>/history; the service sends staff accounts, and the staff directory gives their names (a dash when it cannot).
 *
 * Read and acknowledged are two things for every role: "Mark all read" (POST …/inbox/read) never acknowledges, so an urgent or critical alert keeps
 * its Acknowledge button and stays under "Action needed" until somebody acknowledges it.
 */
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import {ArrowLeft,ArrowRight,Bell,BellRing,CheckCheck,Clock,ExternalLink,Eye,FileText,History,Info,ListChecks,MousePointerClick,Printer,Settings,Shapes,Tag,X} from "lucide-react";
import {uuidV4} from "../../../../lib/uuid";
import {csrfHeader} from "../../../../lib/clinical-bff";
import {useNoticeRecords} from "../../../../lib/app-shell/notice-record";
import {showTime,facilityToday,useFacilityProfile} from "../../../../lib/facility-profile";
import {facilityDay} from "../../../../lib/facility-format";
import {shownPhase,useJsonRead} from "../DrawnMore";
import {useAutoRefresh} from "../../../../lib/app-shell/auto-refresh";
import {Btn,Card,Head,Page,Panel,Pill,Table,Tabs,Unread,cx,fill,useLang,type Lang} from "./Kit";
import {NotificationPrefs} from "./NotificationPrefs";
import {useDrawnReception} from "../../../app-shell/ShellControls";
import {noticeRef,noticeWhen,ownWords} from "../../../../lib/app-shell/notice-words";
import {notificationHref} from "../../../../lib/notification-links";
import {markNoticesRead,noticeFacts} from "../../../../lib/app-shell/notice-read";
import {NurseReportForDoctor} from "../../../nursing/NurseReportForDoctor";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import nt from "./notifications.module.css";

/** Rows on one page of the reception list, as drawn. */
const PER_PAGE=8;
type Item={id:string;title:string;body:string|null;reference:string|null;patientName:string|null;severity:string;
 /** read: marked read by this person, or acknowledged. acked: acknowledged. actionRequired and noteRequired are the server's rules. */
 read:boolean;acked:boolean;actionRequired:boolean;noteRequired:boolean;/** Told of an emergency that is over, and this reader never answered it. */over:boolean;
 sender:string|null;ackedBy:string|null;ackedAt:string|null;ackNote:string|null;createdAt:string|null;deepLink:string|null;templateRef:string|null;/** noticeRef: "system" for a notice of the system. */ref:string|null;ackDeadlineAt:string|null};
const str=(v:unknown)=>typeof v==="string"?v:null;
const inside=(v:string|null)=>v&&/^\/workforce\/[A-Za-z0-9/_?=&.-]*$/.test(v)?v:null;
function parseInbox(body:unknown):Item[]|null{
 const list=Array.isArray(body)?body:body&&typeof body==="object"?((body as {items?:unknown[]}).items??(body as {notifications?:unknown[]}).notifications??null):null;
 if(!Array.isArray(list))return null;
 return list.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"&&((x as Record<string,unknown>).item_id??(x as Record<string,unknown>).itemId??(x as Record<string,unknown>).notificationId??(x as Record<string,unknown>).id)!=null).map(x=>({
  id:String(x.item_id??x.itemId??x.notificationId??x.id),title:String(x.title??x.subject??x.template_ref??x.templateKey??x.message??""),body:str(x.body)??str(x.summary),reference:str(x.reference),patientName:str(x.patient_name)??str(x.patientName),
  severity:String(str(x.severity)??str(x.priority)??"MEDIUM").toUpperCase(),...noticeFacts(x),over:x.announcement===true&&x.acknowledged===true&&!x.acknowledged_by,sender:str(x.sender_ref),ackedBy:str(x.acknowledged_by),ackedAt:str(x.acknowledged_at),ackNote:str(x.acknowledgement_note),
  createdAt:str(x.created_at)??str(x.createdAt),deepLink:inside(str(x.deep_link)??str(x.deepLink)),
  templateRef:str(x.template_ref)??str(x.templateRef),ref:noticeRef(x),ackDeadlineAt:str(x.ack_deadline_at)??str(x.ackDeadlineAt)}));
}
type Step={event:string;at:string|null;actor:string|null;to:string|null;note:string|null};
function parseHistory(body:unknown):Step[]|null{
 return Array.isArray(body)?body.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object").map(x=>({event:String(x.event??""),at:str(x.occurred_at),actor:str(x.actor_ref),to:str(x.to_ref),note:str(x.note)})):null;
}
type NameOf=(ref:string|null)=>string;
/** Names of staff accounts, read only where a name is shown. A role is named by its key in words; an unknown account is a dash. */
function Names({children}:{children:(name:NameOf)=>ReactNode}){
 const staff=useStaffDirectory();
 return <>{children(ref=>!ref?"—":ref.startsWith("role:")?ref.slice(5).replace(/_+/g," ").toLowerCase():staff.find(ref.replace(/^staff:/,""))?.displayName??"—")}</>;
}
/** The drawn History of one notification: what happened, when, by whom, and the note. */
function NoticeHistory({id,again,lang,name,raisedAt}:{id:string;again:number;lang:Lang;name:NameOf;raisedAt:string|null}){
 const t=TEXT[lang];
 const read=useJsonRead<Step[]>("/api/operations/proxy/connectors/M37/"+encodeURIComponent(id)+"/history",parseHistory,again);
 const word=(s:Step)=>s.event==="RAISED"?t.raised:s.event==="DELIVERED"?fill(t.deliveredTo,{who:name(s.to)}):s.event==="READ"?t.markedRead:s.event==="FORWARDED"?fill(t.forwardedTo,{who:name(s.to)})
  :s.event==="ESCALATED"?t.escalated:s.event==="ACKNOWLEDGED"?t.acknowledged:s.event;
 // Without an answer only what the inbox itself says is shown.
 if(!read.data)return <><ol className={nt.history}><li><b>{t.raised}</b><small>{noticeWhen(raisedAt,lang)}</small></li></ol><Unread phase={read.phase} lang={lang} what={t.historyWhat}/></>;
 return <ol className={nt.history} data-notification-history>{read.data.map((s,i)=><li key={i}><b>{word(s)}</b>
  <small>{noticeWhen(s.at,lang)} · {s.event==="DELIVERED"||s.event==="ESCALATED"?t.system:name(s.actor)}</small>{s.note&&<p className={nt.text}>{s.note}</p>}</li>)}</ol>;
}
const urgent=(i:Item)=>i.severity==="CRITICAL"||i.severity==="HIGH"||i.severity==="URGENT";
/** "Action needed" is the server's rule: escalated, or urgent, and not yet acknowledged. Reading does not end it. */
const actionNeeded=(i:Item)=>i.actionRequired;
type Tab="all"|"unread"|"action"|"urgent"|"read";
const TEXT={
 en:{title:"Notifications",unreadN:"{n} unread",markAll:"Mark all read",settings:"Settings",close:"Close",tabs:"Notification lists",all:"All",unread:"Unread",action:"Action needed",urgent:"Urgent",read:"Read",
  types:"Type",allTypes:"All types",results:"Results",imaging:"Imaging",patients:"Patients",appointments:"Appointments",dates:"Date",allDates:"All dates",today:"Today",earlier:"Earlier",
  notification:"Notification",type:"Type",when:"When",marks:"Marks",actionCol:"Action",open:"Open",critical:"Critical",preview:"Choose a notification to preview it here.",what:"your notifications",
  partial:"Some notifications could not be marked read. Try again.",acknowledge:"Acknowledge",ackFailed:"Not acknowledged. Try again.",shown:"{n} shown",
  typeNames:{"staff-message":"Message","staff-reply":"Reply"} as Record<string,string>,settingsTitle:"Notification settings",backList:"Back to list",always:"Urgent and critical",alwaysLine:"Always on. They cannot be turned off.",ordinary:"Ordinary {k} notifications",stock:"Stock requests",
  unreadDrawn:"{n} unread",markAllDrawn:"Mark all read",search:"Search notifications",noMatch:"No notification matches.",acknowledged:"Acknowledged",shownPage:"{n} shown · page {p} of {pages}",pages:"Pages",pageN:"Page {p}",
  details:"Full details",openRecord:"Open record",noRecord:"This notification names no record to open",print:"Print",preview2:"Print preview",back:"Back",whatHappened:"What happened",who:"Who",ackBy:"Acknowledge by",record:"Record",linked:"Linked record",
  required:"Action required",mustAck:"Read it, then acknowledge it.",noAction:"No action is required. This is for your information.",history:"History",raised:"Raised",
  from:"From",system:"System",historyWhat:"the history of this notification",deliveredTo:"Delivered to {who}",markedRead:"Marked read",forwardedTo:"Forwarded to {who}",escalated:"Escalated",ackedBy:"Acknowledged by {who}, {at}",over:"The emergency is over. Nothing to do.",
  noteOptional:"Note (optional)",noteRequired:"Note (required: what you did)",noteNeeded:"Write what you did before acknowledging a critical notification.",notFound:"This notification is not in your list."},
 fr:{title:"Notifications",unreadN:"{n} non lues",markAll:"Tout marquer lu",settings:"Réglages",close:"Fermer",tabs:"Listes des notifications",all:"Toutes",unread:"Non lues",action:"Action requise",urgent:"Urgentes",read:"Lues",
  types:"Type",allTypes:"Tous les types",results:"Résultats",imaging:"Imagerie",patients:"Patients",appointments:"Rendez-vous",dates:"Date",allDates:"Toutes les dates",today:"Aujourd’hui",earlier:"Plus tôt",
  notification:"Notification",type:"Type",when:"Quand",marks:"Marques",actionCol:"Action",open:"Ouvrir",critical:"Critique",preview:"Choisissez une notification pour l’afficher ici.",what:"vos notifications",
  partial:"Certaines notifications n’ont pas pu être marquées comme lues. Réessayez.",acknowledge:"Acquitter",ackFailed:"Non acquittée. Réessayez.",shown:"{n} affichées",
  typeNames:{"staff-message":"Message","staff-reply":"Réponse"} as Record<string,string>,settingsTitle:"Réglages des notifications",backList:"Retour à la liste",always:"Urgentes et critiques",alwaysLine:"Toujours actives. Elles ne peuvent pas être coupées.",ordinary:"Notifications ordinaires : {k}",stock:"Demandes de stock",
  unreadDrawn:"{n} non lus",markAllDrawn:"Tout marquer lu",search:"Rechercher dans les notifications",noMatch:"Aucune notification ne correspond.",acknowledged:"Acquittée",shownPage:"{n} affichées · page {p} sur {pages}",pages:"Pages",pageN:"Page {p}",
  details:"Tous les détails",openRecord:"Ouvrir le dossier",noRecord:"Cette notification ne nomme aucun dossier à ouvrir",print:"Imprimer",preview2:"Aperçu avant impression",back:"Retour",whatHappened:"Ce qui s’est passé",who:"Qui",ackBy:"À acquitter avant",record:"Dossier",linked:"Dossier lié",
  required:"Action requise",mustAck:"Lisez-la, puis acquittez-la.",noAction:"Aucune action requise. Ceci est pour votre information.",history:"Historique",raised:"Émise",
  from:"De",system:"Système",historyWhat:"l’historique de cette notification",deliveredTo:"Remise à {who}",markedRead:"Marquée comme lue",forwardedTo:"Transférée à {who}",escalated:"Escaladée",ackedBy:"Acquittée par {who}, {at}",over:"L’urgence est terminée. Rien à faire.",
  noteOptional:"Note (facultatif)",noteRequired:"Note (obligatoire : ce que vous avez fait)",noteNeeded:"Écrivez ce que vous avez fait avant d’acquitter une notification critique.",notFound:"Cette notification n’est pas dans votre liste."},
} as const;

export function DoctorNotifications({lang:asked}:{lang?:Lang}){
 const hospital=useFacilityProfile();
 const lang=useLang(asked),t=TEXT[lang];
 const router=useRouter();
 const [again,setAgain]=useState(0);
 const inbox=useJsonRead<Item[]>("/api/operations/proxy/connectors/M37/inbox",parseInbox,again);
 // New messages appear by themselves; the list, the opened one and what is typed stay on screen while it reads.
 useAutoRefresh(()=>setAgain(n=>n+1));
 // Ids the service confirmed as read since the inbox was fetched, so opening one does not reload the page under the reader.
 const [marked,setMarked]=useState<ReadonlySet<string>>(new Set());
 const items=useMemo(()=>(inbox.data??[]).map(i=>({...i,title:ownWords(i.title,lang,i.ref),body:i.body&&ownWords(i.body,lang,i.ref),read:i.read||marked.has(i.id)})),[inbox.data,marked,lang]);
 const [tab,setTab]=useState<Tab>("all"),[day,setDay]=useState<"all"|"today"|"earlier">("all"),[busy,setBusy]=useState(false),[problem,setProblem]=useState(""),[chosen,setChosen]=useState<string|null>(null),[view,setView]=useState<"list"|"settings"|"detail"|"print">("list"),[typeF,setTypeF]=useState("");
 // The reception drawing's page: null for every other role, whose page stays as it is.
 const desk=useDrawnReception(),wanted=useSearchParams()?.get("item")??null;
 const [q,setQ]=useState(""),[page,setPage]=useState(1);
 // Opened from the bell on one notification: its own page for reception, the preview beside the list for every other role.
 useEffect(()=>{if(!wanted)return;setChosen(wanted);if(desk)setView("detail");},[desk,wanted]);
 useEffect(()=>setPage(1),[q,tab,day,typeF]);
 const openOne=(id:string)=>{setChosen(id);setProblem("");setView("detail");};
 // Back to the list drops ?item=, so the same notification can be opened from the bell again.
 const toList=()=>{setView("list");setProblem("");if(wanted)router.replace(window.location.pathname);};
 const keys=useRef(new Map<string,string>());
 /** Empty when acknowledged, otherwise the service's code. The note is sent only by a page that offers the field; the service decides whether it is needed. */
 const ack=useCallback(async(id:string,note?:string):Promise<string>=>{let key=keys.current.get(id);if(!key){key=uuidV4();keys.current.set(id,key);}
  try{const r=await fetch("/api/operations/proxy/connectors/M37/"+encodeURIComponent(id)+"/acknowledge",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},credentials:"same-origin",body:JSON.stringify(note===undefined?{}:{note})});
   if(r.status>0&&r.status<500&&r.status!==401)keys.current.delete(id);if(r.ok)return "";
   const b=await r.json().catch(()=>null) as {error?:unknown}|null;return typeof b?.error==="string"?b.error:"failed";}catch{return "failed";}},[]);
 const markRead=useCallback(async(ids:string[])=>{const done=await markNoticesRead(ids);
  if(done.size){setMarked(m=>new Set([...m,...done]));window.dispatchEvent(new Event("medicuria:inbox-updated"));}
  return done.size===ids.length;},[]);
 const markAll=async()=>{const unread=items.filter(i=>!i.read).map(i=>i.id);if(!unread.length)return;setBusy(true);setProblem("");
  const ok=await markRead(unread);setBusy(false);if(!ok)setProblem(t.partial);setAgain(n=>n+1);};
 const [note,setNote]=useState("");
 const noteField=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>setNote(""),[chosen]);
 const ackOne=async(id:string,said?:string)=>{setBusy(true);setProblem("");const code=await ack(id,said);setBusy(false);
  if(code){setProblem(code==="acknowledgement_note_required"?t.noteNeeded:t.ackFailed);if(code==="acknowledgement_note_required")noteField.current?.focus();return;}
  window.dispatchEvent(new Event("medicuria:inbox-updated"));setAgain(n=>n+1);};
 const today=facilityToday(),zone=hospital.timeZone??null;
 const byTab=tab==="unread"?items.filter(i=>!i.read):tab==="urgent"?items.filter(urgent):tab==="read"?items.filter(i=>i.read):tab==="action"?items.filter(actionNeeded):items;
 /** Type, from the inbox template_ref: known kinds in words, any other shown by its reference with dashes as spaces. */
 const typeName=(ref:string)=>t.typeNames[ref]??ref.replace(/[-_]+/g," ");
 const types=useMemo(()=>[...new Set(items.map(i=>i.templateRef).filter((x):x is string=>!!x))].sort(),[items]);
 const words=q.trim().toLowerCase();
 const list=byTab.filter(i=>(!desk||!words||[i.title,i.body,i.patientName,i.reference].filter(Boolean).join(" ").toLowerCase().includes(words))&&(!typeF||i.templateRef===typeF)&&(day==="all"||!i.createdAt?day==="all":(facilityDay(i.createdAt,zone)===today)===(day==="today")));
 const inboxPhase=shownPhase(inbox),ready=inboxPhase==="ready";
 const pick=items.find(i=>i.id===chosen)??null;
 // Whose result and which test, for a reader who may see it; never the reference the service sends.
 const recordOf=useNoticeRecords(items.map(i=>i.reference),lang);
 // As drawn for reception, a notification that is previewed or opened is marked read, once. Other roles mark read with the button only.
 const toRead=desk&&pick&&!pick.read?pick.id:null,tried=useRef<string|null>(null);
 useEffect(()=>{if(toRead&&tried.current!==toRead){tried.current=toRead;void markRead([toRead]);}},[toRead,markRead]);
 const pages=Math.max(1,Math.ceil(list.length/PER_PAGE)),at=Math.min(page,pages),shown=desk?list.slice((at-1)*PER_PAGE,at*PER_PAGE):list;
 const unreadLine=ready?fill(desk?t.unreadDrawn:t.unreadN,{n:items.filter(i=>!i.read).length}):undefined;
 const when=(v:string|null)=>desk?noticeWhen(v,lang):v?showTime(v):"—";
 const marks=(i:Item)=><>{urgent(i)&&<Pill tone="urg">{i.severity==="CRITICAL"?t.critical:t.urgent}</Pill>}
  {desk&&(i.acked?<Pill tone="ok">{t.acknowledged}</Pill>:actionNeeded(i)?<Pill tone="warn">{t.action}</Pill>:null)}</>;
 if(desk&&(view==="detail"||view==="print")){
  const close=<Btn tall icon={X} onClick={()=>router.back()}>{t.close}</Btn>;
  if(!pick)return <Page data-drawn-doctor="notification">
   <Head icon={BellRing} title={t.notification} id="nt-title" actions={<><Btn tall icon={ArrowLeft} onClick={toList}>{t.backList}</Btn>{close}</>}/>
   <Unread phase={inboxPhase} lang={lang} what={t.what}/>{ready&&<p className={cx.empty} role="status">{t.notFound}</p>}</Page>;
  const record=recordOf(pick.reference)||pick.patientName||"—",todo=pick.acked?null:actionNeeded(pick)||urgent(pick)?t.mustAck:t.noAction;
  if(view==="print"){
   const place=hospital.values,city=place.city;
   // The printed record is bilingual, as drawn; a fact the server does not send stays a dash.
   return <Names>{name=><Page data-drawn-doctor="notification-print">
    <div className={nt.head}><Head icon={Printer} title={t.preview2} id="nt-title" actions={<><Btn tall icon={ArrowLeft} onClick={()=>setView("detail")}>{t.back}</Btn><Btn primary tall icon={Printer} onClick={()=>window.print()}>{t.print}</Btn></>}/></div>
    <article className={nt.sheet} data-notification-sheet><header><b>{place.hospitalName||"—"}</b><span>{[city,"Medicuria"].filter(Boolean).join(" · ")}</span></header>
     <h2>Fiche de notification / Notification record</h2><p><b>{pick.title||"—"}</b></p>{pick.body&&<p className={nt.text}>{pick.body}</p>}
     <dl className={nt.facts}><dt>De / From</dt><dd>{name(pick.sender)}</dd><dt>Date</dt><dd>{pick.createdAt?showTime(pick.createdAt):"—"}</dd><dt>Dossier / Record</dt><dd>{record}</dd>
      <dt>Destinataire / Recipient</dt><dd>{[desk.name,desk.job].filter(Boolean).join(", ")||"—"}</dd><dt>Action requise / Action required</dt><dd>{actionNeeded(pick)?"Acquitter / Acknowledge":"—"}</dd>
      <dt>Acquittement / Acknowledged</dt><dd className={nt.text}>{pick.over?t.over:pick.acked?name(pick.ackedBy)+", "+(pick.ackedAt?showTime(pick.ackedAt):"—")+(pick.ackNote?" : "+pick.ackNote:""):"Non acquittée / Not acknowledged"}</dd></dl></article></Page>}</Names>;
  }
  return <Names>{name=><Page data-drawn-doctor="notification">
   <Head icon={BellRing} title={pick.title||t.notification} id="nt-title" actions={<><Btn tall icon={ArrowLeft} onClick={toList}>{t.backList}</Btn><Btn tall icon={Printer} onClick={()=>setView("print")}>{t.print}</Btn>{close}</>}/>
   <div className={nt.marks}>{marks(pick)}</div>
   <div className={nt.split}><div className={nt.stack}>
    <Card icon={Info} title={t.whatHappened} id="nt-what"><p className={nt.text}>{pick.body||pick.title||"—"}</p>
     <dl className={nt.facts}><dt>{t.who}</dt><dd>{name(pick.sender)}</dd><dt>{t.when}</dt><dd>{when(pick.createdAt)}</dd><dt>{t.type}</dt><dd>{pick.templateRef?typeName(pick.templateRef):"—"}</dd><dt>{t.ackBy}</dt><dd>{when(pick.ackDeadlineAt)}</dd></dl></Card>
    <Card icon={FileText} title={t.linked} id="nt-record"><p>{record}</p><div className={cx.acts}><Btn primary tall icon={ExternalLink} href={pick.deepLink} why={pick.deepLink?null:t.noRecord}>{t.openRecord}</Btn></div></Card>
    <Card icon={ListChecks} title={t.required} id="nt-todo">{pick.acked?<p className={nt.done+" "+nt.text}>{/* The message of an emergency that was stood down is closed without anybody having acknowledged it. */pick.over?t.over:fill(t.ackedBy,{who:name(pick.ackedBy),at:when(pick.ackedAt)})}{pick.ackNote?(lang==="fr"?" : ":": ")+pick.ackNote:""}</p>:<><p>{todo}</p>
     <label htmlFor="nt-why">{pick.noteRequired?t.noteRequired:t.noteOptional}</label>
     <textarea id="nt-why" ref={noteField} className={cx.in} rows={3} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} aria-required={pick.noteRequired||undefined} aria-invalid={problem===t.noteNeeded||undefined} aria-describedby={problem?"nt-why-err":undefined} data-notification-note/>
     {problem&&<p className={cx.note} id="nt-why-err" role="alert">{problem}</p>}
     <div className={cx.acts}><Btn primary tall icon={CheckCheck} busy={busy} onClick={()=>void ackOne(pick.id,note)}>{t.acknowledge}</Btn></div></>}</Card></div>
    <Card icon={History} title={t.history} id="nt-history"><NoticeHistory key={pick.id} id={pick.id} again={again+(marked.has(pick.id)?1:0)} lang={lang} name={name} raisedAt={pick.createdAt}/></Card></div>
   <div className={cx.end}/></Page>}</Names>;
 }
 const head=<Head icon={BellRing} title={view==="list"?t.title:t.settingsTitle} line={view==="list"?desk?[desk.name,desk.job,unreadLine].filter(Boolean).join(" · "):unreadLine:desk?[desk.name,desk.job].filter(Boolean).join(" · "):undefined} id="nt-title" actions={view==="list"?<>
  <Btn primary={!desk} tall icon={CheckCheck} busy={busy} why={ready&&!items.some(i=>!i.read)?t.unreadN.replace("{n}","0"):null} onClick={()=>void markAll()}>{desk?t.markAllDrawn:t.markAll}</Btn>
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
   {desk&&<input type="search" className={cx.in+" "+cx.search} value={q} onChange={e=>setQ(e.target.value)} placeholder={t.search} aria-label={t.search} data-notification-search/>}
   <label className={cx.f}><span className={cx.keep}>{t.types}</span> <select className={cx.in} value={typeF} onChange={e=>setTypeF(e.target.value)} disabled={!types.length}><option value="">{t.allTypes}</option>{types.map(x=><option key={x} value={x}>{typeName(x)}</option>)}</select></label>
   <label className={cx.f}><span className={cx.keep}>{t.dates}</span> <select className={cx.in} value={day} onChange={e=>setDay(e.target.value as typeof day)}><option value="all">{t.allDates}</option><option value="today">{t.today}</option><option value="earlier">{t.earlier}</option></select></label>
  </div>
  <Panel idPrefix="nt" active={tab}>
   <div className={cx.grid2}>
    <Card icon={Bell} title={t.title} id="nt-list">
     {problem&&<p className={cx.note} role="alert">{problem}</p>}
     <Unread phase={inboxPhase} lang={lang} what={t.what}/>
     {ready&&<>{desk&&list.length===0?<p className={cx.empty}>{t.noMatch}</p>:<Table lang={lang} caption={t.title} empty={list.length===0} cols={[{icon:Bell,label:t.notification},{icon:Shapes,label:t.type},{icon:Clock,label:t.when},{icon:Tag,label:t.marks},{icon:MousePointerClick,label:t.actionCol}]}>
      {shown.map(i=><tr key={i.id} data-unread={i.read?undefined:""}><td>{desk?<button type="button" className={nt.pick} aria-pressed={chosen===i.id} onClick={()=>setChosen(i.id)}><b className={cx.n}>{i.title||"—"}</b>{(i.body||i.patientName)&&<small>{i.body||i.patientName}</small>}</button>
        :<><b className={cx.n}>{i.title||"—"}</b>{(i.patientName||(!i.body&&recordOf(i.reference)))&&<small>{i.patientName||recordOf(i.reference)}</small>}</>}</td>
       <td>{i.templateRef?typeName(i.templateRef):"—"}</td><td>{when(i.createdAt)}</td>
       <td>{marks(i)}</td>
       <td><span data-row-actions=""><Btn primary={!desk} icon={desk?ExternalLink:Eye} onClick={()=>desk?openOne(i.id):setChosen(i.id)}>{t.open}</Btn></span></td></tr>)}
     </Table>}{desk?<nav className={cx.bar} aria-label={t.pages}><span className={cx.showing} aria-live="polite">{fill(t.shownPage,{n:list.length,p:at,pages})}</span>
      {Array.from({length:pages},(_,k)=><Btn key={k} primary={at===k+1} label={fill(t.pageN,{p:k+1})} onClick={()=>setPage(k+1)}>{k+1}</Btn>)}</nav>
     :<p className={cx.showing}>{fill(t.shown,{n:list.length})}</p>}</>}
    </Card>
    <Card icon={Eye} title={pick?pick.title||t.notification:t.notification} id="nt-preview">
     {!pick?<p className={cx.empty}>{t.preview}</p>:desk?<>
      <div className={nt.marks}>{marks(pick)}</div><p className={nt.text}>{pick.body||pick.title||"—"}</p>
      <dl className={nt.facts}><dt>{t.from}</dt><dd><Names>{name=>name(pick.sender)}</Names></dd><dt>{t.when}</dt><dd>{when(pick.createdAt)}</dd><dt>{t.record}</dt><dd>{recordOf(pick.reference)||pick.patientName||"—"}</dd></dl>
      <div className={cx.acts}><Btn primary tall icon={ExternalLink} onClick={()=>openOne(pick.id)}>{t.details}</Btn><Btn tall icon={ArrowRight} href={pick.deepLink} why={pick.deepLink?null:t.noRecord}>{t.openRecord}</Btn></div></>:<>
      {pick.patientName&&<p>{pick.patientName}</p>}{pick.body&&<p className={nt.text}>{pick.body}</p>}
      {/* a nurse's report to the doctor: who, what and when, with the patient to open (nothing for any other message) */}
      {pick.templateRef==="staff-message"&&<NurseReportForDoctor messageId={pick.id}/>}<small>{pick.createdAt?showTime(pick.createdAt):"—"}</small>
      <div className={cx.acts}>{!pick.acked&&<Btn primary tall icon={CheckCheck} busy={busy} onClick={()=>void ackOne(pick.id)}>{t.acknowledge}</Btn>}{pick.deepLink&&<Btn tall icon={ArrowRight} href={pick.deepLink}>{t.open}</Btn>}<Btn tall icon={ExternalLink} href={notificationHref(pick.id)}>{t.details}</Btn></div></>}
    </Card>
   </div>
  </Panel>
  <div className={cx.end}/>
 </Page>;
}
export default DoctorNotifications;
