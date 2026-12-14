"use client";
/**
 * The drawings' shared notifications layer (#nt-css / NOTIF script of every role drawing, 14 Dec 2026), for the drawn roles: the bell with its
 * unread badge, the bell preview, the full list (tabs, search, type and date filters, pages, preview side card), the detail (What happened,
 * Linked record, Action required with Acknowledge, History), the print preview and Notification settings.
 * Data: the real M37 inbox (same reads and acknowledge command as NotificationBell). Nothing is invented: an empty inbox says so.
 * "Read" in M37 is the acknowledgement; Mark read and Acknowledge send the real acknowledge command (one Idempotency-Key per item until the
 * service answers). Not kept by the service yet: the acknowledgement note and the per-type settings; both say "Not connected" when used.
 */
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {ArrowLeft,Bell,Check,CircleAlert,ExternalLink,List,Printer,SlidersHorizontal,X} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import type {ReactNode} from "react";
import {csrfHeader} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";
import {readableAddress} from "../../lib/app-shell/public-page-routes.mjs";
import s from "./drawn-notifications.module.css";

type Lang="en"|"fr";
type Item={id:string;title:string;what:string;type:string;at:string;by:string;rec:string;link?:string;deadline?:string;critical:boolean;urgent:boolean;action:boolean;read:boolean};
type Tab="All"|"Unread"|"Action needed"|"Urgent"|"Read";
type View="list"|"detail"|"print"|"settings";

