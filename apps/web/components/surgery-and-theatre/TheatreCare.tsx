"use client";
/**
 * What theatre already did for a patient, for the ward (contracts/openapi/medicuria-m14-ward-links-v1.json).
 *  - TheatreCareView: the medicines already given and the orders after the operation. Shown above the confirmation tick when the ward accepts
 *    the patient, so nobody gives a medicine twice.
 *  - WardTheatreCard: the same on the inpatient record, for as long as the stay lasts, with the ward's drawn "Before theatre" form while the
 *    operation is still to come. Nothing is filled in for the nurse; the service checks every right and the state of the case.
 */
import {ClipboardCheck,Scissors} from "lucide-react";
import {useState} from "react";
import {facilityInstant,showTime} from "../../lib/facility-profile";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {stateLabel} from "../../lib/clinical/server-message";
import {uuid} from "../../lib/clinical-bff";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {Card,Empty,Line,Table} from "../drawn-work/DrawnWork";
import {FormDialog,Kv,pick,type L} from "../drawn-work/DrawnKit";
import {cssdError,newCommand,post,useCssd} from "./cssd-data";
import {NotPrescribedYet,routeWord} from "./PeriopCards";

type Given={entryId:string;kind:string;name:string;dose:string;route:string;givenAt:string;givenBy:string};
type PostOp={procedureDone:string|null;bloodLossMl:number|null;orders:string|null;recordedBy:string|null;recordedAt:string|null};
type Prep={recordedAt:string;recordedBy:string;lastFoodAt:string;lastDrinkAt:string};
type Handed={situation:string;background:string;assessment:string;recommendation:string;submittedAt:string;acceptedAt:string|null};
type TheatreCase={caseId:string;state:string;procedureCode:string;procedureEn:string|null;procedureFr:string|null;scheduledStart:string|null;medications:Given[];postOp:PostOp|null;preparation:Prep|null;handover:Handed|null};

/** medications undefined means the service did not send the list: that is said, and never shown as "nothing given". */
export function TheatreCareView({medications,postOp,lang}:{medications:unknown;postOp:unknown;lang:L}){
 const staff=useStaffNames();
 const given=Array.isArray(medications)?medications as Given[]:null;
 const orders=postOp&&typeof postOp==="object"?postOp as PostOp:null;
 const title=pick(lang,"Medicines already given in theatre and recovery","Médicaments déjà donnés au bloc et au réveil");
 return <div data-theatre-care="">
  <h3>{title}</h3>
  {given===null?<div role="alert"><Line>{pick(lang,"The list of medicines given in theatre could not be read. Ask the theatre team before you give a medicine.","La liste des médicaments donnés au bloc n’a pas pu être lue. Demandez à l’équipe du bloc avant de donner un médicament.")}</Line></div>
   :given.length===0?<Empty icon={false}>{pick(lang,"No medicine or fluid was recorded in theatre.","Aucun médicament ni soluté n’a été noté au bloc.")}</Empty>
   :<Table caption={title} cols={[pick(lang,"Time","Heure"),pick(lang,"Medicine or fluid","Médicament ou soluté"),pick(lang,"Dose and route","Dose et voie"),pick(lang,"Given by","Donné par")]}
     rows={given.map(m=>({key:m.entryId,cells:[showTime(m.givenAt),<b key="n">{m.name}</b>,m.dose+" · "+routeWord(lang,m.route),staffName(staff,m.givenBy,lang)]}))}/>}
  <h3>{pick(lang,"Orders after the operation","Consignes après l’opération")}</h3>
  {orders?<Kv rows={[[pick(lang,"Orders","Consignes"),orders.orders||"—"],[pick(lang,"Procedure done","Acte réalisé"),orders.procedureDone||"—"],
    [pick(lang,"Blood loss (mL)","Pertes sanguines (mL)"),orders.bloodLossMl==null?"—":String(orders.bloodLossMl)],
    [pick(lang,"Written","Écrit"),(orders.recordedAt?showTime(orders.recordedAt):"—")+" · "+staffName(staff,orders.recordedBy,lang)]]}/>
   :<Empty icon={false}>{pick(lang,"No order after the operation was written.","Aucune consigne après l’opération n’a été écrite.")}</Empty>}
  {orders?.orders?.trim()?<NotPrescribedYet lang={lang}/>:null}
 </div>;
}

const TICKS:[string,string,string][]=[["nameBand","Name band on","Bracelet d’identité posé"],["consentSigned","Consent signed","Consentement signé"],["siteMarked","Site marked","Site marqué"],
 ["allergiesWritten","Allergies written","Allergies notées"],["jewelleryRemoved","Jewellery and dentures removed","Bijoux et prothèses retirés"],["vitalsTaken","Vital signs taken","Constantes prises"]];
