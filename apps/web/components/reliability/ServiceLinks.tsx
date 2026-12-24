"use client";
/**
 * "Links between services" on the administrator's Health page: every link of the clinical service and the pharmacy link, with what waits, since when and
 * the last delivery, and the messages and prescriptions nobody received, with the reason and "Send again". Each service decides who may read its part;
 * a part this person may not read is left out. Neither list carries a patient's name.
 */
import {RefreshCw,Send,Link2,MailWarning} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {bff,csrfHeader} from "../../lib/clinical-bff";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {serverMessage} from "../../lib/clinical/server-message";
import {eventName,handOffReason,linkName} from "../../lib/service-links.mjs";
import {intentIds} from "../../lib/uuid";
import {Badge,fmtTime,styles,toneFor,useRl} from "./ui";

type Link={aggregates:string[];running:boolean;late:boolean;waiting:number;oldestWaitingAt:string|null;lastDeliveredAt:string|null};
type Lost={eventId:string;eventType:string;aggregateType:string;givenUpAt:string;reason:string|null;attempts:number};
type Clinical={lateAfterMinutes:number;links:Link[];undeliveredTotal:number;undelivered:Lost[]};
type Item={deliveryId:string;orderRef:string|null;occurredAt:string;reason:string|null;canSendAgain:boolean};
type Pharmacy={lateAfterMinutes:number;lastCheckedAt:string|null;checkError:string|null;lastDeliveredAt:string|null;waiting:number;oldestWaitingAt:string|null;refused:number;items:Item[]};
type Part<T>=T|"hidden"|"failed"|null;

/** One call about hand-offs of the clinical service. */
async function clinical(method:"GET"|"POST",body?:Record<string,string>,key?:string):Promise<{status:number;data:unknown;error:string}>{
 try{
  const r=await fetch("/api/hospital-settings/proxy/hand-offs",{method,credentials:"same-origin",cache:"no-store",
   headers:{Accept:"application/json",...(method==="POST"?{"Content-Type":"application/json","Idempotency-Key":key??"",...csrfHeader()}:{})},body:body?JSON.stringify(body):undefined});
  const data=await r.json() as {code?:unknown;error?:unknown};
  return {status:r.status,data,error:String(data?.code??data?.error??"request_failed")};
 }catch{return {status:0,data:null,error:"unavailable"};}
}

/** Links between services, and messages nobody received, with "send again". The command id is kept until a definite answer. */
export function ServiceLinks(){
 const {lang}=useRl();const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [c,setC]=useState<Part<Clinical>>(null),[p,setP]=useState<Part<Pharmacy>>(null),[tick,setTick]=useState(0),[busy,setBusy]=useState(""),[word,setWord]=useState<{ok:boolean;text:string}|null>(null);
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
 const at=(v:string|null)=>v?fmtTime(lang,v):"—";
 type LinkRow={key:string;name:string;late:boolean;waiting:number;oldest:string|null;last:string|null};
 const clinicalLinks:LinkRow[]=c&&typeof c==="object"?c.links.map(l=>({key:l.aggregates.join("+"),name:linkName(l.aggregates,lang),late:l.late,waiting:l.waiting,oldest:l.oldestWaitingAt,last:l.lastDeliveredAt})):[];
 const old=(v:string|null,minutes:number)=>!!v&&Date.now()-Date.parse(v)>minutes*60000;
 const links:LinkRow[]=[...clinicalLinks,...(p&&typeof p==="object"?[{key:"pharmacy",name:say("Prescriptions to the pharmacy","Ordonnances à la pharmacie"),
  late:!p.lastCheckedAt||old(p.lastCheckedAt,p.lateAfterMinutes)||old(p.oldestWaitingAt,p.lateAfterMinutes)||!!p.checkError,waiting:p.waiting,oldest:p.oldestWaitingAt,last:p.lastDeliveredAt}]:[])];
 type LostRow={key:string;kind:"clinical"|"pharmacy";id:string;what:string;when:string;why:string;can:boolean};
 const lost:LostRow[]=[...(c&&typeof c==="object"?c.undelivered.map(u=>({key:u.eventId,kind:"clinical" as const,id:u.eventId,what:eventName(u.eventType,u.aggregateType,lang),when:u.givenUpAt,why:handOffReason(u.reason,lang),can:true})):[]),
  ...(p&&typeof p==="object"?p.items.map(i=>({key:i.deliveryId,kind:"pharmacy" as const,id:i.deliveryId,what:say("Prescription ","Ordonnance ")+(i.orderRef?i.orderRef.slice(0,8).toUpperCase():"—"),when:i.occurredAt,why:handOffReason(i.reason,lang),can:i.canSendAgain})):[])];
 const failed=[c==="failed"?say("the clinical service","le service clinique"):"",p==="failed"?say("the pharmacy","la pharmacie"):""].filter(Boolean);
 return <section className={styles.panel} aria-labelledby="links-h">
  <h2 id="links-h"><Link2 aria-hidden="true" size={20}/> {say("Links between services","Liaisons entre les services")}</h2>
  <div className={styles.actions}><button type="button" className="button-secondary" onClick={again}><RefreshCw aria-hidden="true"/>{say("Refresh","Actualiser")}</button></div>
  {failed.length>0&&<p role="status" className={styles.hint}>{say("Could not be read: ","Lecture impossible : ")+failed.join(", ")+". "+say("This does not mean that all is well.","Cela ne signifie pas que tout va bien.")}</p>}
  {word&&<p role={word.ok?"status":"alert"}>{word.text}</p>}
  {links.length>0&&<div className={`${styles.tableWrap} ${styles.tableKeep}`}><table className={styles.table}>
   <thead><tr><th scope="col">{say("Link","Liaison")}</th><th scope="col">{say("State","État")}</th><th scope="col">{say("Waiting","En attente")}</th><th scope="col">{say("Oldest waiting since","Le plus ancien attend depuis")}</th><th scope="col">{say("Last delivery","Dernière remise")}</th></tr></thead>
   <tbody>{links.map(l=><tr key={l.key}><td>{l.name}</td><td><Badge tone={toneFor(l.late?"DOWN":"HEALTHY")}>{l.late?say("Late","En retard"):say("Working","En marche")}</Badge></td><td>{String(l.waiting)}</td><td>{at(l.oldest)}</td><td>{at(l.last)}</td></tr>)}</tbody>
  </table></div>}
  <h3><MailWarning aria-hidden="true" size={18}/> {say("Not received by the other service","Non reçus par l’autre service")}</h3>
  {lost.length===0?<p className={styles.hint}>{failed.length?say("Not known for the part that could not be read.","Inconnu pour la partie qui n’a pas pu être lue."):say("None.","Aucun.")}</p>
   :<div className={`${styles.tableWrap} ${styles.tableKeep}`}><table className={styles.table}>
    <thead><tr><th scope="col">{say("What","Quoi")}</th><th scope="col">{say("Since","Depuis")}</th><th scope="col">{say("Reason","Motif")}</th><th scope="col">{say("Action","Action")}</th></tr></thead>
    <tbody>{lost.map(l=><tr key={l.key}><td>{l.what}</td><td>{at(l.when)}</td><td>{l.why}</td>
     <td>{l.can?<button type="button" className="button-secondary" disabled={busy!==""} onClick={()=>void send(l.kind,l.id)}><Send aria-hidden="true"/>{busy===l.id?say("Sending…","Envoi…"):say("Send again","Renvoyer")}</button>:say("Tried again by itself","Nouvel essai automatique")}</td></tr>)}</tbody>
   </table></div>}
 </section>;
}
