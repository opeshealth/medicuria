"use client";
/** A patient registers at a consultation point by scanning its QR code and receives a queue number. No sign-in; the identity is confirmed later by staff. */
import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import {Bell,CircleCheck,Info,Printer,QrCode,RefreshCw,Ticket,UserPlus} from "lucide-react";
import {Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit";
import {uuidV4} from "../../lib/uuid";
import {PhoneInput} from "../ui/PhoneInput";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {showTime} from "../../lib/facility-profile";
import {selfAnswers,type SelfQuestion} from "../../lib/consultation/arrivals.mjs";
import {ticketNo} from "../../lib/consultation/ticket-no";
import {printDocument} from "../print/PrintPreview";
import {inBoth,type PrintDoc} from "../print/print-doc";
import {ticketSections} from "./ticket-paper";
import actions from "../shared-pickers/actions.module.css";
import styles from "./check-in.module.css";

type Lang="en"|"fr";
type PointInfo={nameEn:string;nameFr:string;department:string;active:boolean;questions:SelfQuestion[]};
type Ticket={queueNumber:number;serviceDay:string;pointNameEn:string;pointNameFr:string;state:"AWAITING_IDENTITY"|"REGISTERED"|"CANCELLED";queueState:string|null;
 /** V490: the door the holder was called to and when, once staff call this ticket (null before). */
 door?:string|null;calledAt?:string|null;
 /** V1157: the point's block and floor in the hospital's own words, and whether the cashier comes first. Absent on an older server. */
 blockEn?:string|null;blockFr?:string|null;floorEn?:string|null;floorFr?:string|null;paymentState?:"AWAITING_PAYMENT"|null};
type Reply<T>={ok:true;status:number;data:T}|{ok:false;status:number;error:string};
const BASE="/api/check-in/self";

async function call<T>(path:string,body?:unknown):Promise<Reply<T>>{
 try{
  const res=await fetch(BASE+path,{method:body?"POST":"GET",cache:"no-store",credentials:"omit",
   headers:{Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});
  const value=await res.json() as {code?:unknown};
  return res.ok?{ok:true,status:res.status,data:value as T}:{ok:false,status:res.status,error:String(value.code??"")};
 }catch{return {ok:false,status:0,error:""};}
}

const TEXT={
 en:{loading:"Opening the registration…",form:"Register for this consultation point",name:"Your full name",phone:"Phone number",phoneHint:"Optional. Digits only, for example 6 99 00 00 00. For a number of another country, choose Other and write it with its country code.",
  questions:"Questions from the hospital",yes:"Yes",no:"No",choose:"Choose…",submit:"Get my queue number",busy:"Registering…",
  nameMissing:"Enter your name.",answerMissing:"Answer every question marked with *.",phoneBad:"Enter the phone number with digits only.",
  ticket:"Your queue number",point:"Consultation point",status:"Status",keep:"Keep this screen open. You will be called by this number.",
  AWAITING_IDENTITY:"Registered. Go to reception: staff confirm who you are, then you join the queue.",AWAITING_PAYMENT:"Please go to the cashier, then wait to be called.",REGISTERED:"Registered. You are in the queue process.",CANCELLED:"This ticket was cancelled. Ask at reception.",
  WAITING:"Waiting to be called",CALLED:"Called: go now to the consultation point",calledTo:"Called: go now to {place}",block:"Block",door:"Door",IN_CONSULTATION:"Consultation started",COMPLETED:"Consultation finished",REMOVED:"No longer in the queue. Ask at reception.",
  refresh:"Refresh",print:"Print my ticket",again:"Register another person",
  notConfigured:"Self-registration is not available here yet. Go to reception or triage and say which point you scanned. You have not been registered.",
  closed:"This point is closed. Ask at reception. You have not been registered.",
  limited:"Too many registrations at this point right now. Wait one minute and try again. You have not been registered.",
  failed:"The registration was not confirmed. Try again: you will not get two numbers.",statusFailed:"The status could not be read. Your number above stays valid.",
  calledAt:"Called at",
  staff:"Staff member? Sign in instead."},
 fr:{loading:"Ouverture de l’enregistrement…",form:"S’enregistrer à ce point de consultation",name:"Vos nom et prénoms",phone:"Numéro de téléphone",phoneHint:"Facultatif. Chiffres uniquement, par exemple 6 99 00 00 00. Pour un numéro d’un autre pays, choisissez Autre et écrivez-le avec l’indicatif du pays.",
  questions:"Questions de l’hôpital",yes:"Oui",no:"Non",choose:"Choisir…",submit:"Obtenir mon numéro",busy:"Enregistrement…",
  nameMissing:"Saisissez votre nom.",answerMissing:"Répondez à chaque question marquée d’un *.",phoneBad:"Saisissez le numéro avec des chiffres uniquement.",
  ticket:"Votre numéro de passage",point:"Point de consultation",status:"État",keep:"Gardez cet écran ouvert. Vous serez appelé par ce numéro.",
  AWAITING_IDENTITY:"Enregistré. Allez à l’accueil : on confirme votre identité, puis vous rejoignez la file.",AWAITING_PAYMENT:"Passez à la caisse, puis attendez d’être appelé.",REGISTERED:"Enregistré. Vous êtes dans le circuit de la file.",CANCELLED:"Ce ticket a été annulé. Adressez-vous à l’accueil.",
  WAITING:"En attente d’appel",CALLED:"Appelé : allez maintenant au point de consultation",calledTo:"Appelé : allez maintenant à {place}",block:"Bloc",door:"Porte",IN_CONSULTATION:"Consultation commencée",COMPLETED:"Consultation terminée",REMOVED:"Plus dans la file. Adressez-vous à l’accueil.",
  refresh:"Actualiser",print:"Imprimer mon ticket",again:"Enregistrer une autre personne",
  notConfigured:"L’auto-enregistrement n’est pas encore disponible ici. Allez à l’accueil ou au triage et indiquez le point scanné. Vous n’êtes pas enregistré.",
  closed:"Ce point est fermé. Adressez-vous à l’accueil. Vous n’êtes pas enregistré.",
  limited:"Trop d’enregistrements à ce point en ce moment. Attendez une minute puis réessayez. Vous n’êtes pas enregistré.",
  failed:"L’enregistrement n’a pas été confirmé. Réessayez : vous n’aurez pas deux numéros.",statusFailed:"L’état n’a pas pu être lu. Votre numéro ci-dessus reste valable.",
  calledAt:"Appelé à",
  staff:"Membre du personnel ? Connectez-vous plutôt."}
} as const;

/** One command id per registration intent, kept across a retry or a reload; the same id is the receipt that reads the ticket back. */
function receiptKey(token:string){return "medicuria.checkin."+token;}
/** Today's registration of this device at this point, so that a reload shows the queue number again instead of registering twice. Only a command id is
 * kept, no name or phone number. */
function stored(token:string):{commandId:string;done:boolean}|null{
 try{const v=JSON.parse(window.localStorage.getItem(receiptKey(token))??"null") as {commandId?:unknown;done?:unknown;day?:unknown};
  return v&&typeof v.commandId==="string"&&v.day===new Date().toDateString()?{commandId:v.commandId,done:v.done===true}:null;}catch{return null;}
}
function keep(token:string,commandId:string,done:boolean){try{window.localStorage.setItem(receiptKey(token),JSON.stringify({commandId,done,day:new Date().toDateString()}));}catch{/* private mode: the ticket stays on screen */}}
function forget(token:string){try{window.localStorage.removeItem(receiptKey(token));}catch{/* nothing kept */}}

/** patientView: drawn inside reception's Patient phone frame, with the drawing's bare form and ticket; the public page keeps its hints and links. */
export function SelfRegistration({lang,token,staffSignIn,onUnavailable,patientView=false}:{lang:Lang;token:string;staffSignIn:React.ReactNode;patientView?:boolean;onUnavailable:(invalid:boolean)=>React.ReactNode}){
 const t=TEXT[lang];
 const [info,setInfo]=useState<PointInfo|"loading"|"invalid"|"off"|"failed">("loading");
 const [receipt,setReceipt]=useState<string|null>(null);
 /** Reads the point and its questions, unless this device already registered here today. An invalid code, a switched-off service and a failed read each
  * have their own message. */
 const load=useCallback(async()=>{
  setInfo("loading");
  const prior=stored(token);
  if(prior?.done){setReceipt(prior.commandId);return;}
  const r=await call<PointInfo>("/point?token="+encodeURIComponent(token));
  setInfo(r.ok?r.data:r.status===404?"invalid":r.status===503&&r.error==="self_check_in_not_configured"?"off":"failed");
 },[token]);
 useEffect(()=>{void load();},[load]);
 if(receipt)return <TicketView lang={lang} receipt={receipt} patientView={patientView} onAgain={()=>{forget(token);setReceipt(null);void load();}}/>;
 if(info==="loading")return <p role="status">{t.loading}</p>;
 if(info==="invalid"||info==="failed")return <>{onUnavailable(info==="invalid")}</>;
 if(info==="off"&&patientView)return <div role="alert"><b>{t.form}</b><p>{t.notConfigured}</p></div>;
 if(info==="off")return <section className={styles.card} role="alert"><h2><QrCode className="icon-md" aria-hidden="true"/>{t.form}</h2><p>{t.notConfigured}</p>{staffSignIn}</section>;
 if(!info.active)return <section className={styles.card} role="alert"><h2><QrCode className="icon-md" aria-hidden="true"/>{lang==="fr"?info.nameFr:info.nameEn}</h2><p>{t.closed}</p></section>;
 return <>
  {!patientView&&<p><strong>{lang==="fr"?info.nameFr:info.nameEn}</strong>{info.department?" · "+info.department:""}</p>}
  <SelfForm lang={lang} token={token} point={info} patientView={patientView} onDone={id=>{keep(token,id,true);setReceipt(id);}}/>
  {!patientView&&<p>{t.staff} {staffSignIn}</p>}
 </>;
}

function SelfForm({lang,token,point,patientView,onDone}:{lang:Lang;token:string;point:PointInfo;patientView:boolean;onDone:(commandId:string)=>void}){
 const t=TEXT[lang];
 const command=useRef<string|null>(null);
 const [name,setName]=useState(""),[phone,setPhone]=useState("");
 const [values,setValues]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[bad,setBad]=useState<string|null>(null);
 // A change of what is sent is a new intent; a retry of the same inputs keeps the id.
 const changed=()=>{const prior=stored(token);if(!prior||prior.done)command.current=null;setError("");};
 /** Sends the answers once per intent. The id is kept on the device before sending, so that a lost answer followed by a retry gives the same queue
  * number. */
 async function submit(e:FormEvent){
  e.preventDefault();
  if(busy)return;
  const checked=selfAnswers(point.questions,values,name,phone);
  if(checked.error){setBad(checked.field);setError(checked.error==="name"?t.nameMissing:checked.error==="phone"?t.phoneBad:t.answerMissing);return;}
  setBad(null);
  const prior=stored(token);
  command.current=command.current??(prior&&!prior.done?prior.commandId:uuidV4());
  keep(token,command.current,false);
  setBusy(true);setError("");
  const r=await call<Ticket>("",{commandId:command.current,pointToken:token,name:name.trim(),...(phone.trim()?{phone:phone.trim()}:{}),language:lang,answers:checked.answers});
  setBusy(false);
  if(r.ok){onDone(command.current);command.current=null;return;}
  setError(r.status===429?t.limited:r.error==="point_inactive"?t.closed:r.error==="self_check_in_not_configured"?t.notConfigured:r.error==="answer_required"?t.answerMissing:t.failed);
 }
 const questions=point.questions.map(q=>{
    const label=lang==="fr"?q.promptFr:q.promptEn,v=values[q.questionId]??"",set=(x:string)=>{setValues(o=>({...o,[q.questionId]:x}));changed();};
    const err=bad===q.questionId?t.answerMissing:null;
    return <Field key={q.questionId} label={label} lang={lang} required={q.required} optional={!q.required} error={err}>
     {q.answerKind==="TEXT"?<input id={"q-"+q.questionId} maxLength={200} value={v} required={q.required} onChange={e=>set(e.target.value)}/>
      :<select id={"q-"+q.questionId} value={v} required={q.required} onChange={e=>set(e.target.value)}>
       <option value="">{t.choose}</option>
       {q.answerKind==="YES_NO"?<><option value="YES">{t.yes}</option><option value="NO">{t.no}</option></>
        :q.choices.map((c,i)=><option key={i} value={String(i)}>{lang==="fr"?c.fr:c.en}</option>)}
      </select>}
    </Field>;
   });
 return <form className="form-stack" noValidate onSubmit={e=>void submit(e)}>
  {!patientView&&<RequiredNote lang={lang}/>}
  <FormSection legend={t.form}>
   <Field label={t.name} lang={lang} required error={bad==="name"?t.nameMissing:null}>
    <input id="self-name" autoComplete="name" maxLength={200} value={name} required onChange={e=>{setName(e.target.value);changed();}}/></Field>
   <Field label={t.phone} lang={lang} optional hint={patientView?undefined:t.phoneHint} error={bad==="phone"?t.phoneBad:null}>
    <PhoneInput id="self-phone" lang={lang} autoComplete="tel" maxLength={20} value={phone} onValueChange={v=>{setPhone(v);changed();}}/></Field>
   {/* The drawn phone asks the questions straight under the phone number, without a heading of their own. */}
   {patientView&&questions}
  </FormSection>
  {!patientView&&questions.length>0&&<FormSection legend={t.questions}>
   {questions}
  </FormSection>}
  <FormError message={error}/>
  {/* Test hook: the shared FormActions takes no data attribute, so the wrapper marks the submit ([data-self-check-in-submit] button). */}
  <div data-self-check-in-submit><FormActions primary={t.submit} busyLabel={t.busy} busy={busy} icon={<Ticket className="icon-sm" aria-hidden="true"/>}/></div>
 </form>;
}

/** Where the ticket stands: the door while it is called, what to do now, and when it was called. */
function ticketFacts(ticket:Ticket|null,lang:Lang){
 const t=TEXT[lang];
 // The door shows only while the ticket is called; a door label is plain text from the hospital's point set-up.
 const door=ticket?.queueState==="CALLED"&&typeof ticket.door==="string"&&ticket.door.trim()?ticket.door.trim():null;
 // Where to go, as drawn: Block A · Ground floor · Door 3. A part the hospital has not set is left out; in French the floor follows in lower case.
 const block=lang==="fr"?ticket?.blockFr:ticket?.blockEn,storey=lang==="fr"?ticket?.floorFr:ticket?.floorEn;
 const place=door?[block&&t.block+" "+block,storey&&(lang==="fr"&&block?storey.charAt(0).toLowerCase()+storey.slice(1):storey),t.door+" "+door].filter(Boolean).join(" · "):"";
 const live=door?t.calledTo.replace("{place}",()=>place):ticket?.paymentState==="AWAITING_PAYMENT"?t.AWAITING_PAYMENT:ticket?.queueState&&ticket.queueState in t?t[ticket.queueState as keyof typeof t]:null;
 const calledTime=door&&ticket?.calledAt&&!Number.isNaN(Date.parse(ticket.calledAt))?showTime(ticket.calledAt):null;
 return {door,live,calledTime};
}
/** The ticket on paper. The patient has no staff account, so the print is not recorded and carries no copy number. */
function ticketPaper(ticket:Ticket,lang:Lang):PrintDoc{
 const t=TEXT[lang],{live,calledTime}=ticketFacts(ticket,lang),service=[...new Set([ticket.pointNameFr,ticket.pointNameEn].filter(Boolean))].join(" · "),n=ticketNo(ticket.queueNumber);
 return {kind:"receipt",title:lang==="fr"?"Ticket de file d’attente":"Queue ticket",number:n,record:"none",file:"ticket-"+n,
  sections:ticketSections(t.ticket,n,service,[[t.status,live??t[ticket.state]],...(calledTime?[[t.calledAt,calledTime] as [string,string]]:[])],lang==="fr"?"Gardez ce ticket. Vous serez appelé par ce numéro.":"Keep this ticket. You will be called by this number.")};
}

function TicketView({lang,receipt,patientView,onAgain}:{lang:Lang;receipt:string;patientView:boolean;onAgain:()=>void}){
 const t=TEXT[lang];
 const [ticket,setTicket]=useState<Ticket|null>(null),[failed,setFailed]=useState(false);
 const read=useCallback(async()=>{
  const r=await call<Ticket>("/status?receipt="+receipt);
  if(r.ok){setTicket(r.data);setFailed(false);}else setFailed(true);
 },[receipt]);
 useEffect(()=>{void read();},[read]);
 useAutoRefresh(read,true,15000);
 const print=<button type="button" className={actions.secondary} disabled={!ticket} aria-haspopup="dialog" onClick={()=>ticket&&printDocument(inBoth(ticketPaper(ticket,"en"),ticketPaper(ticket,"fr")),lang)}><Printer className="icon-sm" aria-hidden="true"/>{t.print}</button>;
 const {door,live,calledTime}=ticketFacts(ticket,lang);
 // The drawn ticket: the number, the point, one status note, the keep-open line and two buttons. The status still refreshes every 15 seconds.
 if(patientView)return <div className={styles.phoneTicket}>
  {ticket&&<div role="status" aria-live="polite">
   <p>{t.ticket}</p>
   <p className={styles.phoneNumber} data-self-ticket-number aria-label={t.ticket+" "+ticketNo(ticket.queueNumber)}>{ticketNo(ticket.queueNumber)}</p>
   <p>{lang==="fr"?ticket.pointNameFr:ticket.pointNameEn}</p>
   <p className={styles.phoneNote} data-called={ticket.queueState==="CALLED"||undefined} data-called-door={door?"":undefined}><Info className="icon-md" aria-hidden="true"/><span>{live??t[ticket.state]}</span></p>
   <p>{t.keep}</p>
  </div>}
  {failed&&<FormError message={t.statusFailed}/>}
  <div className={styles.phoneButtons}>{print}
   <button type="button" className={actions.secondary} onClick={onAgain}><UserPlus className="icon-sm" aria-hidden="true"/>{t.again}</button></div>
 </div>;
 return <>
  {ticket&&<section className={styles.card} role="status" aria-live="polite">
   <h2>{ticket.queueState==="CALLED"?<Bell className="icon-md" aria-hidden="true"/>:<CircleCheck className="icon-md" aria-hidden="true"/>}{t.ticket}</h2>
   <p className={styles.number} data-self-ticket-number aria-label={t.ticket+" "+ticketNo(ticket.queueNumber)}>{ticketNo(ticket.queueNumber)}</p>
   <dl>
    <dt>{t.point}</dt><dd>{lang==="fr"?ticket.pointNameFr:ticket.pointNameEn}</dd>
    <dt>{t.status}</dt><dd data-called-door={door?"":undefined}>{live??t[ticket.state]}</dd>
   </dl>
   {door&&calledTime&&<p>{t.calledAt} {calledTime}</p>}
   <p>{t.keep}</p>
  </section>}
  {failed&&<FormError message={t.statusFailed}/>}
  <button type="button" className={actions.secondary} onClick={()=>void read()}><RefreshCw className="icon-sm" aria-hidden="true"/>{t.refresh}</button>
  {print}
  <button type="button" onClick={onAgain}><UserPlus className="icon-sm" aria-hidden="true"/>{t.again}</button>
 </>;
}
