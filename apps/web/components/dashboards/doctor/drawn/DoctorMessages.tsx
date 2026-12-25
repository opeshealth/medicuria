"use client";
/**
 * Messages, as drawn (2-doctor.html: the Team & roster page's Messages button and the "My work" Messages entry): the list of
 * conversations, the bubble pane, Reply and Send. Built on the existing M37 personal inbox and compose command — the same
 * client pattern as reception Messages (POST connectors/M37/compose, one command id per intent; acknowledge on open).
 * Honest limit: the inbox holds messages received; sent messages are not listed back here, so a "conversation" is the received
 * message and its reply thread is the reply you send. Reply is offered only when the sender reference is a staff member.
 */
import {useCallback,useRef,useState} from "react";
import {ArrowLeft,MessageSquare,MessagesSquare,Send,X} from "lucide-react";
import {useRouter} from "next/navigation";
import {uuidV4} from "../../../../lib/uuid";
import {csrfHeader} from "../../../../lib/clinical-bff";
import {showTime} from "../../../../lib/facility-profile";
import {noticeRef,noticeSender,ownWords} from "../../../../lib/app-shell/notice-words";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {shownPhase,useJsonRead} from "../DrawnMore";
import {useAutoRefresh} from "../../../../lib/app-shell/auto-refresh";
import {Acts,Btn,Card,Detail,Drawer,Field,Head,ListBar,Page,Pill,Unread,cx,fill,matches,useLang,type Lang} from "./Kit";

type Msg={id:string;title:string;body:string|null;senderRef:string|null;templateRef:string|null;/** noticeRef: "system" for a notice of the system. */ref:string|null;source:string|null;severity:string;state:string;read:boolean;createdAt:string|null;escalated:boolean};
const str=(v:unknown)=>typeof v==="string"?v:null;
function parseInbox(body:unknown):Msg[]|null{
 const list=Array.isArray(body)?body:body&&typeof body==="object"?((body as {items?:unknown[]}).items??(body as {notifications?:unknown[]}).notifications??null):null;
 if(!Array.isArray(list))return null;
 return list.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"&&((x as Record<string,unknown>).item_id??(x as Record<string,unknown>).itemId??(x as Record<string,unknown>).id)!=null).map(x=>{
  const state=String(str(x.state)??"").toUpperCase();
  return {id:String(x.item_id??x.itemId??x.id),title:String(str(x.title)??str(x.subject)??""),body:str(x.body)??str(x.description),
   senderRef:str(x.sender_ref)??str(x.senderRef),templateRef:str(x.template_ref)??str(x.templateRef),ref:noticeRef(x),source:str(x.source),severity:String(str(x.severity)??"MEDIUM").toUpperCase(),
   state,read:state==="ACKNOWLEDGED"||x.acknowledged===true||x.read===true,createdAt:str(x.created_at)??str(x.createdAt),
   escalated:!!str(x.local_escalated_at)};});
}
const ackable=(m:Msg)=>m.state==="DELIVERED"||m.state==="ESCALATED"||(m.escalated&&!m.read);
const TEXT={
 en:{title:"Messages",line:"Your incoming messages. Sent messages are not listed back here.",newMessage:"New message",unreadN:"{n} unread",what:"your messages",none:"No message yet.",
  close:"Close",back:"Back",send:"Send",cancel:"Cancel",to:"To",subject:"Subject",message:"Message",reply:"Reply",read:"Read",unread:"Unread",
  needTo:"Choose who receives it.",needSubject:"Write a subject.",needBody:"Write the message.",sent:"Message sent.",failed:"The message could not be sent. Try again.",forbidden:"Your role cannot send messages here.",
  staffFailed:"The staff list could not be read, so nobody can be chosen now.",from:"From",when:"When",state:"State",open:"Open",choose:"Choose a message to read it here."},
 fr:{title:"Messages",line:"Vos messages reçus. Les messages envoyés ne sont pas relistés ici.",newMessage:"Nouveau message",unreadN:"{n} non lus",what:"vos messages",none:"Pas encore de message.",
  close:"Fermer",back:"Retour",send:"Envoyer",cancel:"Annuler",to:"À",subject:"Objet",message:"Message",reply:"Répondre",read:"Lu",unread:"Non lu",
  needTo:"Choisissez le destinataire.",needSubject:"Écrivez un objet.",needBody:"Écrivez le message.",sent:"Message envoyé.",failed:"Le message n’a pas pu être envoyé. Réessayez.",forbidden:"Votre rôle ne peut pas envoyer de messages ici.",
  staffFailed:"La liste du personnel n’a pas pu être lue ; personne ne peut être choisi pour l’instant.",from:"De",when:"Quand",state:"État",open:"Ouvrir",choose:"Choisissez un message pour le lire ici."},
} as const;