const W={
 en:{notifications:"Notifications",unread:"unread",nUnread:(k:number)=>`${k} notifications unread`,markAll:"Mark all read",settings:"Settings",close:"Close",closeN:"Close notifications",
  tabs:{All:"All",Unread:"Unread","Action needed":"Action needed",Urgent:"Urgent",Read:"Read"} as Record<Tab,string>,filter:"Filter",search:"Search notifications",type:"Type",allTypes:"All types",date:"Date",allDates:"All dates",today:"Today",earlier:"Earlier",
  notification:"Notification",when:"When",marks:"Marks",action:"Action",open:"Open",none:"No notification matches.",shown:"shown",page:"page",of:"of",unreadDot:"Unread",
  choose:"Choose a notification to preview it here.",from:"From",record:"Record",full:"Full details",openRecord:"Open record",critical:"Critical",urgent:"Urgent",acknowledged:"Acknowledged",actionNeeded:"Action needed",
  back:"Back to list",print:"Print",what:"What happened",who:"Who",ackBy:"Acknowledge by",linked:"Linked record",required:"Action required",noAction:"No action is required. This is for your information.",
  noteReq:"Note (required: what you did)",noteOpt:"Note (optional)",noteTbb:"note is to be built",ack:"Acknowledge",ackedBy:"Acknowledged by",history:"History",raised:"Raised",deliveredTo:"Delivered to ",
  immediately:"Immediately",hour:"Within 1 hour",todayDue:"Today",preview:"Print preview",backShort:"Back",sheetTitle:"Fiche de notification / Notification record",
  sheetFrom:"De / From",sheetDate:"Date",sheetRec:"Dossier / Record",sheetTo:"Destinataire / Recipient",sheetAct:"Action requise / Action required",sheetAck:"Acquittement / Acknowledged",notAcked:"Non acquitté / Not acknowledged",
  setTitle:"Notification settings",always:"Urgent and critical",alwaysSub:"Always on. They cannot be turned off.",ordinary:(t:string)=>`Ordinary ${t.toLowerCase()} notifications`,
  noNotes:"No notifications.",seeAll:"See all notifications",markRead:"Mark read",markReadOf:(t:string)=>`Mark read: ${t}`,noLink:"This notification has no linked record.",
  loadFailed:"The notifications could not be read. Try again.",ackFailed:"Not acknowledged: the service did not confirm. Try again.",needNote:"Write what you did before you acknowledge.",
  nc:"Not connected to the hospital system yet: nothing was saved.",general:"General",system:"Hospital system",working:"Working…"},
 fr:{notifications:"Notifications",unread:"non lues",nUnread:(k:number)=>`${k} notifications non lues`,markAll:"Tout marquer lu",settings:"Réglages",close:"Fermer",closeN:"Fermer les notifications",
  tabs:{All:"Toutes",Unread:"Non lues","Action needed":"Action requise",Urgent:"Urgentes",Read:"Lues"} as Record<Tab,string>,filter:"Filtre",search:"Rechercher des notifications",type:"Type",allTypes:"Tous les types",date:"Date",allDates:"Toutes les dates",today:"Aujourd’hui",earlier:"Plus tôt",
  notification:"Notification",when:"Quand",marks:"Marques",action:"Action",open:"Ouvrir",none:"Aucune notification ne correspond.",shown:"affichées",page:"page",of:"sur",unreadDot:"Non lue",
  choose:"Choisissez une notification pour l’afficher ici.",from:"De",record:"Dossier",full:"Tous les détails",openRecord:"Ouvrir le dossier",critical:"Critique",urgent:"Urgent",acknowledged:"Acquittée",actionNeeded:"Action requise",
  back:"Retour à la liste",print:"Imprimer",what:"Ce qui s’est passé",who:"Qui",ackBy:"Acquitter avant",linked:"Dossier lié",required:"Action requise",noAction:"Aucune action n’est requise. Pour information.",
  noteReq:"Note (obligatoire : ce que vous avez fait)",noteOpt:"Note (facultative)",noteTbb:"la note reste à construire",ack:"Acquitter",ackedBy:"Acquittée par",history:"Historique",raised:"Émise",deliveredTo:"Remise à ",
  immediately:"Immédiatement",hour:"Dans l’heure",todayDue:"Aujourd’hui",preview:"Aperçu avant impression",backShort:"Retour",sheetTitle:"Fiche de notification / Notification record",
  sheetFrom:"De / From",sheetDate:"Date",sheetRec:"Dossier / Record",sheetTo:"Destinataire / Recipient",sheetAct:"Action requise / Action required",sheetAck:"Acquittement / Acknowledged",notAcked:"Non acquitté / Not acknowledged",
  setTitle:"Réglages des notifications",always:"Urgentes et critiques",alwaysSub:"Toujours actives. Elles ne peuvent pas être désactivées.",ordinary:(t:string)=>`Notifications ordinaires : ${t.toLowerCase()}`,
  noNotes:"Aucune notification.",seeAll:"Voir toutes les notifications",markRead:"Marquer lu",markReadOf:(t:string)=>`Marquer lu : ${t}`,noLink:"Cette notification n’a pas de dossier lié.",
  loadFailed:"Les notifications n’ont pas pu être lues. Réessayez.",ackFailed:"Non acquittée : le service n’a pas confirmé. Réessayez.",needNote:"Écrivez ce que vous avez fait avant d’acquitter.",
  nc:"Pas encore relié au système de l’hôpital : rien n’a été enregistré.",general:"Général",system:"Système de l’hôpital",working:"En cours…"}};
const TABS:Tab[]=["All","Unread","Action needed","Urgent","Read"];
const PER=8;
const str=(v:unknown)=>typeof v==="string"?v:"";

function map(x:Record<string,unknown>,w:(typeof W)["en"]):Item{
 const sev=(str(x.severity)||str(x.priority)).toUpperCase(),read=x.acknowledged===true||x.read===true||x.state==="ACKNOWLEDGED"||x.status==="ACKNOWLEDGED"||x.status==="READ";
 const deadline=str(x.ack_deadline_at)||str(x.ackDeadlineAt);
 return {id:String(x.item_id??x.itemId??x.notificationId??x.id),title:String(x.title??x.subject??x.template_ref??x.templateKey??x.message??""),
  what:str(x.summary)||str(x.body)||str(x.reference),type:str(x.category)||w.general,at:str(x.created_at)||str(x.createdAt),
  by:str(x.department)||str(x.source)||w.system,rec:[str(x.reference),str(x.patient_name)||str(x.patientName)].filter(Boolean).join(" · ")||"—",
  link:readableAddress(str(x.deep_link)||str(x.deepLink)||undefined)??undefined,deadline,critical:sev==="CRITICAL",urgent:sev==="CRITICAL"||sev==="HIGH",action:!!deadline,read};
}

