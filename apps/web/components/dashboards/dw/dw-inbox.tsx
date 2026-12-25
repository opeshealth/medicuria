/** Notifications page of the emergency, director and theatre workspaces: the person's own inbox at the notifications service
 * (/api/operations/proxy/connectors/M37). A notice is acknowledged one at a time, and a failed read is never shown as an empty inbox. */
﻿"use client";
/**
 * The drawn "Notifications" screen (When, Message, Priority, Open; Settings, Mark all read), shared by the emergency and director workspaces.
 * It reads the signed-in person's own inbox (the operations M37 connector). Reading is not acknowledging: "Mark read" leaves an urgent message open,
 * and "Acknowledge" is sent for one message at a time with its own Idempotency-Key, kept until the server answers. Urgent messages cannot be turned off; the Settings page reads and saves the
 * person's own per-type delivery choices (M37 notification-preferences). A message links only to a page inside /workforce.
 */
import {useCallback,useEffect,useId,useRef,useState} from "react";
import {Bell,Check,CheckCheck,Settings,Eye,Mail} from "lucide-react";
import {StateMessage} from "../kit";
import {csrfHeader} from "../../../lib/clinical-bff";
import {uuidV4} from "../../../lib/uuid";
import {markNoticesRead,noticeFacts} from "../../../lib/app-shell/notice-read";
import {noticeKind} from "../../../lib/app-shell/notice-words";
import {readableAddress} from "../../../lib/app-shell/public-page-routes.mjs";
import {mayRead} from "../../../lib/app-shell/viewer-access";
import {showTime} from "../../../lib/facility-profile";
import {own} from "../../notifications/HomeUrgentAlerts";
import {M37PrefToggles} from "../../notifications/M37PrefToggles";
import {Btn,Card,Crumb,Empty,Head,Pill,SetupPage,Table,useTr,type SetSection} from "./dw";

type Kind="message"|"alert"|"result"|"task"|"notice";
type Item={id:string;/** As sent, often "English / Français"; empty when the service sent none. */title:string;body:string|null;templateRef:string|null;severity:string;
 /** read: marked read by this person, or acknowledged. acked, actionRequired and noteRequired are the server's facts (notice-read.ts). */
 read:boolean;acked:boolean;actionRequired:boolean;noteRequired:boolean;createdAt:string|null;deepLink:string|null;kind:Kind};
/** The message kind from the inbox's template_ref: a colleague's message (staff-message), an alert, a result, a task, otherwise a notice. */
export function kindOf(ref:string|null):Kind{
 const r=(ref??"").toLowerCase();
 if(r==="staff-message"||r.startsWith("staff-message"))return "message";
 if(/critical|alert|urgent|escalat|emergenc/.test(r))return "alert";
 if(/result|lab|imaging|report/.test(r))return "result";
 if(/task|order|request|approval/.test(r))return "task";
 return "notice";
}
const str=(v:unknown)=>typeof v==="string"?v:null;
const inside=(v:string|null)=>v&&/^\/workforce\/[A-Za-z0-9/_?=&.-]*$/.test(v)?v:null;
function parse(body:unknown):Item[]|null{
 const list=Array.isArray(body)?body:body&&typeof body==="object"?((body as {items?:unknown[]}).items??(body as {notifications?:unknown[]}).notifications??null):null;
 if(!Array.isArray(list))return null;
 return list.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"&&(x.item_id??x.itemId??x.notificationId??x.id)!=null).map(x=>({
  id:String(x.item_id??x.itemId??x.notificationId??x.id),title:(str(x.title)??str(x.subject)??str(x.message)??"").trim(),body:str(x.body)??str(x.summary),templateRef:str(x.template_ref)??str(x.templateRef)??str(x.templateKey),
  severity:String(str(x.severity as string)??str(x.priority as string)??"MEDIUM").toUpperCase(),
  ...noticeFacts(x),
  createdAt:str(x.created_at)??str(x.createdAt),deepLink:inside(readableAddress(str(x.deep_link)??str(x.deepLink))??null),kind:kindOf(str(x.template_ref)??str(x.templateRef))}));
}
const kindLabel=(k:Kind,tr:(en:string,fr:string)=>string)=>k==="message"?tr("Message from a colleague","Message d’un collègue"):k==="alert"?tr("Alert","Alerte"):k==="result"?tr("Result","Résultat"):k==="task"?tr("Task","Tâche"):tr("Notice","Avis");
/** An urgent message, or one the service asks an answer to, waits until it is acknowledged, also after it was read. */
const waits=(i:Item)=>!i.acked&&(i.actionRequired||i.noteRequired||urgent(i));
const urgent=(i:Item)=>i.severity==="CRITICAL"||i.severity==="HIGH"||i.severity==="URGENT";
/** A job without an inbox is told so; nothing is asked. */
const INBOX="/api/operations/proxy/connectors/M37/inbox";

