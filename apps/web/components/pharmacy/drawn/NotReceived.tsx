"use client";
/**
 * Prescriptions the doctor sent and the pharmacy has not received, above the queue, with the reason and "Send again" (GET order-deliveries, POST
 * order-deliveries/{id}/send-again). Shown only when there is one, or when the link itself never worked, failed or stands still: on a normal day the queue looks as drawn.
 * A list that cannot be read is said, never taken for "nothing missing".
 */
import {AlertTriangle,Send} from "lucide-react";
import {useEffect,useState} from "react";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {serverMessage} from "../../../lib/clinical/server-message";
import {handOffReason} from "../../../lib/service-links.mjs";
import {linkState} from "../../../lib/pharmacy/link-state.mjs";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {nameOf,useClock} from "./data";
import {B,Card,Note,Table2,s,useIo,useRead,useSay,type Row} from "./kit";

type Deliveries={lateAfterMinutes:number;lastCheckedAt:string|null;checkError:string|null;items:Row[];quantityMissing?:Row[];quantityMissingTotal?:number};
/**
 * Prescriptions signed by a doctor that never reached the pharmacy, each with "send again". The last answer stays on the page while the next is read.
 */
export function NotReceived({med,onSent}:{med:(code:unknown)=>string;onSent:()=>void}){
 const {lang,say}=useSay();const {post,busy,toast,fail}=useIo();const {time,date}=useClock();
 const [tick,setTick]=useState(0);const read=useRead<Deliveries>("order-deliveries",tick);
 // The last answer stays on the page while the next one is read.
 const [shown,setShown]=useState<Deliveries|"failed"|null>(null);
 useEffect(()=>{if(read!==null)setShown(read);},[read]);
 useAutoRefresh(()=>setTick(n=>n+1));
 const missing=shown&&shown!=="failed"?[...(shown.items??[]),...(shown.quantityMissing??[])].map(r=>s(r.patientRef)):[];
 const names=usePatientNames(missing,missing.length);
 if(shown===null)return null;
 if(shown==="failed")return <Note tone="warn" icon={AlertTriangle}>{say("It could not be read whether a prescription is missing here. Trying again…","Impossible de savoir s’il manque une ordonnance ici. Nouvel essai en cours…")}</Note>;
 const items=Array.isArray(shown.items)?shown.items:[];
 const uncounted=Array.isArray(shown.quantityMissing)?shown.quantityMissing:[];
 const more=(shown.quantityMissingTotal??0)-uncounted.length;
 const link=linkState(shown,Date.now());
 if(!items.length&&!uncounted.length&&link==="working")return null;
 const again=(r:Row)=>void post("order-deliveries/"+s(r.deliveryId).toLowerCase()+"/send-again",{}).then(x=>{
  if(x.ok){toast(say("Sent again. The prescription appears in the queue when it is received.","Renvoyée. L’ordonnance apparaît dans la file dès sa réception."));onSent();}
  else fail(serverMessage(x.error,lang));
  setTick(n=>n+1);});
 return <>
  {link!=="working"&&<Note tone="danger" icon={AlertTriangle}>{link==="never"?say("No prescription has ever been fetched for the pharmacy: an empty list does not mean that nothing was prescribed.","Aucune ordonnance n’a jamais été cherchée pour la pharmacie : une liste vide ne veut pas dire que rien n’a été prescrit.")
   :link==="failed"?say(`The last check for new prescriptions failed. The last one that worked was on ${date(shown.lastCheckedAt)} at ${time(shown.lastCheckedAt)}.`,`La dernière recherche de nouvelles ordonnances a échoué. La dernière réussie date du ${date(shown.lastCheckedAt)} à ${time(shown.lastCheckedAt)}.`)
   :say(`No new prescription has been fetched since ${time(shown.lastCheckedAt)}.`,`Aucune nouvelle ordonnance n’a été cherchée depuis ${time(shown.lastCheckedAt)}.`)} {say("Ask the doctors by phone and tell the administrator.","Demandez aux médecins par téléphone et prévenez l’administrateur.")}</Note>}
  {items.length>0&&<Card title={say("Not received by the pharmacy","Non reçues par la pharmacie")}>
   <Table2 label={say("Not received by the pharmacy","Non reçues par la pharmacie")} head={[say("Sent","Envoyée"),say("Patient","Patient"),say("Prescription","Ordonnance"),say("Medicine","Médicament"),say("Reason","Motif"),""]}
    rows={items.map(r=>[date(r.occurredAt)+" "+time(r.occurredAt),nameOf(r,names),s(r.orderRef).slice(0,8).toUpperCase()||"—",s(r.productCode)?med(r.productCode):"—",
     (s(r.kind)==="STOP"?say("The doctor asked to stop a medicine. ","Le médecin a demandé l’arrêt d’un médicament. "):"")+handOffReason(r.reason,lang),
     r.canSendAgain===true?<B key="a" icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>again(r)}>{say("Send again","Renvoyer")}</B>:say("Tried again by itself","Nouvel essai automatique")])}/>
  </Card>}
  {uncounted.length>0&&<Card title={say("Quantity missing","Quantité manquante")}>
   <p>{say("These prescriptions say how to take the medicine but not how much to give. They are not in the queue and not charged. The doctor who prescribed writes the quantity; the prescription then appears by itself.","Ces ordonnances disent comment prendre le médicament mais pas combien en remettre. Elles ne sont ni dans la file ni facturées. Le médecin prescripteur écrit la quantité ; l’ordonnance apparaît ensuite toute seule.")}</p>
   <Table2 label={say("Quantity missing","Quantité manquante")} head={[say("Sent","Envoyée"),say("Patient","Patient"),say("Prescription","Ordonnance"),say("Medicine","Médicament"),say("Who fills it","Qui la complète")]}
    rows={uncounted.map(r=>[date(r.occurredAt)+" "+time(r.occurredAt),nameOf(r,names),s(r.orderRef).slice(0,8).toUpperCase()||"—",s(r.productCode)?med(r.productCode):"—",say("The prescribing doctor","Le médecin prescripteur")])}/>
   {more>0&&<p>{say(`${more} older ones are not shown here.`,`${more} plus anciennes ne sont pas affichées ici.`)}</p>}
  </Card>}
 </>;
}
