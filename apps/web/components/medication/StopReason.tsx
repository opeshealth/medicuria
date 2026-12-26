"use client";
/**
 * "A safety check asks for your reason": shown in the prescription form when the service held a prescription for a finding that only a doctor's
 * reason lets through (an allergy written in words, a warning rule, an interaction that asks for one). The reasons are the hospital's approved list;
 * none is chosen for the prescriber. The service checks the reason again and keeps it with the signature.
 */
import {useEffect,useRef} from "react";
import {ShieldAlert} from "lucide-react";
import {stateLabel} from "../../lib/clinical/server-message";
import {stopLines,type StopFinding} from "../../lib/medication/stop-reason.mjs";

export function StopReason({id,lang,findings,allergies,reasons,value,onChange,invalid}:{id:string;lang:"en"|"fr";findings:readonly StopFinding[];/** Every recorded allergy, word for word. */allergies:readonly string[];reasons:readonly string[];value:string;onChange:(code:string)=>void;invalid?:boolean}){
 const fr=lang==="fr",box=useRef<HTMLSelectElement>(null);
 // The question comes up below the fields that were filled in: the focus goes to it, so it is seen and read out.
 useEffect(()=>{box.current?.focus();},[]);
 return <section className="form-stack" aria-labelledby={id+"-h"} data-stop-reason="">
  <p id={id+"-h"} role="alert"><ShieldAlert className="icon-md" aria-hidden="true"/> <strong>{fr?"Un contrôle de sécurité demande votre motif":"A safety check asks for your reason"}</strong></p>
  <ul id={id+"-why"}>{stopLines(findings,allergies,fr,code=>stateLabel(code,lang)).map(x=><li key={x} style={{overflowWrap:"anywhere"}}>{x}</li>)}</ul>
  <label htmlFor={id}>{fr?"Pourquoi le prescrire quand même (liste de l’hôpital)":"Why prescribe it anyway (the hospital's list)"}<span aria-hidden="true"> *</span>
   <select ref={box} id={id} value={value} required aria-required="true" aria-invalid={invalid&&!value||undefined} aria-describedby={id+"-why"} onChange={e=>onChange(e.target.value)}>
    <option value="">{fr?"Choisir un motif":"Choose a reason"}</option>{reasons.map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></label>
 </section>;
}