const refusal=(l:L,code:string)=>code==="m14_ward_prep_not_complete"?pick(l,"Not ready: every line must be ticked.","Pas prêt : chaque ligne doit être cochée.")
 :code==="m14_ward_prep_wrong_case_state"?pick(l,"The operation has started or is finished: this form is closed.","L’opération a commencé ou est terminée : ce formulaire est fermé.")
 :code==="invalid_last_food"||code==="invalid_last_drink"?pick(l,"Check the time of the last food and drink. It cannot be in the future.","Vérifiez l’heure du dernier repas et de la dernière boisson. Elle ne peut pas être dans le futur."):cssdError(l,code);

/** quietWhenEmpty: on the Summary tab a patient without an operation has no card. A read that fails is always said. */
export function WardTheatreCard({patientId,lang,quietWhenEmpty=false}:{patientId:string;lang:L;quietWhenEmpty?:boolean}){
 const mayRead=useMayRead("theatre"),mayPrepare=useMayRead("theatreIncoming");
 const list=useCssd<{items:TheatreCase[]}>(mayRead&&uuid.test(patientId)?"patients/"+encodeURIComponent(patientId.toLowerCase())+"/cases":null);
 const [form,setForm]=useState<{caseId:string;command:string}|null>(null);
 if(!mayRead||list.phase==="denied"||list.phase==="dark")return null;
 const items=list.data?.items??[];
 if(list.phase==="loading"||(list.phase==="ready"&&items.length===0&&quietWhenEmpty))return null;
 const title=pick(lang,"Theatre","Bloc opératoire");
 return <Card id="rec-theatre" icon={Scissors} title={title}>
  {list.phase!=="ready"?<div role="alert"><Line>{pick(lang,"The theatre record could not be read. Ask the theatre team what was given before you give a medicine.","Le dossier du bloc n’a pas pu être lu. Demandez à l’équipe du bloc ce qui a été donné avant de donner un médicament.")}</Line></div>
   :items.length===0?<Empty>{pick(lang,"No operation for this patient.","Aucune opération pour ce patient.")}</Empty>
   :items.map(c=>{const before=["PROPOSED","BOOKED","PRE_OP_VERIFIED"].includes(c.state);
    return <section key={c.caseId} aria-label={(lang==="fr"?c.procedureFr:c.procedureEn)??c.procedureCode}>
     <p><b>{(lang==="fr"?c.procedureFr:c.procedureEn)??c.procedureCode}</b> · {stateLabel(c.state,lang)}{c.scheduledStart?" · "+showTime(c.scheduledStart):""}</p>
     {before?<>
       <p className="fnote">{c.preparation?pick(lang,"Before theatre recorded ","Avant le bloc, noté ")+showTime(c.preparation.recordedAt)+" · "+pick(lang,"last food ","dernier repas ")+showTime(c.preparation.lastFoodAt)+" · "+pick(lang,"last drink ","dernière boisson ")+showTime(c.preparation.lastDrinkAt)
        :pick(lang,"The Before theatre form is not filled in yet.","Le formulaire Avant le bloc n’est pas encore rempli.")}</p>
       {mayPrepare&&<div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>setForm({caseId:c.caseId,command:newCommand()})}><ClipboardCheck aria-hidden="true"/><span>{pick(lang,"Before theatre","Avant le bloc")}</span></button></div>}</>
      :<><TheatreCareView medications={c.medications} postOp={c.postOp} lang={lang}/>
       {c.handover&&<Kv rows={[[pick(lang,"Situation","Situation"),c.handover.situation],[pick(lang,"Background","Contexte"),c.handover.background],[pick(lang,"Assessment","Évaluation"),c.handover.assessment],[pick(lang,"Recommendation","Recommandation"),c.handover.recommendation]]}/>}</>}
    </section>;})}
  {form&&<FormDialog title={pick(lang,"Before theatre","Avant le bloc")} ok={pick(lang,"Ready for theatre","Prêt pour le bloc")} close={pick(lang,"Close","Fermer")} lang={lang} onClose={()=>setForm(null)}
   fields={[...TICKS.map(([name,en,fr])=>({name,label:pick(lang,en,fr),type:"checkbox" as const})),
    {name:"foodDay",label:pick(lang,"Last food: day","Dernier repas : jour"),type:"date",required:true},{name:"foodTime",label:pick(lang,"Last food: time","Dernier repas : heure"),type:"time",required:true},
    {name:"drinkDay",label:pick(lang,"Last drink: day","Dernière boisson : jour"),type:"date",required:true},{name:"drinkTime",label:pick(lang,"Last drink: time","Dernière boisson : heure"),type:"time",required:true}]}
   onSubmit={async v=>{
    if(TICKS.some(([name])=>v[name]!=="1"))return refusal(lang,"m14_ward_prep_not_complete");
    const food=facilityInstant(v.foodDay,v.foodTime),drink=facilityInstant(v.drinkDay,v.drinkTime);
    if(!food||!drink)return refusal(lang,"invalid_last_food");
    const err=await post("cases/"+encodeURIComponent(form.caseId)+"/ward-preparation",{commandId:form.command,...Object.fromEntries(TICKS.map(([name])=>[name,true])),lastFoodAt:food,lastDrinkAt:drink});
    if(err)return refusal(lang,err);
    setForm(null);void list.reload();return null;
   }}/>}
 </Card>;
}
