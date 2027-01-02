"use client";
/**
 * The mark "sold without a prescription" of one medicine, in the drawer of Drug Information (owner, 2 January 2027). The pharmacy service decides who
 * marks (setting m13.counterSale.markers), refuses a controlled medicine whatever anybody asks, and says whether a second person has to agree.
 */
import {useState} from "react";
import {Check,Info,Lock,ShoppingBasket,Undo2,X} from "lucide-react";
import {saleError} from "../../counter-sales/counter-sale-words";
import {refusalDetails} from "../../../lib/pharmacy/counter-sale";
import {sendSave} from "../../../lib/answer-lost";
import {uuidV4} from "../../../lib/uuid";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {colleague,useStaffNames} from "../../notes/use-staff-names";
import {B,Bar,Field,Line,Note,Ok,css,isId,s,useRead,useSay,type Row} from "./kit";

/** May this person mark medicines? Read once for the page; a refusal or an outage answers no and the button stays away. */
export function useMayMark():boolean{
 const read=useRead<Row>("counter-sales/medicines");
 return !!read&&read!=="failed"&&read.mayMark===true;
}
/** What the service says about one medicine: its own entry, never another one whose name holds the same letters. */
const entryOf=(read:Row,id:string)=>(Array.isArray(read.items)?read.items as Row[]:[]).find(x=>[s(x.productCode),s(x.code)].some(c=>c.toUpperCase()===id.toUpperCase()));

export function CounterSaleMark({id,name,done}:{id:string;name:string;done:(message:string)=>void}){
 const {lang,say}=useSay();const staff=useStaffNames();useFacilityProfile();
 const read=useRead<Row>("counter-sales/medicines?"+new URLSearchParams({q:id,all:"true"}).toString());
 const [why,setWhy]=useState(""),[err,setErr]=useState(""),[busy,setBusy]=useState(false);
 if(read===null)return <p className={css.g} role="status">{say("Loading pharmacy records…","Chargement des dossiers de la pharmacie…")}</p>;
 if(read==="failed")return <p className={css.g} role="alert">{say("The marks could not be read. Close and open again to retry.","Les désignations n’ont pas pu être lues. Fermez et rouvrez pour réessayer.")}</p>;
 const m=entryOf(read,id);
 if(!m)return <Note icon={Info}>{say("This medicine is not on the hospital’s approved list, so it cannot be sold without a prescription.","Ce médicament n’est pas dans la liste approuvée de l’hôpital : il ne peut pas être vendu sans ordonnance.")}</Note>;
 if(m.controlled===true)return <Note tone="warn" icon={Lock}>{saleError("counter_sale_controlled",lang,name)}</Note>;
 const sold=m.sold===true,waiting=m.waiting&&typeof m.waiting==="object"?m.waiting as Row:null,two=read.secondPersonForMark===true&&!sold;
 const send=async(route:string,body:Record<string,unknown>,said:(answer:Row)=>string)=>{
  setErr("");setBusy(true);
  const r=await sendSave<Row>("pharmacy","/api/pharmacy/proxy/"+route,{body,key:uuidV4()});
  setBusy(false);
  if(r.ok)done(said(r.data));else{const [,n=""]=refusalDetails(r.said);setErr(saleError(r.code,lang,name,n));}
 };
 const reason=why.trim(),short=()=>{if(reason.length>=3)return false;setErr(say("Write the reason, in at least 3 characters.","Écrivez le motif, en 3 caractères au moins."));return true;};
 const state=<Line><span>{say("Sold without a prescription","Vendu sans ordonnance")}</span><b>{sold?say("Yes","Oui"):say("No","Non")}</b></Line>;
 const reasonBox=(label:string)=><Field label={label}><textarea rows={3} maxLength={300} value={why} disabled={busy} onChange={e=>{setWhy(e.target.value);setErr("");}}/></Field>;
 const markId=s(waiting?.markId);
 if(waiting&&isId(markId)){
  const own=waiting.own===true,decide=(approve:boolean)=>void send("counter-sales/marks/"+markId+"/decision",{approve,note:reason||null},()=>approve?say("Agreed. The medicine is sold without a prescription.","Accepté. Le médicament est vendu sans ordonnance."):own?say("Taken back.","Demande retirée."):say("Refused.","Refusé."));
  return <>{state}
   <Note tone="warn" icon={Info}>{own?say("You asked for this mark. Another person agrees.","Vous avez demandé cette désignation. Une autre personne l’accepte."):say("This mark waits for a second person.","Cette désignation attend une seconde personne.")}</Note>
   <Line><span>{say("Asked by","Demandé par")}</span><span>{colleague(staff,s(waiting.askedBy))?.displayName??"—"} · {showTime(s(waiting.askedAt))}</span></Line>
   <Line><span>{say("Reason","Motif")}</span><span>{s(waiting.reason)||"—"}</span></Line>
   {!own&&reasonBox(say("Note (needed to refuse)","Note (obligatoire pour refuser)"))}
   {err&&<div className={css.err} role="alert">{err}</div>}
   <Bar>{!own&&<B icon={Check} primary off={busy&&say("Working…","En cours…")} onClick={()=>decide(true)}>{say("Agree","Accepter")}</B>}
    <B icon={own?Undo2:X} off={busy&&say("Working…","En cours…")} onClick={()=>{if(own||!short())decide(false);}}>{own?say("Take back","Retirer la demande"):say("Refuse","Refuser")}</B></Bar></>;
 }
 return <>{state}
  {!sold&&<Note icon={Info}>{two?say("Another person agrees before it is sold at the counter.","Une autre personne accepte avant la vente au comptoir."):say("It can then be sold at once under Counter sale.","Il peut alors être vendu aussitôt dans Vente au comptoir.")}</Note>}
  {reasonBox(say("Reason *","Motif *"))}
  <Ok err={err} icon={sold?Undo2:ShoppingBasket} off={busy&&say("Working…","En cours…")} onClick={()=>{if(short())return;void send("counter-sales/medicines/"+encodeURIComponent(s(m.productCode))+"/mark",{sold:!sold,reason},a=>
   s(a.state)==="WAITING"?say("Sent. Another person agrees.","Envoyé. Une autre personne accepte."):sold?say("No longer sold without a prescription.","N’est plus vendu sans ordonnance."):say("Sold without a prescription from now on.","Vendu sans ordonnance désormais."));}}>
   {sold?say("Stop selling it without a prescription","Ne plus le vendre sans ordonnance"):say("Mark as sold without a prescription","Désigner comme vendu sans ordonnance")}</Ok></>;
}
