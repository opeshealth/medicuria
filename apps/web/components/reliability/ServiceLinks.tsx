"use client";
/**
 * "Links between services" on the administrator's Health page: every link of the clinical service and the pharmacy link, with what waits, since when and
 * the last delivery, and the messages and prescriptions nobody received, with the reason and "Send again". Each service decides who may read its part;
 * a part this person may not read is left out. Neither list carries a patient's name.
 */
import {Check,Clock,Link2,Link2Off,MailWarning,Phone,RefreshCw,Send,X} from "lucide-react";
import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import {bff,csrfHeader} from "../../lib/clinical-bff";
import {mayBeSaved} from "../../lib/answer-lost";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {serverMessage} from "../../lib/clinical/server-message";
import {eventName,handOffReason,linkName,timerName} from "../../lib/service-links.mjs";
import {intentIds} from "../../lib/uuid";
import {Badge,Field,fmtTime,styles,toneFor,useRl} from "./ui";

type Timer={kind:string;everySeconds:number;lastRunAt:string|null;late:boolean};
type Link={aggregates:string[];events?:string[];running:boolean;late:boolean;waiting:number;oldestWaitingAt:string|null;lastDeliveredAt:string|null};
type Lost={eventId:string;eventType:string;aggregateType:string;givenUpAt:string;reason:string|null;attempts:number};
type Clinical={lateAfterMinutes:number;links:Link[];/** Absent from an earlier version of the service. */notConnected?:{aggregates:string[];events:string[]}[];timers?:Timer[];undeliveredTotal:number;undelivered:Lost[]};
type Item={deliveryId:string;orderRef:string|null;occurredAt:string;reason:string|null;canSendAgain:boolean};
type Pharmacy={lateAfterMinutes:number;lastCheckedAt:string|null;checkError:string|null;lastDeliveredAt:string|null;waiting:number;oldestWaitingAt:string|null;refused:number;items:Item[]};
type Part<T>=T|"hidden"|"failed"|null;

/** One call about hand-offs of the clinical service. */
async function clinical(method:"GET"|"POST",body?:Record<string,string>,key?:string):Promise<{status:number;data:unknown;error:string}>{
 // A command without a usable answer may be done: the page says that it is not known yet (lib/answer-lost.ts).
 const told=(status:number,code:string)=>method==="POST"&&mayBeSaved({status,code})?"hospital_settings_answer_lost":code;
 try{
  const r=await fetch("/api/hospital-settings/proxy/hand-offs",{method,credentials:"same-origin",cache:"no-store",
   headers:{Accept:"application/json",...(method==="POST"?{"Content-Type":"application/json","Idempotency-Key":key??"",...csrfHeader()}:{})},body:body?JSON.stringify(body):undefined});
  const data=await r.json() as {code?:unknown;error?:unknown};
  return {status:r.status,data,error:told(r.status,String(data?.code??data?.error??"request_failed"))};
 }catch{return {status:0,data:null,error:told(0,"unavailable")};}
}

