/** Client part of /workforce/patients/record: takes the patient handed over by the previous screen, or lets the person choose one, and opens
 * PatientRecord. */
﻿"use client";
import {useEffect,useState} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {PatientContextBar,takeHandedPatient,type PatientVisit} from "./PatientContext";
import {PatientRecord} from "./PatientRecord";

/** The single patient record. The patient is handed over by the previous screen (the address carries no identifier) or chosen here. */
export function PatientRecordPage(){
 const [lang]=useShellLanguage();
 const [who,setWho]=useState<PatientVisit>({patient:"",encounter:""});
 const [ready,setReady]=useState(false);
 useEffect(()=>{const h=takeHandedPatient();if(h)setWho({patient:h.patient,encounter:h.encounter});setReady(true);},[]);
 if(!ready)return null;
 const l=lang==="fr"?"fr":"en";
 return <div>
  <PatientContextBar idPrefix="pr" lang={l} patient={who.patient} encounter={who.encounter} visitRequired={false} onChange={setWho}/>
  {who.patient&&<PatientRecord key={who.patient+"|"+who.encounter} patientId={who.patient} encounterId={who.encounter||null} lang={l}/>}
 </div>;
}
export default PatientRecordPage;
