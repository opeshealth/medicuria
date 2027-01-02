/**
 * One page of the director's workspace (drawing 12). Delegation: who acts for the director, from when to when, and for which decisions.
 * The form and the list are the ones of the control panel (components/hr/StandIns.tsx): one naming reaches every service.
 */
import {StandIns,type Letter} from "../../hr/StandIns";
import {DocTable,Head} from "../../dashboards/dw/dw";
import {PAGE} from "./shared";
import type {Director} from "./context";

export function delegationPage(w:Director){
 const {tr,L,doc,reread}=w;
 /** The letter of the drawing (DÉCISION D’INTÉRIM): the decision as a sentence in both languages, and a line to sign. */
 const letter=(x:Letter)=>{doc(tr("Acting decision","Décision d’intérim"),<>
   <p lang="fr">{x.who+" assure l’intérim de la direction du "+x.from+" au "+x.to+"."}</p>
   <p lang="en">{x.who+" acts as director from "+x.from+" to "+x.to+"."}</p>
   <DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]}
    rows={[[tr("Acting director","Directeur par intérim"),x.who],[tr("From","Du"),x.from],[tr("To","Au"),x.to],[tr("Decides","Décide"),x.what],
     ...(x.reason?[[tr("Reason","Motif"),x.reason]]:[]),...(x.by?[[tr("Named by","Désigné par"),x.by]]:[]),[tr("State","État"),x.state]]}/>
   <p>{"Directeur · Director"}</p><p>{tr("Signature and date: ","Signature et date : ")+"______________________________"}</p></>);};
 return <>
  <Head icon={PAGE.delegation.icon} title={PAGE.delegation[L]} sub={tr("Who decides while you are away. Recorded, dated and limited.","Qui décide en votre absence.")}/>
  <StandIns locale={L==="fr"?"fr":"en"} letter={letter} onSaved={reread}/></>;
}
