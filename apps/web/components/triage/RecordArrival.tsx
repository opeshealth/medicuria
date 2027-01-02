"use client";
import {uuidV4} from "../../lib/uuid";
import {useRef,useState} from "react";
import {LogIn} from "lucide-react";
import {serverMessage} from "../../lib/clinical/server-message";
import {csrfHeader} from "../../lib/clinical-bff";
import {caseIdOf,commandIdOf} from "../../lib/triage/waiting-arrivals.mjs";
import ps from "../registry/patient-search.module.css";

/** One click: records that a registered patient has arrived, which puts them in the triage queue. The service decides who may do it. */
const TEXT={
 en:{record:"Record arrival",busy:"Recording…",done:"Arrival recorded. The patient is now in the triage queue.",denied:"Your role cannot record this arrival. Send the patient to the triage desk.",
  signIn:"Your session has ended. Sign in again.",refused:"The arrival was refused. Check the triage queue before trying again.",failed:"Arrival not confirmed. Try again.",
  missing:"This patient is not open to you at this facility. Check that the patient is registered here, then try again."},
 fr:{record:"Enregistrer l'arrivée",busy:"Enregistrement…",done:"Arrivée enregistrée. Le patient est maintenant dans la file de triage.",denied:"Votre rôle ne permet pas d'enregistrer cette arrivée. Orientez le patient vers le bureau du triage.",
  signIn:"Votre session a pris fin. Reconnectez-vous.",refused:"L'arrivée a été refusée. Vérifiez la file de triage avant de réessayer.",failed:"Arrivée non confirmée. Réessayez.",
  missing:"Ce patient n'est pas accessible pour vous dans cet établissement. Vérifiez qu'il y est enregistré, puis réessayez."}
} as const;
type Result=""|"done"|"denied"|"signIn"|"refused"|"failed"|"missing"|"deceased";

/** `arrivalId`: the patient's ticket of today. The case then takes its id, so a second press anywhere names the same case. */
export function RecordArrival({patientId,lang,onRecorded,arrivalId}:{patientId:string;arrivalId?:string;lang:"en"|"fr";onRecorded?:()=>void}){
 const t=TEXT[lang];
 const [busy,setBusy]=useState(false),[result,setResult]=useState<Result>("");
 // The same ids are sent again after a lost answer, so a retry never opens a second case.
 const ids=useRef<{caseId:string;commandId:string}|null>(null),sending=useRef(false);
 async function record(){
  if(sending.current)return;
  sending.current=true;setBusy(true);setResult("");
  ids.current??=arrivalId?{caseId:caseIdOf(arrivalId),commandId:commandIdOf(arrivalId)}:{caseId:uuidV4(),commandId:uuidV4()};
  try{
   const r=await fetch("/api/clinical/triage/intake",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",
    body:JSON.stringify({patientId,...ids.current})});
   if(r.status===200){setResult("done");onRecorded?.();}
   else if(r.status===409&&((await r.json().catch(()=>null)) as {code?:string}|null)?.code==="patient_deceased")setResult("deceased");
   else setResult(r.status===401?"signIn":r.status===403?"denied":r.status===404?"missing":r.status===409||r.status===422?"refused":"failed");
  }catch{setResult("failed");}
  finally{sending.current=false;setBusy(false);}
 }
 return <div>
  {result!=="done"&&<button type="button" className={ps.primary} disabled={busy} onClick={()=>void record()}><LogIn size={20} aria-hidden="true"/>{busy?t.busy:t.record}</button>}
  {result&&<p role={result==="done"?"status":"alert"}>{result==="deceased"?serverMessage("patient_deceased",lang):t[result]}</p>}
 </div>;
}
