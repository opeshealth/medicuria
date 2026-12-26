"use client";
/** "Discharge" from the patient's chart: the discharge forms of the Follow-ups page over the chart, for this visit. The plan is shown first; once it is
 * saved the same panel goes on with the authorisation. The visit's own stage decides which one is shown, and clinical-core decides every step. */
import {useEffect,useState} from "react";
import {ExternalLink,RotateCcw} from "lucide-react";
import {Acts,Btn,Drawer} from "../dashboards/doctor/drawn/Kit";
import {DischargeAuthorisationDrawn,DischargePlanningDrawn} from "../dashboards/doctor/drawn/DoctorAdtForms";
import {PatientTaskLink} from "./PatientTaskLink";
import {readVisit,type VisitState} from "./visit-commands";

const T={
 en:{title:"Discharge",reading:"Reading the visit.",failed:"The visit could not be read, so nothing can be sent. Try again.",retry:"Try again",notOpen:"This visit is not open, so there is nothing to discharge.",saved:"Discharge plan saved. Now authorise the discharge.",full:"Full discharge page"},
 fr:{title:"Sortie",reading:"Lecture de la consultation.",failed:"La consultation n’a pas pu être lue\u00a0: rien ne peut être envoyé. Réessayez.",retry:"Réessayer",notOpen:"Cette consultation n’est pas ouverte\u00a0: il n’y a pas de sortie à faire.",saved:"Plan de sortie enregistré. Autorisez maintenant la sortie.",full:"Page complète de sortie"}
} as const;

export function DischargeDrawer({patient,encounter,name,medicines,lang,onClose}:{patient:string;encounter:string;name:string;/** Signed prescriptions in force, proposed as the medicines to take home; the doctor corrects them. */medicines:string;lang:"en"|"fr";onClose:()=>void}){
 const t=T[lang],[visit,setVisit]=useState<VisitState|number|null>(null),[turn,setTurn]=useState(0),[planned,setPlanned]=useState(false);
 useEffect(()=>{let live=true;void readVisit(patient,encounter).then(v=>{if(live)setVisit(v);});return()=>{live=false;};},[patient,encounter,turn]);
 // The stage read first chooses the form; what the forms do afterwards is shown by them, so an ended visit does not take the last words away.
 const start={patient:patient.toLowerCase(),encounter:encounter.toLowerCase()},stage=typeof visit==="object"&&visit?visit.stage:"";
 return <Drawer title={t.title+(name?" · "+name:"")} onClose={onClose} lang={lang} width={860}>
  {visit===null?<p role="status">{t.reading}</p>
   :typeof visit==="number"?<><p role="alert">{t.failed}</p><Btn icon={RotateCcw} onClick={()=>{setVisit(null);setTurn(n=>n+1);}}>{t.retry}</Btn></>
   :planned||stage==="DISCHARGE_PLANNED"?<>{planned&&<p role="status">{t.saved}</p>}<DischargeAuthorisationDrawn lang={lang} start={start}/></>
   :stage==="ACTIVE"?<DischargePlanningDrawn lang={lang} start={start} medicines={medicines} onPlanned={()=>setPlanned(true)}/>
   :<p role="status">{t.notOpen}</p>}
  <Acts><PatientTaskLink screen={planned||stage==="DISCHARGE_PLANNED"?"M04-S07":"M04-S06"} patient={patient} encounter={encounter} className="sm"><ExternalLink className="icon-md" aria-hidden="true"/>{t.full}</PatientTaskLink></Acts>
 </Drawer>;
}