export function DrawnNotifications({lang,scopeKey,person,role,hospital,city}:{lang:Lang;scopeKey:string;person:string;role:string;hospital?:string;city?:string}){
 const w=W[lang],router=useRouter();
 const [items,setItems]=useState<Item[]>([]),[problem,setProblem]=useState("");
 const [pop,setPop]=useState(false),[open,setOpen]=useState(false),[view,setView]=useState<View>("list");
 const [tab,setTab]=useState<Tab>("All"),[type,setType]=useState(""),[date,setDate]=useState(""),[q,setQ]=useState(""),[pg,setPg]=useState(1),[sel,setSel]=useState<string|null>(null);
 const [note,setNote]=useState(""),[err,setErr]=useState(""),[said,setSaid]=useState(""),[busy,setBusy]=useState(""),[off,setOff]=useState<string[]>([]);
 const bellRef=useRef<HTMLButtonElement>(null),popRef=useRef<HTMLDivElement>(null);

 const load=useCallback(async()=>{
  try{
   const get=(p:string)=>fetch("/api/operations/proxy/connectors/M37/"+p,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store"});
   let res=await get("inbox");if(res.status===404)res=await get("queue");
   if(!res.ok){setProblem(w.loadFailed);return;}
   const body=await res.json();
   const list:unknown[]=Array.isArray(body)?body:Array.isArray(body?.items)?body.items:Array.isArray(body?.notifications)?body.notifications:[];
   setItems(list.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object").filter(x=>(x.item_id??x.itemId??x.notificationId??x.id)!=null).map(x=>map(x,w))
    .sort((a,b)=>b.at.localeCompare(a.at)));setProblem("");
  }catch{setProblem(w.loadFailed);}
 },[w]);
 useEffect(()=>{setItems([]);setSel(null);void load();},[scopeKey,load]);
 useEffect(()=>{if(!pop&&!open)return;const k=(e:KeyboardEvent)=>{if(e.key!=="Escape")return;e.preventDefault();setPop(false);setOpen(false);bellRef.current?.focus();};
  const away=(e:Event)=>{if(pop&&e.target instanceof Node&&!popRef.current?.contains(e.target)&&!bellRef.current?.contains(e.target))setPop(false);};
  addEventListener("keydown",k);document.addEventListener("pointerdown",away);return()=>{removeEventListener("keydown",k);document.removeEventListener("pointerdown",away);};},[pop,open]);

 const keys=useRef(new Map<string,string>());
 const ack=async(id:string)=>{let key=keys.current.get(id);if(!key){key=uuidV4();keys.current.set(id,key);}
  try{const r=await fetch(`/api/operations/proxy/connectors/M37/${encodeURIComponent(id)}/acknowledge`,{method:"POST",credentials:"same-origin",body:"{}",
   headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()}});if(r.status>0&&r.status<500)keys.current.delete(id);return r.ok;}catch{return false;}};
 const markRead=async(ids:string[])=>{setBusy(ids.join());setErr("");let bad=false;
  for(const id of ids){if(await ack(id))setItems(p=>p.map(x=>x.id===id?{...x,read:true}:x));else bad=true;}
  setBusy("");if(bad)setErr(w.ackFailed);void load();};

 const shownItems=useMemo(()=>items.filter(x=>x.urgent||!off.includes(x.type)),[items,off]);
 const test:Record<Tab,(x:Item)=>boolean>={All:()=>true,Unread:x=>!x.read,"Action needed":x=>x.action&&!x.read,Urgent:x=>x.urgent,Read:x=>x.read};
 const unread=shownItems.filter(x=>!x.read).length;
 const todayIso=new Date().toISOString().slice(0,10);
 const when=(v:string)=>{if(!v)return "—";const d=new Date(v);if(Number.isNaN(d.getTime()))return v;
  const day=v.slice(0,10)===todayIso?w.today:d.toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{day:"numeric",month:"short"});return day+" "+d.toTimeString().slice(0,5);};
 const due=(x:Item)=>x.deadline?when(x.deadline):x.critical?w.immediately:x.urgent?w.hour:x.action?w.todayDue:"-";
 const get=(id:string|null)=>items.find(x=>x.id===id);
 const tags=(x:Item)=><>{x.critical?<em className={s.t+" "+s.crit}>{w.critical}</em>:x.urgent?<em className={s.t+" "+s.urg}>{w.urgent}</em>:null}
  {x.read?<em className={s.t+" "+s.ok}>{w.acknowledged}</em>:x.action?<em className={s.t+" "+s.act}>{w.actionNeeded}</em>:null}</>;
 const B=({icon:I,label,p,onClick,aria,disabled}:{icon:LucideIcon;label?:string;p?:boolean;onClick:()=>void;aria?:string;disabled?:boolean})=>
  <button type="button" className={s.b+(p?" "+s.p:"")} onClick={onClick} aria-label={aria} title={aria} disabled={disabled}><I className={s.i} aria-hidden="true"/>{label&&<span>{label}</span>}</button>;
 const openPage=(v:View,id?:string)=>{if(id)setSel(id);setView(v);setErr("");setSaid("");setNote("");setPop(false);setOpen(true);};
 const follow=(x:Item)=>{if(!x.link){setSaid(w.noLink);return;}setOpen(false);setPop(false);router.push(x.link);};

 const filtered=shownItems.filter(x=>test[tab](x)&&(!type||x.type===type)&&(!date||(date==="today"?x.at.startsWith(todayIso):!x.at.startsWith(todayIso)))
  &&(!q||(x.title+" "+x.what+" "+x.rec+" "+x.by).toLowerCase().includes(q.toLowerCase())));
 const pages=Math.max(1,Math.ceil(filtered.length/PER)),page=Math.min(pg,pages);
 const types=[...new Set(shownItems.map(x=>x.type))];
 const head=(h1:ReactNode,sub:ReactNode,acts:ReactNode,cls="")=><div className={s.head+(cls?" "+cls:"")}><div><h1>{h1}</h1>{sub}</div><div className={s.acts}>{acts}</div></div>;
 const closeB=<B icon={X} label={w.close} onClick={()=>setOpen(false)}/>;
 const status=<>{problem&&<p className={s.err} role="alert">{problem}</p>}{err&&<p className={s.err} role="alert">{err}</p>}{said&&<p className={s.note} role="status">{said}</p>}</>;

 const list=()=>{const x=get(sel);return <>
  {head(w.notifications,<small>{person} · {role} · {unread} {w.unread}</small>,<><B icon={Check} label={w.markAll} disabled={busy!==""} onClick={()=>void markRead(shownItems.filter(i=>!i.read).map(i=>i.id))}/><B icon={SlidersHorizontal} label={w.settings} onClick={()=>openPage("settings")}/>{closeB}</>)}
  {status}
  <div className={s.tabs} role="group" aria-label={w.filter}>{TABS.map(t=><button key={t} type="button" className={s.chip+(tab===t?" "+s.on:"")} aria-pressed={tab===t} onClick={()=>{setTab(t);setPg(1);}}>{w.tabs[t]} <b>{shownItems.filter(test[t]).length}</b></button>)}</div>
  <div className={s.filters}><input type="search" value={q} onChange={e=>{setQ(e.target.value);setPg(1);}} placeholder={w.search} aria-label={w.search}/>
   <select value={type} onChange={e=>{setType(e.target.value);setPg(1);}} aria-label={w.type}><option value="">{w.allTypes}</option>{types.map(t=><option key={t}>{t}</option>)}</select>
   <select value={date} onChange={e=>{setDate(e.target.value);setPg(1);}} aria-label={w.date}><option value="">{w.allDates}</option><option value="today">{w.today}</option><option value="older">{w.earlier}</option></select></div>
  <div className={s.split}><section className={s.card}>
   {filtered.length?<div className={s.scroll}><table className={"list-rows "+s.tb}><thead><tr><th>{w.notification}</th><th>{w.type}</th><th>{w.when}</th><th>{w.marks}</th><th>{w.action}</th></tr></thead>
    <tbody>{filtered.slice((page-1)*PER,page*PER).map(i=><tr key={i.id} className={[i.read?"":s.unread,i.urgent?s.hot:"",sel===i.id?s.sel:""].join(" ")} onClick={()=>setSel(i.id)}>
     <td><button type="button" className={s.title} onClick={()=>setSel(i.id)}>{!i.read&&<i className={s.dot} aria-label={w.unreadDot}/>}{i.title}</button><small>{i.what}</small></td>
     <td>{i.type}</td><td>{when(i.at)}</td><td>{tags(i)}</td><td><B icon={ExternalLink} label={w.open} onClick={()=>openPage("detail",i.id)}/></td></tr>)}</tbody></table></div>
    :<p className={s.empty}>{w.none}</p>}
   <div className={s.pages}><span>{filtered.length} {w.shown} · {w.page} {page} {w.of} {pages}</span>{Array.from({length:pages},(_,k)=><button key={k} type="button" className={s.b+(page===k+1?" "+s.p:"")} onClick={()=>setPg(k+1)}>{k+1}</button>)}</div>
  </section>
  {x?<aside className={s.card+" "+s.side}><h2>{x.title}</h2><p>{tags(x)}</p><p>{x.what}</p><dl><dt>{w.from}</dt><dd>{x.by}</dd><dt>{w.when}</dt><dd>{when(x.at)}</dd><dt>{w.record}</dt><dd>{x.rec}</dd></dl>
   <div className={s.acts}><B icon={ExternalLink} label={w.full} p onClick={()=>openPage("detail",x.id)}/><B icon={ExternalLink} label={w.openRecord} onClick={()=>follow(x)}/></div></aside>
   :<aside className={s.card+" "+s.side+" "+s.empty}><p>{w.choose}</p></aside>}</div></>;};

 const detail=(x:Item)=><>
  {head(x.title,<p>{tags(x)}</p>,<><B icon={ArrowLeft} label={w.back} onClick={()=>setView("list")}/><B icon={Printer} label={w.print} onClick={()=>setView("print")}/>{closeB}</>)}
  {status}
  <div className={s.split}><div>
   <section className={s.card}><h2>{w.what}</h2><p>{x.what||x.title}</p><dl><dt>{w.who}</dt><dd>{x.by}</dd><dt>{w.when}</dt><dd>{when(x.at)}</dd><dt>{w.type}</dt><dd>{x.type}</dd><dt>{w.ackBy}</dt><dd>{due(x)}</dd></dl></section>
   <section className={s.card}><h2>{w.linked}</h2><p>{x.rec}</p><B icon={ExternalLink} label={w.openRecord} p onClick={()=>follow(x)}/></section>
   <section className={s.card}><h2>{w.required}</h2><p>{x.action?w.ackBy+": "+due(x):w.noAction}</p>
    {x.read?<p className={s.done}><Check className={s.i} aria-hidden="true"/> {w.acknowledged}</p>
     :<><label htmlFor="nt-why">{x.critical?w.noteReq:w.noteOpt} <em className={s.tbb}>{w.noteTbb}</em></label><textarea id="nt-why" rows={3} value={note} onChange={e=>{setNote(e.target.value);setErr("");}}/>
      <B icon={Check} label={busy===x.id?w.working:w.ack} p disabled={busy!==""} onClick={()=>{if(x.critical&&!note.trim()){setErr(w.needNote);return;}void markRead([x.id]).then(()=>{if(note.trim())setSaid(w.nc);});}}/></>}</section></div>
  <aside className={s.card+" "+s.side}><h2>{w.history}</h2><ol><li><b>{w.raised}</b><small>{when(x.at)} · {x.by}</small></li><li><b>{w.deliveredTo}{person}</b><small>{when(x.at)} · {w.system}</small></li>
   {x.read&&<li><b>{w.acknowledged}</b><small>{person}</small></li>}</ol></aside></div></>;

 const sheet=(x:Item)=><>
  {head(w.preview,null,<><B icon={ArrowLeft} label={w.backShort} onClick={()=>setView("detail")}/><B icon={Printer} label={w.print} p onClick={()=>window.print()}/></>,s.noprint)}
  <article className={s.sheet}><header><b>{hospital||"—"}</b><span>{[city,"Medicuria"].filter(Boolean).join(" · ")}</span></header><h2>{w.sheetTitle}</h2><p><b>{x.title}</b></p><p>{x.what}</p>
   <dl><dt>{w.sheetFrom}</dt><dd>{x.by}</dd><dt>{w.sheetDate}</dt><dd>{x.at.replace("T"," ").slice(0,16)||"—"}</dd><dt>{w.sheetRec}</dt><dd>{x.rec}</dd><dt>{w.sheetTo}</dt><dd>{person}, {role}</dd>
    <dt>{w.sheetAct}</dt><dd>{x.action?due(x):"-"}</dd><dt>{w.sheetAck}</dt><dd>{x.read?w.acknowledged:w.notAcked}</dd></dl></article></>;

 const settings=()=><>
  {head(w.setTitle,<small>{person} · {role}</small>,<><B icon={ArrowLeft} label={w.back} onClick={()=>setView("list")}/>{closeB}</>)}
  {status}
  <section className={s.card+" "+s.set}><label><input type="checkbox" checked disabled/><span><b>{w.always}</b><small>{w.alwaysSub}</small></span></label>
   {[...new Set([...items.map(x=>x.type)])].map(t=><label key={t}><input type="checkbox" checked={!off.includes(t)} onChange={e=>{setOff(o=>e.target.checked?o.filter(v=>v!==t):[...o,t]);setSaid(w.nc);}}/><span><b>{t}</b><small>{w.ordinary(t)}</small></span></label>)}</section></>;

 const cur=get(sel);
 const body=view==="settings"?settings():(view==="detail"||view==="print")&&cur?(view==="detail"?detail(cur):sheet(cur)):list();
 const label=unread?w.nUnread(unread):w.notifications;
 return <>
  <button ref={bellRef} type="button" className={s.bell} aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={pop} onClick={()=>{setPop(p=>!p);setSaid("");}} data-drawn-bell>
   <Bell aria-hidden="true"/>{unread>0&&<b className={s.badge}>{unread>99?"99+":unread}</b>}</button>
  {pop&&<div ref={popRef} className={s.pop} role="dialog" aria-label={w.notifications} data-drawn-notifications-pop>
   <div className={s.ph}><b>{w.notifications} <small>{unread} {w.unread}</small></b>{unread>0&&<B icon={Check} label={w.markAll} disabled={busy!==""} onClick={()=>void markRead(shownItems.filter(i=>!i.read).map(i=>i.id))}/>}
    <B icon={X} aria={w.closeN} onClick={()=>{setPop(false);bellRef.current?.focus();}}/></div>
   {problem&&<p className={s.err} role="alert">{problem}</p>}{err&&<p className={s.err} role="alert">{err}</p>}
   <ul>{shownItems.length?shownItems.slice(0,5).map(x=><li key={x.id} className={[x.read?"":s.unread,x.urgent?s.hot:""].join(" ")}>{x.urgent?<CircleAlert className={s.i} aria-hidden="true"/>:<i/>}
    <button type="button" className={s.item} onClick={()=>openPage("detail",x.id)}><b>{x.title}</b><small>{when(x.at)} · {x.type}{x.critical?" · "+w.critical:x.urgent?" · "+w.urgent:""}</small></button>
    {!x.read&&<B icon={Check} aria={w.markReadOf(x.title)} disabled={busy!==""} onClick={()=>void markRead([x.id])}/>}</li>)
    :<li className={s.empty}>{w.noNotes}</li>}</ul>
   <div className={s.all}><B icon={List} label={w.seeAll} onClick={()=>openPage("list")}/></div></div>}
  {open&&<div className={s.root} role="dialog" aria-modal="false" aria-label={w.notifications} data-drawn-notifications><div className={s.page}>{body}</div></div>}
 </>;
}
