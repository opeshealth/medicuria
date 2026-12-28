"use client";
import {uuidV4} from "../../lib/uuid";
import {useEffect,useRef,useState} from "react";
import {Stethoscope} from "lucide-react";
import {csrfHeader,uuid} from "../../lib/clinical-bff";
import {answerLostText} from "../../lib/clinical/server-message";
import {readVisit} from "../encounters/visit-commands";

type State="idle"|"saving"|"signin"|"denied"|"conflict"|"unavailable"|"lost";
const text={
 en:{lead:"This patient has no visit open. Start one to continue.",start:"Start a visit for this patient",saving:"Starting the visit",
  signin:"Sign in again, then retry.",denied:"Your role cannot open a visit. Ask reception or the ward to open one, then choose it above.",
  conflict:"A visit cannot be opened for this patient now. The file may be joined to another one, or the patient recorded as deceased. Check the patient’s identity page.",unavailable:"The visit could not be started. Nothing was changed. Try again."},
 fr:{lead:"Ce patient n’a aucune consultation ouverte. Ouvrez-en une pour continuer.",start:"Commencer une consultation pour ce patient",saving:"Ouverture de la consultation",
  signin:"Reconnectez-vous puis réessayez.",denied:"Votre rôle ne peut pas ouvrir de consultation. Demandez à l’accueil ou au service d’en ouvrir une, puis choisissez-la ci-dessus.",
  conflict:"Une consultation ne peut pas être ouverte pour ce patient. Le dossier est peut-être réuni à un autre, ou le patient déclaré décédé. Vérifiez sa page d’identité.",unavailable:"La consultation n’a pas pu être ouverte. Rien n’a été modifié. Réessayez."}
} as const;

/** Shown when the chosen patient has no visit. Opens one with the same command as the ward screen; a role that may not is told who to ask.
 * `auto`: "Consult" was already pressed for this patient, so the visit is opened without a second press; a refusal shows the button and its reason. */
export function StartVisit({patient,lang,onStarted,auto=false}:{auto?:boolean;patient:string;lang:"en"|"fr";onStarted:(encounterId:string)=>void}){
 const t=text[lang];
 const [state,setState]=useState<State>("idle");
 const pending=useRef(false),retry=useRef<{patient:string;encounter:string}|null>(null);
 const startRef=useRef<()=>Promise<void>>(async()=>{}),asked=useRef("");
 useEffect(()=>{if(auto&&uuid.test(patient)&&asked.current!==patient){asked.current=patient;void startRef.current();}},[auto,patient]);
 if(!uuid.test(patient))return null;
 const start=async()=>{
  if(pending.current)return;
  const chosen=patient.toLowerCase();
  if(retry.current?.patient!==chosen)retry.current={patient:chosen,encounter:uuidV4()};
  const encounter=retry.current.encounter;
  pending.current=true;setState("saving");
  try{
   const r=await fetch("/api/clinical/longitudinal/"+chosen+"/"+encounter+"/provision",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json",...csrfHeader()}});
   if(r.status===200){
    const receipt=await r.json();
    if(receipt?.provisioned===true&&receipt.patientId===chosen&&receipt.encounterId===encounter){retry.current=null;setState("idle");onStarted(encounter);return;}
    setState("lost");return;
   }
   // The first answer was lost but the visit was opened: it is the one of this press, so it is used.
   if(r.status===409&&typeof await readVisit(chosen,encounter)==="object"){retry.current=null;setState("idle");onStarted(encounter);return;}
   setState(r.status===401?"signin":r.status===403||r.status===404?"denied":r.status===409?"conflict":r.status>=500?"lost":"unavailable");
   // No answer: the visit may be open. The next press asks for the same visit.
  }catch{setState("lost");}
  finally{pending.current=false;}
 };
 startRef.current=start;
 const message=state==="saving"?t.saving:state==="idle"?"":state==="lost"?answerLostText(lang):t[state];
 return <div data-start-visit>
  <p>{t.lead}</p>
  <button type="button" disabled={state==="saving"} onClick={()=>{void start();}}><Stethoscope className="icon-md" aria-hidden="true"/>{t.start}</button>
  {message&&<p role="status">{message}</p>}
 </div>;
}
