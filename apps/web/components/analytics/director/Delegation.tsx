/**
 * One page of the director's workspace (drawing 12). Delegation: who acts for the director, and from when to when.
 */
import {Check,Clock,Plus,Printer,X} from "lucide-react";
import {StandIns} from "../../hr/StandIns";
import {Btn,Card,DocTable,Empty,Head,NcTable,Pill,Table} from "../../dashboards/dw/dw";
import {Busy} from "../../statistics/ui";
import dirCss from "./director.module.css";
import {PAGE,type DRow,dmy,addDays,govPost} from "./shared";
import type {Director} from "./context";

export function delegationPage(w:Director){
 const {tr,L,role,dels,people,state,today,openFor,gov,F,personName,dialog,refusal,reread,doc,whoHint}=w;
 /* Said here because it is what the services do today: a delegation is a record, it changes no right of the person named. */
 const TRUTH=tr("This records who acts for you and for which days. With the acting director account they decide on these days what the director decides: purchases, stock to destroy, actions, complaints and budgets. Without that account it changes no right.",
  "Ceci enregistre qui vous remplace et pour quels jours. Avec le compte de directeur intérimaire, cette personne décide ces jours-là ce que le directeur décide : achats, stocks à détruire, actions, plaintes et budgets. Sans ce compte, aucun droit ne change.");
 const delCols=[tr("Person","Personne"),tr("From","Du"),tr("To","Au"),tr("State","État"),""];
 const delWord=(x:DRow)=>x.state==="ACTIVE"?tr("Active","Active"):x.state==="UPCOMING"?tr("Starts on ","Débute le ")+dmy(x.startsOn):x.state==="EXPIRED"?tr("Expired","Expirée"):tr("Ended","Terminée");
 /** What the service checks as well: nobody names themselves, the end is not before the start nor already over, and 366 days at most. */
 const name=()=>openFor({title:tr("Name an acting director","Désigner un intérimaire"),submit:tr("Save","Enregistrer"),intro:[whoHint,TRUTH].filter(Boolean).join(" "),
  run:v=>v.to<v.from?tr("The end is before the start.","La fin précède le début."):v.to<today?refusal("period_in_past")
   :v.to>addDays(v.from,365)?tr("At most 366 days.","366 jours au plus.")
   :gov("delegations",{delegateId:v.who,startsOn:v.from,endsOn:v.to,...(v.why.trim()?{reason:v.why.trim()}:{})}).then(e=>e?refusal(e):reread()),
  fields:[F("who",tr("Person","Personne"),"select",true,people instanceof Map?[...people].filter(([id])=>id!==state.staffId).map(([id,n])=>[id,n] as [string,string]):[]),
   {...F("from",tr("From","Du"),"date",true),value:today},{...F("to",tr("To","Au"),"date",true),min:today},
   {...F("why",tr("Reason (optional)","Motif (facultatif)"),"textarea"),len:500}]});
 /** The letter of the drawing: the decision as a sentence in both languages, and a line to sign. */
 const letter=(x:DRow)=>{const who=personName(x.delegateId),from=dmy(x.startsOn),to=dmy(x.endsOn);
  return doc(tr("Acting decision","Décision d’intérim"),<>
   <p lang="fr">{who+" assure l’intérim de la direction du "+from+" au "+to+"."}</p>
   <p lang="en">{who+" acts as director from "+from+" to "+to+"."}</p>
   <DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]}
    rows={[[tr("Acting director","Directeur par intérim"),who],[tr("From","Du"),from],[tr("To","Au"),to],
     ...(x.reason?[[tr("Reason","Motif"),String(x.reason)]]:[]),...(x.createdBy?[[tr("Named by","Désigné par"),personName(x.createdBy)]]:[]),[tr("State","État"),delWord(x)]]}/>
   <p>{"Directeur · Director"}</p><p>{tr("Signature and date: ","Signature et date : ")+"______________________________"}</p></>);};
 const open=(x:DRow)=>x.state==="ACTIVE"||x.state==="UPCOMING";
 return <>
  {/* As drawn: nobody else is named while an acting director is in place; "End now" comes first. */}
  <Head icon={PAGE.delegation.icon} title={PAGE.delegation[L]} sub={tr("Who decides while you are away. Recorded, dated and limited.","Qui décide en votre absence.")}>
   {role==="director"&&Array.isArray(dels)&&!dels.some(open)&&<Btn primary icon={Plus} label={tr("Name an acting director","Désigner un intérimaire")}
    onClick={name}/>}
  </Head>
  <p className="fnote">{TRUTH}</p>
  <div className="cx-card">{dels===null?<Busy/>:Array.isArray(dels)?(dels.length===0?<Empty>{tr("No delegation.","Aucune délégation.")}</Empty>
   :<Table cols={delCols}
    rows={dels.map(x=>({key:String(x.delegationId),
     cells:[<b key="p">{personName(x.delegateId)}</b>,<span key="f" className="tnum">{dmy(x.startsOn)}</span>,<span key="t" className="tnum">{dmy(x.endsOn)}</span>,
      <Pill key="s" tone={x.state==="ACTIVE"?"ok":"off"} icon={x.state==="ACTIVE"?Check:Clock}>{delWord(x)}</Pill>,
      <span key="a" className={dirCss.acts}>
       {open(x)&&role==="director"&&<Btn icon={X} label={tr("End now","Terminer")}
        onClick={()=>{
         void govPost("delegations/"+String(x.delegationId)+"/end",{expectedVersion:x.version}).then(e=>e?dialog(tr("End","Terminer"),<p className="note">{refusal(e)}</p>)
          :reread());}}/>}
       {/* Drawn row printout "Letter": the acting decision (DÉCISION D’INTÉRIM) naming the person and the dates, as the service recorded them. */}
       <Btn icon={Printer} label={tr("Letter","Lettre")}
        onClick={()=>letter(x)}/>
  </span>]}))}/>)
   :<NcTable cols={delCols} why={tr("The acting directors could not be read.","Les intérimaires n’ont pas pu être lus.")}/>}</div>
  {/* Staff changes and leave are decided in Human Resources, which keeps its own stand-in (V1571). */}
  {role==="director"&&<Card title={tr("Staff changes and leave","Changements de personnel et congés")} id="dr-stand-in"><StandIns locale={L==="fr"?"fr":"en"}/></Card>}</>;
}
