"use client";
/**
 * Medicines that departments received or sent back (GET department-supplies). The stock of the pharmacy follows by itself where the medicine, its unit and
 * enough stock are certain; the others stand here until the pharmacist names the batches and a second person agrees. Nothing is shown on a day when nothing
 * waits. A list that cannot be read is said, never taken for "nothing waits".
 */
import {AlertTriangle,CheckCheck,Info,PackageMinus,Plus,Send,Trash2,Users,X} from "lucide-react";
import {useEffect,useState} from "react";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {stateLabel} from "../../../lib/clinical/server-message";
import {secondPersonWords} from "../../../lib/pharmacy/second-person";
import {useSecondPerson} from "../use-second-person";
import {useClock} from "./data";
import {refusalWords} from "./dispense";
import {B,Bar,Card,Field,Note,Ok,Table2,isId,qty,s,useDrawer,useIo,useRead,useSay,type Lang,type Row} from "./kit";

type Supplies={waiting:Row[];settled?:Row[];quarantinePlaces:string[]};
type Med=(code:unknown)=>string;
/** Why a line waits. */
const WHY:Record<string,[string,string]>={
 NEW:["Just received","Vient d’arriver"],
 LIST_UNREAD:["The medicines list could not be read. It is tried again by itself.","La liste des médicaments n’a pas pu être lue. Nouvel essai automatique."],
 MEDICINE_UNKNOWN:["The medicine is not known in the pharmacy’s stock","Le médicament n’est pas connu dans le stock de la pharmacie"],
 UNIT_UNCLEAR:["The department counts in another unit than the pharmacy","Le service compte dans une autre unité que la pharmacie"],
 NOT_ENOUGH:["The pharmacy’s stock shows less than the department received","Le stock de la pharmacie indique moins que ce que le service a reçu"],
 CONTROLLED:["Controlled medicine: two people settle it","Médicament contrôlé : deux personnes le règlent"],
 BATCH_NOT_KNOWN:["It is not known which batch came back","On ne sait pas quel lot est revenu"],
 TO_COUNT:["Count what came back","Comptez ce qui est revenu"]};
const REFUSED:Record<string,[string,string]>={
 more_than_department_said:["This is more than the department wrote.","C’est plus que ce que le service a écrit."],
 reason_required:["Write a note of at least 5 letters.","Écrivez une note d’au moins 5 lettres."],
 not_from_quarantine:["Nothing is given from a quarantine place. Choose another place.","Rien n’est donné depuis un endroit de quarantaine. Choisissez un autre endroit."],
 quarantine_place_required:["This medicine comes back to a quarantine place only.","Ce médicament ne revient que dans un endroit de quarantaine."],
 batch_of_another_medicine:["This batch is another medicine than the one the department wrote. Choose a batch of the same medicine.","Ce lot est un autre médicament que celui écrit par le service. Choisissez un lot du même médicament."],
 insufficient_unreserved_stock:["There is not enough free stock of this batch in this place.","Il n’y a pas assez de stock libre de ce lot à cet endroit."],
 approver_must_be_independent:["Another person has to agree.","Une autre personne doit donner son accord."],
 invalid_transition:["Somebody else has just dealt with this line.","Quelqu’un d’autre vient de traiter cette ligne."]};
const refusal=(e:string,lang:Lang)=>REFUSED[e]?.[lang==="fr"?1:0]??refusalWords(e,lang);
const nameOfMedicine=(r:Row,med:Med)=>s(r.productCode)?med(r.productCode):s(r.medicineName);
const amount=(r:Row)=>qty(r.quantity)+(s(r.unit)?" "+s(r.unit):"");

