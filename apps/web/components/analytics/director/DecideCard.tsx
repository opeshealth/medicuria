"use client";
/**
 * The decision, on the page that shows the whole case: one press approves, one press refuses with the reason written beside it. No form opens over
 * the case and nothing is asked twice. An approval that moves money (a refund, the payroll, a supplier's bill) is the one exception: it is asked
 * once in front, with the amount, before it is sent. Used for a request of the approvals inbox and for a report that leaves the hospital.
 * The page gives it a `key` of its own for each case, so words typed for one case are never sent with another.
 */
import {ArrowRight,List,X,type LucideIcon} from "lucide-react";
import {useEffect,useRef,useState} from "react";
import {Btn,Card,Row,useTr} from "../../dashboards/dw/dw";
import {useConfirmDialog} from "../../dashboards/kit";

export type Case={
 /** What is decided, said again in the line that follows the decision. */
 title:string;
 /** The words of the approving button: an approval, or a second signature. */
 yes:{label:string;icon:LucideIcon;/** Said when this person cannot approve yet. */why?:string};
 canRefuse:boolean;
 /** Whether the owning service keeps the words of an approval; where it does not, the box is for a refusal only. */
 keepsNote:boolean;
 /** The person must say that no line of this payroll is their own pay. */
 askOwnPay:boolean;
 /** An approval that moves money: the question asked in front before it is sent, with what is paid and how much. Absent: one press. */
 confirm?:{title:string;message:string};
 /** The longest note the owning service takes, when it is shorter than usual. */ noteMax?:number;
 /** The version that was read: a decision on a newer one is another command. */
 version:unknown;
 /** Sends the decision; answers the refusal in words, or nothing when it is saved. */
 send:(approve:boolean,note:string,notMyPay:boolean,key:string)=>Promise<string|void>};

export function DecideCard({open,next,back}:{/** The case while it waits for this person; null otherwise. */open:Case|null;
 /** Opens the next case that waits; absent when none does. */next?:()=>void;back:()=>void}){
 const tr=useTr();
 const [note,setNote]=useState(""),[own,setOwn]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false),[said,setSaid]=useState("");
 const field=useRef<HTMLTextAreaElement>(null),result=useRef<HTMLParagraphElement>(null);
 const {ask,dialog}=useConfirmDialog(tr("en","fr")==="fr"?"fr":"en");
 /** One command id for each decision with its words: pressing again after a lost reply is the same command, never a second one. */
 const ids=useRef(new Map<string,string>());
 // The pressed button is gone after the decision: the keyboard and the screen reader go on at the line that says what happened.
 useEffect(()=>{if(said)result.current?.focus();},[said]);
 if(said)return <Card title={tr("Decision","Décision")} id="dc-card">
  <p ref={result} tabIndex={-1} role="status"><b>{said}</b></p>
  <Row>{next&&<Btn primary icon={ArrowRight} label={tr("Next approval","Approbation suivante")} onClick={next}/>}
   <Btn icon={List} label={tr("Back to the list","Revenir à la liste")} onClick={back}/></Row></Card>;
 if(!open)return null;
 const c=open,words=c.canRefuse||c.keepsNote;
 const decide=async(approve:boolean)=>{
  if(busy)return;
  const text=note.trim();
  if(!approve&&!text){setError(tr("Write the reason of the refusal first.","Écrivez d’abord le motif du refus."));field.current?.focus();return;}
  // Money leaves the hospital with this approval: asked once, in front, and "Cancel" sends nothing. A payroll whose box is not ticked yet is
  // refused by the page first (send says why): the question comes only when the approval can go.
  if(approve&&c.confirm&&!(c.askOwnPay&&!own)){setBusy(true);const sure=await ask({title:c.confirm.title,message:c.confirm.message,confirmLabel:c.yes.label,tone:"primary"});setBusy(false);if(!sure)return;}
  const which=JSON.stringify([approve,text,own,c.version??null]);
  const id=ids.current.get(which)??crypto.randomUUID();ids.current.set(which,id);
  setBusy(true);setError("");
  const bad=await c.send(approve,text,own,id);
  setBusy(false);
  if(bad){setError(bad);return;}
  setSaid((approve?c.yes.label+tr(": saved. "," : enregistré. "):tr("Refused. ","Refusé. "))+c.title);
 };
 return <Card title={tr("Your decision","Votre décision")} id="dc-card">
  <div className="cx-form">
   {c.askOwnPay&&<label className="chk"><input id="dc-own" type="checkbox" checked={own} disabled={busy} onChange={e=>setOwn(e.target.checked)}/> {tr("None of these lines is my pay","Aucune de ces lignes n’est ma paie")}</label>}
   {words&&<label htmlFor="dc-note"><span>{!c.keepsNote?tr("Reason, if you refuse","Motif, en cas de refus")
     :c.canRefuse?tr("Note, or the reason if you refuse","Note, ou motif en cas de refus"):tr("Note (optional)","Note (facultatif)")}</span>
    <textarea id="dc-note" ref={field} rows={2} maxLength={c.noteMax??500} value={note} disabled={busy} aria-describedby="dc-error" onChange={e=>{setNote(e.target.value);setError("");}}/></label>}
   <p id="dc-error" role="alert">{error}</p>
   <Row><Btn primary icon={c.yes.icon} label={c.yes.label} why={c.yes.why} disabled={busy} onClick={()=>void decide(true)}/>
    {c.canRefuse&&<Btn icon={X} label={tr("Refuse","Refuser")} disabled={busy} onClick={()=>void decide(false)}/>}</Row>
  </div>{dialog}</Card>;
}