/** Links between services, and messages nobody received, with "send again". The command id is kept until a definite answer. */
export function ServiceLinks(){
 const {lang}=useRl();const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [c,setC]=useState<Part<Clinical>>(null),[p,setP]=useState<Part<Pharmacy>>(null),[tick,setTick]=useState(0),[busy,setBusy]=useState(""),[word,setWord]=useState<{ok:boolean;text:string}|null>(null);
 // The line somebody tells another way, and what they write about it.
 const [telling,setTelling]=useState<{id:string;what:string}|null>(null),[reason,setReason]=useState("");
 const ids=useRef(intentIds()).current;
 const again=useCallback(()=>setTick(n=>n+1),[]);
 useAutoRefresh(again);
 useEffect(()=>{
  let live=true;
  void clinical("GET").then(r=>{if(live)setC(r.status===200?r.data as Clinical:r.status===403||r.status===401?"hidden":"failed");});
  void bff<Pharmacy>("pharmacy","GET","order-deliveries").then(r=>{if(live)setP(r.ok?r.data:r.status===403||r.status===401||r.error==="module_not_authorized"||r.error==="cell_not_integrated"?"hidden":"failed");});
  return()=>{live=false;};
 },[tick]);
 if((c===null&&p===null)||(c==="hidden"&&p==="hidden"))return null;
 const send=async(kind:"clinical"|"pharmacy",id:string)=>{
  if(busy)return;
  setBusy(id);setWord(null);
  // One command per press: pressing again after a lost answer is the same command.
  const intent=kind+" "+id,key=ids.id(intent);
  const r=kind==="clinical"?await clinical("POST",{eventId:id,commandId:key},key)
   :await bff("pharmacy","POST","order-deliveries/"+id.toLowerCase()+"/send-again",{body:{},idempotencyKey:key}).then(x=>({status:x.status,error:x.ok?"":x.error}));
  ids.settle(intent,r.status);
  const ok=r.status===200||r.status===201;
  setWord({ok,text:ok?say("Sent again. It leaves this list when the other service has received it.","Renvoyé. La ligne disparaît quand l’autre service l’a reçu."):serverMessage(r.error,lang)});
  setBusy("");again();
 };
 const told=async(e:FormEvent)=>{
  e.preventDefault();
  const text=reason.trim();
  if(!telling||busy||text.length<3)return;
  setBusy(telling.id);setWord(null);
  // Another reason is another command; the same one after a lost answer is not.
  const intent="told "+telling.id+" "+text,key=ids.id(intent);
  const r=await clinical("POST",{eventId:telling.id,commandId:key,reason:text},key);
  ids.settle(intent,r.status);
  const ok=r.status===200||r.status===201;
  setWord({ok,text:ok?say("Noted. The line has left this list.","Noté. La ligne a quitté cette liste."):serverMessage(r.error,lang)});
  if(ok){setTelling(null);setReason("");}
  setBusy("");again();
 };
 const at=(v:string|null)=>v?fmtTime(lang,v):"—";
 type LinkRow={key:string;name:string;late:boolean;waiting:number;oldest:string|null;last:string|null};
 const clinicalLinks:LinkRow[]=c&&typeof c==="object"?c.links.map(l=>({key:[...l.aggregates,...(l.events??[])].join("+"),name:linkName([...(l.events??[]),...l.aggregates],lang),late:l.late,waiting:l.waiting,oldest:l.oldestWaitingAt,last:l.lastDeliveredAt})):[];
 const old=(v:string|null,minutes:number)=>!!v&&Date.now()-Date.parse(v)>minutes*60000;
 const links:LinkRow[]=[...clinicalLinks,...(p&&typeof p==="object"?[{key:"pharmacy",name:say("Prescriptions to the pharmacy","Ordonnances à la pharmacie"),
  late:!p.lastCheckedAt||old(p.lastCheckedAt,p.lateAfterMinutes)||old(p.oldestWaitingAt,p.lateAfterMinutes)||!!p.checkError,waiting:p.waiting,oldest:p.oldestWaitingAt,last:p.lastDeliveredAt}]:[])];
 type LostRow={key:string;kind:"clinical"|"pharmacy";id:string;what:string;when:string;why:string;can:boolean};
 const lost:LostRow[]=[...(c&&typeof c==="object"?c.undelivered.map(u=>({key:u.eventId,kind:"clinical" as const,id:u.eventId,what:eventName(u.eventType,u.aggregateType,lang),when:u.givenUpAt,why:handOffReason(u.reason,lang),can:true})):[]),
  ...(p&&typeof p==="object"?p.items.map(i=>({key:i.deliveryId,kind:"pharmacy" as const,id:i.deliveryId,what:say("Prescription ","Ordonnance ")+(i.orderRef?i.orderRef.slice(0,8).toUpperCase():"—"),when:i.occurredAt,why:handOffReason(i.reason,lang),can:i.canSendAgain})):[])];
 const notConnected=c&&typeof c==="object"?c.notConnected??[]:[],timers=c&&typeof c==="object"?c.timers??[]:[];
 const failed=[c==="failed"?say("the clinical service","le service clinique"):"",p==="failed"?say("the pharmacy","la pharmacie"):""].filter(Boolean);
 return <section className={styles.panel} aria-labelledby="links-h">
  <h2 id="links-h"><Link2 aria-hidden="true" size={20}/> {say("Links between services","Liaisons entre les services")}</h2>
  <div className={styles.actions}><button type="button" className="button-secondary" onClick={again}><RefreshCw aria-hidden="true"/>{say("Refresh","Actualiser")}</button></div>
  {failed.length>0&&<p role="status" className={styles.hint}>{say("Could not be read: ","Lecture impossible : ")+failed.join(", ")+". "+say("This does not mean that all is well.","Cela ne signifie pas que tout va bien.")}</p>}
  {word&&<p role={word.ok?"status":"alert"}>{word.text}</p>}
  {links.length>0&&<div className={`${styles.tableWrap} ${styles.tableKeep}`}><table className={styles.table}>
   <thead><tr><th scope="col">{say("Link","Liaison")}</th><th scope="col">{say("State","État")}</th><th scope="col">{say("Waiting","En attente")}</th><th scope="col">{say("Oldest waiting since","Le plus ancien attend depuis")}</th><th scope="col">{say("Last delivery","Dernière remise")}</th></tr></thead>
   <tbody>{links.map(l=><tr key={l.key}><td>{l.name}</td><td><Badge tone={toneFor(l.late?"DOWN":"HEALTHY")}>{l.late?say("Late","En retard"):say("Working","En marche")}</Badge></td><td>{String(l.waiting)}</td><td>{at(l.oldest)}</td><td>{at(l.last)}</td></tr>)}
    {notConnected.map(l=>{const key=[...l.events,...l.aggregates];return <tr key={"off "+key.join("+")}><td>{linkName(key,lang)}</td><td><Badge tone="neutral"><Link2Off aria-hidden="true" size={14}/> {say("Not connected","Non raccordée")}</Badge></td><td>—</td><td>—</td><td>—</td></tr>;})}</tbody>
  </table></div>}
  {timers.length>0&&<><h3><Clock aria-hidden="true" size={18}/> {say("Automatic reminders","Relances automatiques")}</h3>
  <div className={`${styles.tableWrap} ${styles.tableKeep}`}><table className={styles.table}>
   <thead><tr><th scope="col">{say("Reminder","Relance")}</th><th scope="col">{say("State","État")}</th><th scope="col">{say("Last run","Dernier passage")}</th></tr></thead>
   <tbody>{timers.map(t=><tr key={t.kind}><td>{timerName(t.kind,lang)}</td><td><Badge tone={toneFor(t.late?"DOWN":"HEALTHY")}>{t.late?say("Stopped","Arrêtée"):say("Working","En marche")}</Badge></td><td>{at(t.lastRunAt)}</td></tr>)}</tbody>
  </table></div></>}
  <h3><MailWarning aria-hidden="true" size={18}/> {say("Not received by the other service","Non reçus par l’autre service")}</h3>
  {lost.length===0?<p className={styles.hint}>{failed.length?say("Not known for the part that could not be read.","Inconnu pour la partie qui n’a pas pu être lue."):say("None.","Aucun.")}</p>
   :<div className={`${styles.tableWrap} ${styles.tableKeep}`}><table className={styles.table}>
    <thead><tr><th scope="col">{say("What","Quoi")}</th><th scope="col">{say("Since","Depuis")}</th><th scope="col">{say("Reason","Motif")}</th><th scope="col">{say("Action","Action")}</th></tr></thead>
    <tbody>{lost.map(l=><tr key={l.key}><td>{l.what}</td><td>{at(l.when)}</td><td>{l.why}</td>
     <td>{l.can?<><button type="button" className="button-secondary" disabled={busy!==""} onClick={()=>void send(l.kind,l.id)}><Send aria-hidden="true"/>{busy===l.id?say("Sending…","Envoi…"):say("Send again","Renvoyer")}</button>{l.kind==="clinical"&&<button type="button" className="button-secondary" disabled={busy!==""} onClick={()=>{setTelling({id:l.id,what:l.what});setWord(null);}}><Phone aria-hidden="true"/>{say("Told another way","Transmis autrement")}</button>}</>:say("Tried again by itself","Nouvel essai automatique")}</td></tr>)}</tbody>
   </table></div>}
  {telling&&<form onSubmit={e=>void told(e)}>
   <h3><Phone aria-hidden="true" size={18}/> {say("Told another way: ","Transmis autrement : ")+telling.what}</h3>
   <Field id="told-reason" label={say("Who was told, and how? No patient name.","Qui a été prévenu, et comment ? Sans nom de patient.")}><input id="told-reason" className={styles.input} autoFocus required minLength={3} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></Field>
   <div className={styles.actions}><button type="submit" className="button-primary" disabled={busy!==""||reason.trim().length<3}><Check aria-hidden="true"/>{say("Save","Enregistrer")}</button>
    <button type="button" className="button-secondary" onClick={()=>{setTelling(null);setReason("");}}><X aria-hidden="true"/>{say("Cancel","Annuler")}</button></div>
  </form>}
 </section>;
}