/** The lines that wait, above the stock. `settled` shows the latest settled ones instead (tab Movements). */
export function DepartmentSupplies({stock,med,record,approve,who,settled,onSettled}:{stock:Row[]|null;med:Med;record:boolean;approve:boolean;who:(id:unknown)=>string;settled?:boolean;onSettled?:()=>void}){
 const {lang,say}=useSay();const {toast}=useIo();const {date,time}=useClock();const drawer=useDrawer();const two=useSecondPerson();
 const [tick,setTick]=useState(0);const answer=useRead<Supplies>("department-supplies",tick);
 // The last list stays while the next one is read: the pharmacist may be writing in the drawer.
 const [read,setRead]=useState<Supplies|"failed"|null>(null);
 useEffect(()=>{if(answer!==null)setRead(now=>answer==="failed"&&now!==null?now:answer);},[answer]);
 useAutoRefresh(()=>setTick(n=>n+1));
 if(read===null)return null;
 if(read==="failed")return settled?null:<Note tone="warn" icon={AlertTriangle}>{say("It could not be read whether a medicine given to a department still has to be settled. Trying again…","Impossible de savoir si un médicament donné à un service reste à régler. Nouvel essai en cours…")}</Note>;
 const done=(m:string)=>{drawer.close();toast(m);setTick(n=>n+1);onSettled?.();};
 const kind=(r:Row)=>s(r.kind)==="RETURN"?say("Sent back","Renvoyé"):say("Received","Reçu");
 if(settled){
  const rows=read.settled??[];
  return <Card title={say("Received and sent back by departments","Reçus et renvoyés par les services")}>{rows.length===0?<p>{say("Nothing yet.","Rien pour l’instant.")}</p>:
   <Table2 label={say("Received and sent back by departments","Reçus et renvoyés par les services")} head={[say("Date","Date"),say("Department","Service"),say("Medicine","Médicament"),say("Department wrote","Écrit par le service"),say("Stock changed by","Stock modifié de"),say("Settled by","Réglé par")]}
    rows={rows.map(r=>[date(r.occurredAt)+" "+time(r.occurredAt),stateLabel(r.unitCode,lang)+" · "+kind(r),nameOfMedicine(r,med),amount(r),(s(r.kind)==="RETURN"?"+ ":"− ")+qty(r.settledQuantity)+(s(r.note)?" · "+s(r.note):""),r.automatic===true?say("By itself","Automatiquement"):who(r.settledBy)])}/>}</Card>;
 }
 const rows=Array.isArray(read.waiting)?read.waiting:[];
 if(!rows.length)return <>{drawer.node}</>;
 const title=say("To be settled: medicines of the departments","À régler : médicaments des services");
 const open=(r:Row)=>drawer.open({title:nameOfMedicine(r,med),body:s(r.state)==="PROPOSED"
  ?<DecideForm r={r} stock={stock} med={med} by={who(r.proposedBy)} done={done}/>
  :<SettleForm r={r} stock={stock} med={med} quarantine={read.quarantinePlaces} done={()=>done(secondPersonWords(two.stock,say("Proposed, waiting for a second person","Proposé, en attente d’une seconde personne"),"said",lang))}/>});
 return <Card title={title}>
  <p>{say("The departments have these medicines already. The stock of the pharmacy does not show it yet.","Les services ont déjà ces médicaments. Le stock de la pharmacie ne le montre pas encore.")}</p>
  <Table2 label={title} head={[say("Date","Date"),say("Department","Service"),say("Medicine","Médicament"),say("Quantity","Quantité"),say("Why it waits","Pourquoi cela attend"),""]}
   rows={rows.map(r=>[date(r.occurredAt)+" "+time(r.occurredAt),stateLabel(r.unitCode,lang)+" · "+kind(r),nameOfMedicine(r,med),amount(r),
    s(r.state)==="PROPOSED"?say("Waiting for a second person. Proposed by ","En attente d’une seconde personne. Proposé par ")+who(r.proposedBy):WHY[s(r.waitReason)]?.[lang==="fr"?1:0]??"—",
    s(r.state)==="PROPOSED"?approve?<B key="d" icon={CheckCheck} onClick={()=>open(r)}>{say("Decide","Décider")}</B>:"":record?<B key="s" icon={PackageMinus} onClick={()=>open(r)}>{say("Settle","Régler")}</B>:""])}/>
  {drawer.node}</Card>;
}

