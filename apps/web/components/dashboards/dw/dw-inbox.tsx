"use client";
/**
 * The drawn "Notifications" screen (When, Message, Priority, Open; Settings, Mark all read), shared by the emergency and director workspaces.
 * It reads the signed-in person's own inbox (the operations M37 connector) and acknowledges one message at a time with its own Idempotency-Key,
 * kept until the server answers. Urgent messages cannot be turned off; the delivery choices have no read or write for the person, so the
 * Settings page is drawn read only with the reason. A message links only to a page inside /workforce.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {Bell,CheckCheck,Settings,Eye,Mail} from "lucide-react";
import {StateMessage} from "../kit";
import {csrfHeader} from "../../../lib/clinical-bff";
import {uuidV4} from "../../../lib/uuid";
import {showTime} from "../../../lib/facility-profile";
import {Btn,Card,Crumb,Empty,Head,NotConnected,Pill,SetupPage,Table,useTr,type SetSection} from "./dw";

type Item={id:string;title:string;severity:string;read:boolean;createdAt:string|null;deepLink:string|null};
const str=(v:unknown)=>typeof v==="string"?v:null;
const inside=(v:string|null)=>v&&/^\/workforce\/[A-Za-z0-9/_?=&.-]*$/.test(v)?v:null;
function parse(body:unknown):Item[]|null{
 const list=Array.isArray(body)?body:body&&typeof body==="object"?((body as {items?:unknown[]}).items??(body as {notifications?:unknown[]}).notifications??null):null;
 if(!Array.isArray(list))return null;
 return list.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"&&(x.item_id??x.itemId??x.notificationId??x.id)!=null).map(x=>({
  id:String(x.item_id??x.itemId??x.notificationId??x.id),title:String(x.title??x.subject??x.template_ref??x.templateKey??x.message??""),
  severity:String(str(x.severity as string)??str(x.priority as string)??"MEDIUM").toUpperCase(),
  read:x.acknowledged===true||x.read===true||x.state==="ACKNOWLEDGED"||x.status==="ACKNOWLEDGED"||x.status==="READ",
  createdAt:str(x.created_at)??str(x.createdAt),deepLink:inside(str(x.deep_link)??str(x.deepLink))}));
}
const urgent=(i:Item)=>i.severity==="CRITICAL"||i.severity==="HIGH"||i.severity==="URGENT";
const INBOX="/api/operations/proxy/connectors/M37/inbox";

export function useInbox(){
 const [items,setItems]=useState<Item[]|null>(null);
 const [phase,setPhase]=useState<"loading"|"ready"|"denied"|"login"|"unavailable">("loading");
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  const c=new AbortController();
  void (async()=>{
   try{
    const r=await fetch(INBOX,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
    if(c.signal.aborted)return;
    if(r.status===401){setPhase("login");return;}
    if(r.status===403||r.status===404){setPhase("denied");return;}
    let body:unknown=null;try{body=await r.json();}catch{body=null;}
    const rows=r.ok?parse(body):null;
    if(rows){setItems(rows);setPhase("ready");}else setPhase("unavailable");
   }catch{if(!c.signal.aborted)setPhase("unavailable");}
  })();
  return()=>c.abort();
 },[tick]);
 return {items,phase,reload:useCallback(()=>setTick(n=>n+1),[])};
}

export function NotificationsView({sub}:{sub?:string}){
 const tr=useTr();
 const {items,phase,reload}=useInbox();
 const [view,setView]=useState<"list"|"settings"|"one">("list");
 const [one,setOne]=useState<Item|null>(null);
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState("");
 const keys=useRef(new Map<string,string>());
 const ack=useCallback(async(id:string)=>{
  let key=keys.current.get(id);if(!key){key=uuidV4();keys.current.set(id,key);}
  try{
   const r=await fetch("/api/operations/proxy/connectors/M37/"+encodeURIComponent(id)+"/acknowledge",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},credentials:"same-origin",body:"{}"});
   if(r.status>0&&r.status<500)keys.current.delete(id);
   return r.ok;
  }catch{return false;}
 },[]);
 const markAll=async()=>{
  const unread=(items??[]).filter(i=>!i.read);
  if(!unread.length)return;
  setBusy(true);setProblem("");
  let ok=0;for(const i of unread)if(await ack(i.id))ok++;
  setBusy(false);
  if(ok<unread.length)setProblem(tr("Some messages could not be marked read. Try again.","Certains messages nâ€™ont pas pu Ãªtre marquÃ©s lus. RÃ©essayez."));
  reload();
 };
 const state=phase==="loading"?{kind:"loading" as const,message:tr("Loadingâ€¦","Chargementâ€¦")}
  :phase==="denied"?{kind:"denied" as const,message:tr("You do not have access to your notifications.","Vous nâ€™avez pas accÃ¨s Ã  vos notifications.")}
  :phase==="login"?{kind:"login" as const,message:tr("Sign in to continue.","Connectez-vous pour continuer.")}
  :phase==="unavailable"?{kind:"unavailable" as const,message:tr("Your notifications could not be read. Nothing was changed.","Vos notifications nâ€™ont pas pu Ãªtre lues. Rien nâ€™a Ã©tÃ© modifiÃ©."),onRetry:reload,retryLabel:tr("Try again","RÃ©essayer")}:null;

 if(view==="settings"){
  const off=tr("Not connected: your delivery choices have no read or write for you yet, so nothing can be changed here.","Non reliÃ© : vos choix de rÃ©ception nâ€™ont pas encore de lecture ni dâ€™Ã©criture pour vous ; rien ne peut Ãªtre changÃ© ici.");
  const sections:SetSection[]=[
   {id:"off",name:tr("Messages you can turn off","Messages dÃ©sactivables"),icon:Mail,desc:tr("Choose what you receive. Changes apply at once.","Choisissez ce que vous recevez. Effet immÃ©diat."),rows:[{k:"ordinary",label:tr("Ordinary messages","Messages ordinaires"),help:tr("Shown in your notifications.","AffichÃ© dans vos notifications."),type:"toggle",value:true}]},
   {id:"urgent",name:tr("Urgent messages","Messages urgents"),icon:Bell,desc:tr("Urgent: cannot be turned off.","Urgent : toujours actif."),rows:[{k:"urgent",label:tr("Urgent messages","Messages urgents"),help:tr("Urgent: cannot be turned off.","Urgent : toujours actif."),type:"lock"}]},
  ];
  return <>
   <Crumb items={[{label:tr("Notifications","Notifications"),go:()=>setView("list")}]} current={tr("Settings","RÃ©glages")}/>
   <SetupPage icon={Settings} title={tr("Notification settings","RÃ©glages des notifications")} sub={tr("Choose what you receive. Changes apply at once.","Choisissez ce que vous recevez. Effet immÃ©diat.")} sections={sections} at="off" onAt={()=>{}} off={off}/></>;
 }
 if(view==="one"&&one)return <>
  <Crumb items={[{label:tr("Notifications","Notifications"),go:()=>setView("list")}]} current={one.title}/>
  <Head icon={Bell} title={one.title} sub={one.createdAt?showTime(one.createdAt):"â€”"}>{urgent(one)&&<Pill tone="urg">{tr("Urgent","Urgent")}</Pill>}</Head>
  <Card title={tr("Message","Message")} id="nt-one"><p>{one.title}</p><div className="cx-row">{one.deepLink&&<Btn primary icon={Eye} label={tr("Open","Ouvrir")} href={one.deepLink}/>}{!one.read&&<Btn icon={CheckCheck} label={tr("Mark read","Marquer lu")} onClick={async()=>{if(await ack(one.id)){setView("list");reload();}}}/>}</div></Card></>;

 return <>
  <Head icon={Bell} title={tr("Notifications","Notifications")} sub={sub??tr("Urgent ones cannot be turned off.","Les urgentes ne peuvent pas Ãªtre dÃ©sactivÃ©es.")}>
   <Btn icon={Settings} label={tr("Settings","RÃ©glages")} onClick={()=>setView("settings")}/>
   <Btn icon={CheckCheck} label={tr("Mark all read","Tout marquer lu")} onClick={markAll} disabled={busy||!(items??[]).some(i=>!i.read)}/>
  </Head>
  {problem&&<p role="alert">{problem}</p>}
  <div className="cx-card">{state?<StateMessage {...state} lang={tr("en","fr") as "en"|"fr"}/>
   :!items||items.length===0?<Empty>{tr("No notification.","Aucune notification.")}</Empty>
   :<Table cols={[tr("When","Quand"),tr("Message","Message"),tr("Priority","PrioritÃ©"),""]} rows={items.map(i=>({key:i.id,urgent:urgent(i)&&!i.read,cells:[
     i.createdAt?showTime(i.createdAt):"â€”",<b key="m">{i.title}</b>,
     urgent(i)?<Pill tone="urg">{tr("Urgent","Urgent")}</Pill>:<Pill tone={i.read?"rou":"warn"}>{i.read?tr("Read","Lu"):tr("New","Nouveau")}</Pill>,
     <Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>{setOne(i);setView("one");}}/>]}))}/>}
  </div>
  {phase==="ready"&&<NotConnected title={tr("Not shown","Non affichÃ©")} why={tr("The inbox sends no message type, so the messages cannot be sorted by kind.","La boÃ®te nâ€™envoie pas le type du message ; les messages ne peuvent pas Ãªtre triÃ©s par type.")}/>}
 </>;
}