/** Sends one message through the notifications service; the caller keeps the key, so a retry is the same message. */
async function postCompose(payload:Record<string,unknown>,key:string):Promise<{ok:boolean;status:number;error:string}>{
 try{
  const r=await fetch("/api/operations/proxy/connectors/M37/compose",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},credentials:"same-origin",body:JSON.stringify({...payload,commandId:key})});
  let error="request_failed";try{const b=await r.json() as {error?:string};if(typeof b.error==="string")error=b.error;}catch{/* generic */}
  return {ok:r.ok,status:r.status,error};
 }catch{return {ok:false,status:0,error:"unavailable"};}
}
/** The inbox gives the sender as a bare account id, other lists as "staff:<id>". Only the second was understood, so no message had a name or a Reply. */
const staffRefOf=(ref:string|null)=>ref?ref.replace(/^staff:/,""):null;

export function DoctorMessages({lang:asked,presetTo}:{lang?:Lang;presetTo?:string}){
 const lang=useLang(asked),t=TEXT[lang];
 const router=useRouter();
 const [again,setAgain]=useState(0);
 const inbox=useJsonRead<Msg[]>("/api/operations/proxy/connectors/M37/inbox?limit=50",parseInbox,again);
 // New messages appear by themselves; the list, the opened one and what is typed stay on screen while it reads.
 useAutoRefresh(()=>setAgain(n=>n+1));
 // Texts of the system carry both languages: the reader sees one. A colleague's message stays as written.
 const items=(inbox.data??[]).map(m=>({...m,title:ownWords(m.title,lang,m.ref),body:m.body&&ownWords(m.body,lang,m.ref)}));
 const [chosen,setChosen]=useState<string|null>(null),[compose,setCompose]=useState<string|null>(presetTo??null),[note,setNote]=useState(""),[q,setQ]=useState("");
 const staff=useStaffDirectory();
 const ack=useCallback(async(m:Msg)=>{
  if(!ackable(m))return;
  try{await fetch("/api/operations/proxy/connectors/M37/"+encodeURIComponent(m.id)+"/acknowledge",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":uuidV4(),...csrfHeader()},credentials:"same-origin",body:"{}"});}catch{/* state re-reads below */}
 },[]);
 const openMsg=async(m:Msg)=>{setChosen(m.id);await ack(m);setAgain(n=>n+1);};
 const pick=items.find(m=>m.id===chosen)??null;
 const shown=items.filter(m=>matches(q,m.title,m.body,m.source));
 const inboxPhase=shownPhase(inbox),ready=inboxPhase==="ready";
 const senderName=(m:Msg)=>m.source||noticeSender(m.ref,m.senderRef?staff.find(staffRefOf(m.senderRef)!)?.displayName:null,lang);
 const replyTo=pick&&pick.templateRef?.startsWith("staff-")&&(pick.ref!=="system"||!!pick.senderRef&&!!staff.find(staffRefOf(pick.senderRef)!)?.displayName)?staffRefOf(pick.senderRef):null;   // an automatic message has nobody to answer
 return <Page data-drawn-doctor="messages">
  <Head icon={MessagesSquare} title={t.title} line={ready?fill(t.unreadN,{n:items.filter(m=>!m.read).length}):undefined} id="ms-title" actions={<>
   <Btn icon={ArrowLeft} onClick={()=>router.back()}>{t.back}</Btn>
   <Btn primary icon={Send} onClick={()=>setCompose("")}>{t.newMessage}</Btn></>}/>
  {note&&<p role="status">{note}</p>}
  <p className={cx.why}>{t.line}</p>
  <div className={cx.grid2}>
   <Card icon={MessageSquare} title={t.title} id="ms-list">
    <ListBar q={q} onQ={setQ} shown={shown.length} total={items.length} lang={lang}/>
    <Unread phase={inboxPhase} lang={lang} what={t.what}/>
    {ready&&(shown.length===0?<p className={cx.empty}>{t.none}</p>:<ol className={cx.lines}>
     {shown.map(m=><li key={m.id} className={cx.line}>
      <button type="button" className={cx.slot} onClick={()=>void openMsg(m)} aria-label={t.open+": "+(m.title||"—")}>
       <span><b className={cx.n}>{m.title||"—"}</b><small>{senderName(m)} · {m.createdAt?showTime(m.createdAt):""}</small></span>
       <Pill tone={m.read?"ok":"warn"}>{m.read?t.read:t.unread}</Pill></button></li>)}
    </ol>)}
   </Card>
   <Card icon={MessageSquare} title={pick?pick.title||t.title:t.title} id="ms-detail">
    {!pick?<p className={cx.empty}>{t.choose}</p>:<>
     <Detail lang={lang} rows={[[t.from,senderName(pick)],[t.when,pick.createdAt?showTime(pick.createdAt):"—"],[t.state,pick.read?t.read:t.unread]]}/>
     <div className={cx.gap10}/>
     {pick.body?<div className={cx.card}><p>{pick.body}</p></div>:<p className={cx.empty}>—</p>}
     <div className={cx.gap10}/>
     <Acts>{replyTo&&<Btn primary icon={Send} onClick={()=>setCompose(replyTo)}>{t.reply}</Btn>}</Acts>
    </>}
   </Card>
  </div>
  <div className={cx.end}/>
  {compose!==null&&<Compose lang={lang} to={compose} staff={staff} onClose={()=>setCompose(null)} onDone={m=>{setCompose(null);setNote(m);setAgain(n=>n+1);}}/>}
 </Page>;
}

function Compose({lang,to,staff,onClose,onDone}:{lang:Lang;to:string;staff:ReturnType<typeof useStaffDirectory>;onClose:()=>void;onDone:(m:string)=>void}){
 const t=TEXT[lang];
 const people=staff.entries.filter(e=>e.userRef);
 const [dest,setDest]=useState(to),[subj,setSubj]=useState(""),[body,setBody]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const keys=useRef<{k:string;id:string}|null>(null);
 async function sendMsg(){
  if(!dest){setError(t.needTo);return;}
  if(!subj.trim()){setError(t.needSubject);return;}
  if(!body.trim()){setError(t.needBody);return;}
  const payload={recipientRef:"staff:"+dest,title:subj.trim(),body:body.trim(),severity:"MEDIUM",locale:lang};
  const ks=JSON.stringify(payload);if(keys.current?.k!==ks)keys.current={k:ks,id:uuidV4()};
  setBusy(true);setError("");
  const r=await postCompose(payload,keys.current.id);
  setBusy(false);
  if(!r.ok){setError(r.status===403?t.forbidden:t.failed);return;}
  onDone(t.sent);
 }
 return <Drawer title={t.newMessage} onClose={onClose} lang={lang}>
  <Field id="ms-to" label={t.to}><select id="ms-to" className={cx.in} value={dest} disabled={!!to||staff.phase!=="ready"} onChange={e=>setDest(e.target.value)}>
   <option value="">{staff.phase==="failed"?t.staffFailed:"—"}</option>
   {(to&&!people.some(p=>p.userRef===to)?[{userRef:to,displayName:staff.find(to)?.displayName??to} as typeof people[number]]:people).map(p=><option key={String(p.userRef)} value={p.userRef??""}>{p.displayName}</option>)}
  </select></Field>
  <Field id="ms-subject" label={t.subject}><input id="ms-subject" className={cx.in} maxLength={200} autoComplete="off" value={subj} onChange={e=>setSubj(e.target.value)}/></Field>
  <Field id="ms-body" label={t.message}><textarea id="ms-body" className={cx.in} maxLength={4000} value={body} onChange={e=>setBody(e.target.value)}/></Field>
  {error&&<p role="alert">{error}</p>}
  {staff.phase==="failed"&&<p role="status">{t.staffFailed}</p>}
  <Acts><Btn icon={X} onClick={onClose}>{t.cancel}</Btn><Btn primary icon={Send} busy={busy} onClick={()=>void sendMsg()}>{t.send}</Btn></Acts>
 </Drawer>;
}
export default DoctorMessages;
