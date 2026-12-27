"use client";
/** A complaint of a patient, a relative or a visitor, written down at the desk (governance service). The director's office assigns and answers it. */
import {LOST_CODE} from "../../../lib/answer-lost";
import {answerLostText} from "../../../lib/clinical/server-message";
import {useRef,useState} from "react";
import {MessageSquareWarning,Save} from "lucide-react";
import {govPost} from "../../analytics/director/shared";
import {uuidV4} from "../../../lib/uuid";
import {InFrontDialog} from "../kit";
const texts={
 en:{open:"Register a complaint",from:"Who complains",subject:"In one line",detail:"What the person says",save:"Save",saving:"Saving…",saved:"Complaint registered. The director’s office sees it.",need:"Write the subject and what the person says.",refused:"Your account may not register a complaint. Tell the administrator.",failed:"The complaint was not saved. Try again; it is never saved twice.",
  sources:{PATIENT:"Patient",FAMILY:"Family",VISITOR:"Visitor",STAFF:"Staff",OTHER:"Other"}},
 fr:{open:"Enregistrer une réclamation",from:"Qui réclame",subject:"En une ligne",detail:"Ce que dit la personne",save:"Enregistrer",saving:"Enregistrement…",saved:"Réclamation enregistrée. La direction la voit.",need:"Écrivez l’objet et ce que dit la personne.",refused:"Votre compte ne peut pas enregistrer de réclamation. Prévenez l’administrateur.",failed:"La réclamation n’a pas été enregistrée. Réessayez ; elle n’est jamais enregistrée deux fois.",
  sources:{PATIENT:"Patient",FAMILY:"Famille",VISITOR:"Visiteur",STAFF:"Personnel",OTHER:"Autre"}}
} as const;
export function RegisterComplaint({lang,onSaved}:{lang:"en"|"fr";onSaved?:()=>void}){
 const t=texts[lang],[open,setOpen]=useState(false),[source,setSource]=useState<keyof typeof t.sources>("PATIENT"),[subject,setSubject]=useState(""),[detail,setDetail]=useState(""),[busy,setBusy]=useState(false),[said,setSaid]=useState<"saved"|"need"|"refused"|"failed"|"lost"|null>(null);
 const intent=useRef<{key:string;id:string}|null>(null);
 const save=async()=>{
  if(busy)return;
  if(subject.trim().length<3||detail.trim().length<3){setSaid("need");return;}
  const body={source,subject:subject.trim(),detail:detail.trim()},key=JSON.stringify(body);
  if(intent.current?.key!==key)intent.current={key,id:uuidV4()};
  setBusy(true);setSaid(null);
  try{const refused=await govPost("complaints",body,intent.current.id);
   if(refused){setSaid(refused==="permission_denied"||refused==="forbidden"?"refused":LOST_CODE.test(refused)?"lost":"failed");return;}
   intent.current=null;setSubject("");setDetail("");setSaid("saved");onSaved?.();
  }finally{setBusy(false);}
 };
 return <><button type="button" className="button-secondary" onClick={()=>{setSaid(null);setOpen(true);}}><MessageSquareWarning aria-hidden="true"/>{t.open}</button>
  <InFrontDialog open={open} onClose={()=>setOpen(false)} title={t.open} icon={MessageSquareWarning} lang={lang} busy={busy} saved={said==="saved"}>{open&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   <label>{t.from}<select value={source} onChange={e=>setSource(e.target.value as keyof typeof t.sources)}>{(Object.keys(t.sources) as (keyof typeof t.sources)[]).map(k=><option key={k} value={k}>{t.sources[k]}</option>)}</select></label>
   <label>{t.subject+" *"}<input value={subject} maxLength={200} aria-required="true" onChange={e=>setSubject(e.target.value)}/></label>
   <label>{t.detail+" *"}<textarea rows={5} value={detail} maxLength={2000} aria-required="true" onChange={e=>setDetail(e.target.value)}/></label>
   {said&&<p role={said==="saved"?"status":"alert"}>{said==="lost"?answerLostText(lang):t[said]}</p>}
   <button type="submit" className="button-primary" disabled={busy}><Save aria-hidden="true"/>{busy?t.saving:t.save}</button></form>}</InFrontDialog></>;
}
