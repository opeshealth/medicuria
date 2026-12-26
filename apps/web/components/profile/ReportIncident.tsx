"use client";
/** Any member of staff reports an incident they saw, from their own profile. The report goes to the hospital's incident list (lib/nursing/incidents). */
import {useRef,useState} from "react";
import {CircleAlert,Save} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {INCIDENT_CATEGORIES,INCIDENT_SEVERITIES,INCIDENT_DESCRIPTION_MAX,incidentBody,incidentRefusal,incidentsCall} from "../../lib/nursing/incidents";
import {uuidV4} from "../../lib/uuid";
import {InFrontDialog} from "../dashboards/kit";
const texts={
 en:{open:"Report an incident",kind:"What kind",harm:"Harm",choose:"Choose",where:"Where",what:"What happened",did:"Done at once",hide:"Hide my name from the report",send:"Send report",sending:"Sending…",
  saved:"Report sent. Thank you — reporting is for learning, not blame.",category:"Choose what kind.",severity:"Choose the harm.",description:"Write what happened, in at least 10 characters.",
  refused:"Your account may not report incidents yet. Tell your head of department.",failed:"The report was not sent. Try again: nothing is sent twice."},
 fr:{open:"Déclarer un incident",kind:"Quel type",harm:"Dommage",choose:"Choisir",where:"Où",what:"Ce qui s’est passé",did:"Ce qui a été fait aussitôt",hide:"Masquer mon nom dans la déclaration",send:"Envoyer la déclaration",sending:"Envoi…",
  saved:"Déclaration envoyée. Merci — on déclare pour apprendre, pas pour blâmer.",category:"Choisissez le type.",severity:"Choisissez le dommage.",description:"Écrivez ce qui s’est passé, en au moins 10 caractères.",
  refused:"Votre compte ne peut pas encore déclarer d’incident. Prévenez votre chef de service.",failed:"La déclaration n’a pas été envoyée. Réessayez : rien n’est envoyé deux fois."}
} as const;
const EMPTY={category:"",severity:"",place:"",description:"",immediateAction:"",hideReporter:false};
/** Any member of staff reports an incident. The same text keeps the same command id, so pressing again after a lost answer files one report. */
export function ReportIncident({className="button-secondary"}:{className?:string}){
 const [lang]=useShellLanguage(),t=texts[lang];
 const [open,setOpen]=useState(false),[form,setForm]=useState(EMPTY),[busy,setBusy]=useState(false),[said,setSaid]=useState<{text:string;ok:boolean}|null>(null);
 const intent=useRef<{key:string;id:string}|null>(null);
 const set=(part:Partial<typeof EMPTY>)=>{setForm(f=>({...f,...part}));setSaid(null);};
 const send=async()=>{
  if(busy)return;
  // The same report keeps its command id, so a retry after a lost answer is the same report.
  const key=JSON.stringify(form);if(intent.current?.key!==key)intent.current={key,id:uuidV4()};
  const built=incidentBody(form,intent.current.id);
  if(!built.ok){setSaid({text:t[built.field],ok:false});return;}
  setBusy(true);setSaid(null);
  try{
   const r=await incidentsCall("POST","reports",built.body);
   if(r.ok){intent.current=null;setForm(EMPTY);setSaid({text:t.saved,ok:true});}
   else setSaid({text:incidentRefusal(r.error,lang)??(r.status===403?t.refused:t.failed),ok:false});
  }finally{setBusy(false);}
 };
 return <div><button type="button" className={className} onClick={()=>{setSaid(null);setOpen(true);}}><CircleAlert aria-hidden="true"/>{t.open}</button>
  <InFrontDialog open={open} onClose={()=>setOpen(false)} title={t.open} icon={CircleAlert} lang={lang} busy={busy} saved={said?.ok===true}>{open&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void send();}}>
   <label>{t.kind+" *"}<select value={form.category} aria-required="true" onChange={e=>set({category:e.target.value})}><option value="">{t.choose}</option>{INCIDENT_CATEGORIES.map(c=><option key={c.code} value={c.code}>{c[lang]}</option>)}</select></label>
   <label>{t.harm+" *"}<select value={form.severity} aria-required="true" onChange={e=>set({severity:e.target.value})}><option value="">{t.choose}</option>{INCIDENT_SEVERITIES.map(c=><option key={c.code} value={c.code}>{c[lang]}</option>)}</select></label>
   <label>{t.where}<input value={form.place} maxLength={120} autoComplete="off" onChange={e=>set({place:e.target.value})}/></label>
   <label>{t.what+" *"}<textarea rows={5} value={form.description} maxLength={INCIDENT_DESCRIPTION_MAX} aria-required="true" onChange={e=>set({description:e.target.value})}/></label>
   <label>{t.did}<textarea rows={3} value={form.immediateAction} maxLength={1000} onChange={e=>set({immediateAction:e.target.value})}/></label>
   <label><input type="checkbox" checked={form.hideReporter} onChange={e=>set({hideReporter:e.target.checked})}/>{t.hide}</label>
   {said&&<p role={said.ok?"status":"alert"}>{said.text}</p>}
   <button type="submit" className="button-primary" disabled={busy}><Save aria-hidden="true"/>{busy?t.sending:t.send}</button></form>}</InFrontDialog></div>;
}
