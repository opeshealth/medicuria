"use client";
import {uuidV4} from "../../lib/uuid";
import {useRef,useState} from "react";
import {Stethoscope} from "lucide-react";
import {csrfHeader,uuid} from "../../lib/clinical-bff";

type State="idle"|"saving"|"signin"|"denied"|"conflict"|"unavailable";
const text={
 en:{lead:"This patient has no visit open. Start one to continue.",start:"Start a visit for this patient",saving:"Starting the visit",
  signin:"Sign in again, then retry.",denied:"Your role cannot open a visit. Ask reception or the ward to open one, then choose it above.",
  conflict:"This visit already exists. Choose it from the list above.",unavailable:"The visit could not be started. Nothing was changed. Try again."},
 fr:{lead:"Ce patient n’a aucune consultation ouverte. Ouvrez-en une pour continuer.",start:"Commencer une consultation pour ce patient",saving:"Ouverture de la consultation",
  signin:"Reconnectez-vous puis réessayez.",denied:"Votre rôle ne peut pas ouvrir de consultation. Demandez à l’accueil ou au service d’en ouvrir une, puis choisissez-la ci-dessus.",
  conflict:"Cette consultation existe déjà. Choisissez-la dans la liste ci-dessus.",unavailable:"La consultation n’a pas pu être ouverte. Rien n’a été modifié. Réessayez."}
} as const;

/** Shown when the chosen patient has no visit. Opens one with the same command as the ward screen; a role that may not is told who to ask. */
export function StartVisit({patient,lang,onStarted}:{patient:string;lang:"en"|"fr";onStarted:(encounterId:string)=>void}){
 const t=text[lang];
 const [state,setState]=useState<State>("idle");
 const pending=useRef(false),retry=useRef<{patient:string;encounter:string}|null>(null);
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
    setState("unavailable");return;
   }
   setState(r.status===401?"signin":r.status===403||r.status===404?"denied":r.status===409?"conflict":"unavailable");
  }catch{setState("unavailable");}
  finally{pending.current=false;}
 };
 const message=state==="saving"?t.saving:state==="idle"?"":t[state];
 return <div data-start-visit>
  <p>{t.lead}</p>
  <button type="button" disabled={state==="saving"} onClick={()=>{void start();}}><Stethoscope className="icon-md" aria-hidden="true"/>{t.start}</button>
  {message&&<p role="status">{message}</p>}
 </div>;
}