export function useInbox(){
 const [items,setItems]=useState<Item[]|null>(null);
 const [phase,setPhase]=useState<"loading"|"ready"|"denied"|"login"|"unavailable">("loading");
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  if(!mayRead("inbox")){setPhase("denied");return;}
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

export function NotificationsView({sub,openHref}:{sub?:string;/** Where Open leads; without it the message opens on this page. */openHref?:(id:string)=>string}){
 const tr=useTr();
 const {items,phase,reload}=useInbox();
 const [view,setView]=useState<"list"|"settings"|"one">("list");
 const [oneId,setOneId]=useState<string|null>(null);
 const one=(items??[]).find(i=>i.id===oneId)??null;
 const [note,setNote]=useState("");
 const noteId=useId(),noteField=useRef<HTMLTextAreaElement>(null);
 const lang=tr("en","fr") as "en"|"fr";
 /** The title in the reader's language; without one, the kind of message in words, never its reference code alone. */
 const titleOf=(i:Item)=>own(i.title,lang==="fr",i.templateRef)||noticeKind(i.templateRef,lang)||kindLabel(i.kind,tr);
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState("");
 const keys=useRef(new Map<string,string>());
 /** Acknowledges one notice. Its key is dropped only after a definite answer, so a retry after a lost reply is the same command. */
 const ack=useCallback(async(id:string,said:string):Promise<"done"|"note"|"failed">=>{
  let key=keys.current.get(id);if(!key){key=uuidV4();keys.current.set(id,key);}
  try{
   const r=await fetch("/api/operations/proxy/connectors/M37/"+encodeURIComponent(id)+"/acknowledge",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},credentials:"same-origin",body:JSON.stringify(said?{note:said}:{})});
   if(r.status>0&&r.status<500&&r.status!==401)keys.current.delete(id);
   if(r.ok)return "done";
   const body=await r.json().catch(()=>null) as {error?:unknown}|null;
   return body?.error==="acknowledgement_note_required"?"note":"failed";
  }catch{return "failed";}
 },[]);
 const changed=()=>{window.dispatchEvent(new Event("medicuria:inbox-updated"));reload();};
 const readOne=async(i:Item)=>{
  setBusy(true);setProblem("");
  const done=await markNoticesRead([i.id]);
  setBusy(false);
  if(done.has(i.id))changed();else setProblem(tr("Not marked read: the service did not confirm. Try again.","Non marqué lu : le service n’a pas confirmé. Réessayez."));
 };
 const ackOne=async(i:Item)=>{
  const said=note.trim(),needNote=()=>{setProblem(tr("Write what you did before acknowledging this message.","Écrivez ce que vous avez fait avant d’acquitter ce message."));noteField.current?.focus();};
  if(i.noteRequired&&!said){needNote();return;}
  setBusy(true);setProblem("");
  const answer=await ack(i.id,said);
  setBusy(false);
  if(answer==="done"){setNote("");changed();}
  else if(answer==="note")needNote();
  else setProblem(tr("Not acknowledged: the service did not confirm. Try again.","Non acquitté : le service n’a pas confirmé. Réessayez."));
 };
 const toList=()=>{setProblem("");setView("list");};
 const markAll=async()=>{
  const unread=(items??[]).filter(i=>!i.read);
  if(!unread.length)return;
  setBusy(true);setProblem("");
  // Read is not acknowledged: an urgent message still waits for whoever must act on it.
  const done=await markNoticesRead(unread.map(i=>i.id));
  setBusy(false);
  if(done.size)window.dispatchEvent(new Event("medicuria:inbox-updated"));
  if(done.size<unread.length)setProblem(tr("Some messages could not be marked read. Try again.","Certains messages n’ont pas pu être marqués lus. Réessayez."));
  reload();
 };
 const state=phase==="loading"?{kind:"loading" as const,message:tr("Loading…","Chargement…")}
  :phase==="denied"?{kind:"denied" as const,message:tr("Your job has no notification list, so nothing can be shown here.","Votre poste n’a pas de liste de notifications : rien ne peut être affiché ici.")}
  :phase==="login"?{kind:"login" as const,message:tr("Sign in to continue.","Connectez-vous pour continuer.")}
  :phase==="unavailable"?{kind:"unavailable" as const,message:tr("Your notifications could not be read. Nothing was changed.","Vos notifications n’ont pas pu être lues. Rien n’a été modifié."),onRetry:reload,retryLabel:tr("Try again","Réessayer")}:null;

 if(view==="settings"){
  const off=tr("Each choice is saved as soon as you change it.","Chaque choix est enregistré dès que vous le changez.");
  const sections:SetSection[]=[
   {id:"off",name:tr("Messages you can turn off","Messages désactivables"),icon:Mail,desc:tr("Choose what you receive. Changes apply at once.","Choisissez ce que vous recevez. Effet immédiat."),rows:[{k:"ordinary",label:tr("Ordinary messages","Messages ordinaires"),help:tr("Shown in your notifications.","Affiché dans vos notifications."),type:"info",info:<M37PrefToggles lang={tr("en","fr")==="fr"?"fr":"en"}/>}]},
   {id:"urgent",name:tr("Urgent messages","Messages urgents"),icon:Bell,desc:tr("Urgent: cannot be turned off.","Urgent : toujours actif."),rows:[{k:"urgent",label:tr("Urgent messages","Messages urgents"),help:tr("Urgent: cannot be turned off.","Urgent : toujours actif."),type:"lock"}]},
  ];
  return <>
   <Crumb items={[{label:tr("Notifications","Notifications"),go:()=>setView("list")}]} current={tr("Settings","Réglages")}/>
   <SetupPage icon={Settings} title={tr("Notification settings","Réglages des notifications")} sub={tr("Choose what you receive. Changes apply at once.","Choisissez ce que vous recevez. Effet immédiat.")} sections={sections} at="off" onAt={()=>{}} off={off}/></>;
 }
 if(view==="one"&&one)return <>
  <Crumb items={[{label:tr("Notifications","Notifications"),go:toList}]} current={titleOf(one)}/>
  <Head icon={Bell} title={titleOf(one)} sub={one.createdAt?showTime(one.createdAt):"—"}>{urgent(one)&&<Pill tone="urg">{tr("Urgent","Urgent")}</Pill>}{one.acked&&<Pill tone="ok">{tr("Acknowledged","Acquitté")}</Pill>}</Head>
  <Card title={tr("Message","Message")} id="nt-one"><p style={{whiteSpace:"pre-line",overflowWrap:"anywhere"}}>{one.body?own(one.body,lang==="fr",one.templateRef):titleOf(one)}</p>
   {waits(one)&&<div className="cx-form"><label htmlFor={noteId}><span>{one.noteRequired?tr("What you did (required)","Ce que vous avez fait (obligatoire)"):tr("Note (optional)","Note (facultatif)")}</span>
    <textarea id={noteId} ref={noteField} rows={3} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} aria-required={one.noteRequired||undefined} aria-describedby={problem?noteId+"-e":undefined}/></label></div>}
   {problem&&<p role="alert" id={noteId+"-e"}>{problem}</p>}
   <div className="cx-row">{one.deepLink&&<Btn primary icon={Eye} label={tr("Open","Ouvrir")} href={one.deepLink}/>}
    {waits(one)&&<Btn icon={CheckCheck} label={tr("Acknowledge","Acquitter")} disabled={busy} onClick={()=>void ackOne(one)}/>}
    {!one.read&&<Btn icon={Check} label={tr("Mark read","Marquer lu")} disabled={busy} onClick={()=>void readOne(one)}/>}</div></Card></>;

 return <>
  <Head icon={Bell} title={tr("Notifications","Notifications")} sub={sub??tr("Urgent ones cannot be turned off.","Les urgentes ne peuvent pas être désactivées.")}>
   <Btn icon={Settings} label={tr("Settings","Réglages")} onClick={()=>setView("settings")}/>
   <Btn icon={CheckCheck} label={tr("Mark all read","Tout marquer lu")} onClick={markAll} disabled={busy||!(items??[]).some(i=>!i.read)}/>
  </Head>
  {problem&&<p role="alert">{problem}</p>}
  <div className="cx-card">{state?<StateMessage {...state} lang={tr("en","fr") as "en"|"fr"}/>
   :!items||items.length===0?<Empty>{tr("No notification.","Aucune notification.")}</Empty>
   :<Table cols={[tr("When","Quand"),tr("Message","Message"),tr("Priority","Priorité"),""]} rows={items.map(i=>({key:i.id,urgent:urgent(i)&&waits(i),cells:[
     i.createdAt?showTime(i.createdAt):"—",<span key="m"><b>{titleOf(i)}</b><br/><small>{kindLabel(i.kind,tr)}{waits(i)&&" · "+tr("To acknowledge","À acquitter")}</small></span>,
     urgent(i)?<Pill tone="urg">{tr("Urgent","Urgent")}</Pill>:<Pill tone={i.read?"rou":"warn"}>{i.read?tr("Read","Lu"):tr("New","Nouveau")}</Pill>,
     openHref?<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} href={openHref(i.id)}/>:<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>{setOneId(i.id);setNote("");setProblem("");setView("one");}}/>]}))}/>}
  </div>
 </>;
}