type Draft={key:number;batch:string;place:string;quantity:string};
/** The pharmacist says from which batches it was given, or which batches came back. */
function SettleForm({r,stock,med,quarantine,done}:{r:Row;stock:Row[]|null;med:Med;quarantine:string[];done:()=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const two=useSecondPerson();const back=s(r.kind)==="RETURN",first=quarantine[0]??"QUARANTINE";
 const [lines,setLines]=useState<Draft[]>([{key:1,batch:"",place:back?first:"",quantity:qty(r.quantity)}]),[note,setNote]=useState(""),[err,setErr]=useState("");
 const all=(stock??[]).filter(x=>isId(x.batchId)),free=all.filter(x=>Number(s(x.available))>0&&!quarantine.includes(s(x.locationCode)));
 const own=(list:Row[])=>{const same=list.filter(x=>nameOfMedicine(x,med)===nameOfMedicine(r,med)||s(x.productCode)===s(r.productCode));return same.length?same:list;};
 const batches=back?[...new Map(own(all).map(x=>[s(x.batchId).toLowerCase(),x])).values()]:own(free);
 const places=[...new Set([...quarantine,...(s(r.returnTo)==="COUNT"?all.map(x=>s(x.locationCode)).filter(Boolean):[])])];
 const set=(key:number,change:Partial<Draft>)=>{setErr("");setLines(l=>l.map(x=>x.key===key?{...x,...change}:x));};
 const valueOf=(x:Row)=>back?s(x.batchId).toLowerCase():s(x.batchId).toLowerCase()+"|"+s(x.locationCode);
 const go=()=>{
  const used=lines.filter(l=>l.batch);
  if(used.some(l=>!/^\d+(?:\.\d{1,4})?$/.test(l.quantity)||Number(l.quantity)<=0||back&&!l.place))return setErr(say("Each line needs a batch, a place and a quantity above 0.","Chaque ligne a besoin d’un lot, d’un endroit et d’une quantité supérieure à 0."));
  const total=used.reduce((n,l)=>n+Number(l.quantity),0),said=Number(s(r.quantity));
  if(total>said+1e-9)return setErr(refusal("more_than_department_said",lang));
  if(total<said-1e-9&&note.trim().length<5)return setErr(say(`Only ${qty(total)} of ${qty(said)} is explained by batches. Write why, in at least 5 letters.`,`Seulement ${qty(total)} sur ${qty(said)} sont expliqués par des lots. Écrivez pourquoi, en au moins 5 lettres.`));
  void post("department-supplies/"+s(r.supplyId).toLowerCase()+"/proposal",{lines:used.map(l=>{const [batchId,place]=l.batch.split("|");return {batchId,locationCode:back?l.place:place,quantity:l.quantity};}),note:note.trim()||null})
   .then(x=>x.ok?done():setErr(refusal(x.error,lang)));
 };
 return <><p><b>{stateLabel(r.unitCode,lang)}</b> · {back?say("sent back ","a renvoyé "):say("received ","a reçu ")}{amount(r)}{s(r.reference)?" · "+s(r.reference):""}</p>
  {lines.map((l,i)=><div key={l.key}>
   <Field label={(back?say("Batch that came back","Lot revenu"):say("Batch and place it was taken from","Lot et endroit d’où il a été pris"))+(lines.length>1?" "+(i+1):"")}><select value={l.batch} onChange={e=>set(l.key,{batch:e.target.value})}><option value="">{say("Choose…","Choisir…")}</option>
    {batches.map(x=><option key={valueOf(x)} value={valueOf(x)}>{med(x.productCode)} · {s(x.batchNo)}{back?"":" · "+stateLabel(x.locationCode,lang)+" · "+qty(x.available)+" "+s(x.unit)}</option>)}</select></Field>
   {back&&<Field label={say("Put away in","Rangé dans")}><select value={l.place} onChange={e=>set(l.key,{place:e.target.value})}>{places.map(p=><option key={p} value={p}>{stateLabel(p,lang)}</option>)}</select></Field>}
   <Field label={say("Quantity, in the unit of the batch","Quantité, dans l’unité du lot")}><input inputMode="decimal" value={l.quantity} onChange={e=>set(l.key,{quantity:e.target.value.trim().replace(",",".")})}/></Field>
   {lines.length>1&&<Bar><B icon={Trash2} onClick={()=>setLines(x=>x.filter(y=>y.key!==l.key))}>{say("Take this line away","Retirer cette ligne")}</B></Bar>}
  </div>)}
  {lines.length<50&&<Bar><B icon={Plus} onClick={()=>setLines(x=>[...x,{key:Math.max(...x.map(y=>y.key))+1,batch:"",place:back?first:"",quantity:""}])}>{say("Another batch","Un autre lot")}</B></Bar>}
  <Field label={say("Note (needed when a quantity is missing)","Note (obligatoire s’il manque une quantité)")}><textarea rows={2} maxLength={400} value={note} onChange={e=>{setNote(e.target.value);setErr("");}}/></Field>
  <Note icon={s(r.waitReason)==="CONTROLLED"?Users:Info}>{s(r.waitReason)==="CONTROLLED"?say("A controlled medicine always needs a second person, whom the register names as the one who approved.","Un médicament contrôlé exige toujours une seconde personne, inscrite au registre comme celle qui a approuvé."):secondPersonWords(two.stock,say("The stock changes only after another person agrees.","Le stock ne change qu’après l’accord d’une autre personne."),"note",lang)}</Note>
  <Ok err={err} icon={Send} off={busy&&say("Working…","En cours…")} onClick={go}>{say("Propose","Proposer")}</Ok></>;
}
/** Another person agrees, and the stock changes; or refuses, and the line waits again. */
function DecideForm({r,stock,med,by,done}:{r:Row;stock:Row[]|null;med:Med;by:string;done:(m:string)=>void}){
 const {lang,say}=useSay();const {post,busy}=useIo();const [note,setNote]=useState(""),[err,setErr]=useState("");
 const off=busy&&say("Working…","En cours…"),lines=Array.isArray(r.proposal)?r.proposal as Row[]:[];
 const batch=(id:unknown)=>{const b=(stock??[]).find(x=>s(x.batchId).toLowerCase()===s(id).toLowerCase());return b?med(b.productCode)+" · "+s(b.batchNo):s(id).slice(0,8).toUpperCase();};
 const decide=(approve:boolean)=>{
  if(!approve&&note.trim().length<3)return setErr(say("Write the reason (at least 3 letters).","Écrivez le motif (au moins 3 lettres)."));
  void post("department-supplies/"+s(r.supplyId).toLowerCase()+"/decision",{approve,note:note.trim()||null}).then(x=>x.ok?done(approve?say("Settled. The stock has changed.","Réglé. Le stock a changé."):say("Refused. The line waits again.","Refusé. La ligne attend de nouveau.")):setErr(refusal(x.error,lang)));
 };
 return <><p><b>{stateLabel(r.unitCode,lang)}</b> · {s(r.kind)==="RETURN"?say("sent back ","a renvoyé "):say("received ","a reçu ")}{amount(r)}<br/><small>{say("Proposed by ","Proposé par ")}{by}</small></p>
  {lines.length===0?<Note tone="warn" icon={AlertTriangle}>{say("No batch is named: the stock will not change.","Aucun lot n’est nommé : le stock ne changera pas.")}</Note>:<ul>{lines.map((l,i)=><li key={i}>{batch(l.batchId)} · {stateLabel(l.locationCode,lang)} · {s(r.kind)==="RETURN"?"+ ":"− "}{qty(l.quantity)}</li>)}</ul>}
  {s(r.note)&&<p>{s(r.note)}</p>}
  <Field label={say("Note (needed to refuse)","Note (obligatoire pour refuser)")}><textarea rows={2} maxLength={400} value={note} onChange={e=>{setNote(e.target.value);setErr("");}}/></Field>
  <Ok err={err} icon={CheckCheck} off={off} onClick={()=>decide(true)}>{say("Agree","Donner son accord")}</Ok>
  <Bar><B icon={X} off={off} onClick={()=>decide(false)}>{say("Refuse","Refuser")}</B></Bar></>;
}
