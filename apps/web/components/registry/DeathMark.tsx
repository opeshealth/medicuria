"use client";
/**
 * The death mark of a patient (M01, V1241). DeceasedNote is the banner under the patient's name: it says so and what still works. DeathMarkPanel, on the
 * identity record, marks a death that happened outside the hospital or takes a wrong mark back, always with a reason. The service decides who may.
 */
import {useEffect,useId,useRef,useState} from "react";
import {Save,UserRoundX} from "lucide-react";
import {bff,newIntentKey,uuid} from "../../lib/clinical-bff";
import {serverMessage} from "../../lib/clinical/server-message";
import {showTime} from "../../lib/facility-profile";
import {Field,Panel,StateMessage} from "../dashboards/kit";

type Lang="en"|"fr";
type Mark={patientId:string;deceased:boolean;revision:number;source?:string;reason?:string|null;occurredAt?:string;recordedAt?:string};
const text={
 en:{note:"This patient is recorded as deceased. New visits, appointments and orders are refused. Late notes, results and bills can still be recorded.",
  title:"Death mark",none:"No death is recorded for this patient.",at:"Recorded on {t}",sDEATH_CONFIRMATION:"From the doctor's death record",sSTAY_OUTCOME:"From the outcome of the stay",sEMERGENCY_OUTCOME:"From the emergency outcome",sRECORDS:"Entered on this page",
  corrected:"The last mark was taken back on {t}: {r}. Stopped medicines do not start again by themselves: the doctor orders them again.",mark:"Record a death outside the hospital",correct:"The patient is not deceased: correct the mark",reason:"Reason",hint:"3 to 500 characters. It is kept in the record.",
  after:"Appointments that were cancelled are not booked again. Reception books them. Medicines that were stopped do not start again by themselves: the doctor orders them again.",markHint:"Appointments to come and waiting list entries are cancelled. All open medicine orders stop, and the pharmacy hands nothing over.",save:"Save",saved:"Saved.",short:"Write the reason, at least 3 characters.",unread:"The death mark could not be read. Try again."},
 fr:{note:"Ce patient est enregistré comme décédé. Les nouvelles visites, rendez-vous et prescriptions sont refusés. Les notes tardives, les résultats et les factures peuvent encore être enregistrés.",
  title:"Mention de décès",none:"Aucun décès n’est enregistré pour ce patient.",at:"Enregistré le {t}",sDEATH_CONFIRMATION:"D’après le constat de décès du médecin",sSTAY_OUTCOME:"D’après l’issue du séjour",sEMERGENCY_OUTCOME:"D’après l’issue aux urgences",sRECORDS:"Saisi sur cette page",
  corrected:"La dernière mention a été retirée le {t} : {r}. Les médicaments arrêtés ne reprennent pas d’eux-mêmes : le médecin les prescrit à nouveau.",mark:"Enregistrer un décès hors de l’hôpital",correct:"Le patient n’est pas décédé : corriger la mention",reason:"Motif",hint:"3 à 500 caractères. Il est conservé dans le dossier.",
  after:"Les rendez-vous annulés ne sont pas repris. L’accueil les reprend. Les médicaments arrêtés ne reprennent pas d’eux-mêmes : le médecin les prescrit à nouveau.",markHint:"Les rendez-vous à venir et les inscriptions en liste d’attente sont annulés. Toutes les prescriptions de médicaments en cours sont arrêtées et la pharmacie ne remet plus rien.",save:"Enregistrer",saved:"Enregistré.",short:"Écrivez le motif, au moins 3 caractères.",unread:"La mention de décès n’a pas pu être lue. Réessayez."},
} as const;

export function DeceasedNote({patient,lang,known}:{patient:string;lang:Lang;/** When the caller has read the record already. */known?:boolean}){
 const [dead,setDead]=useState("");
 useEffect(()=>{
  setDead("");if(known!==undefined||!uuid.test(patient))return;let live=true;
  void bff<{patientId?:string;deceased?:boolean}>("registry","GET","read/"+patient).then(r=>{if(live&&r.ok&&r.data.deceased===true)setDead(patient);});
  return()=>{live=false;};
 },[patient,known]);
 return known??(dead===patient&&patient!=="")?<div data-patient-deceased=""><StateMessage kind="denied" lang={lang} title={lang==="fr"?"Décédé":"Deceased"} message={text[lang].note}/></div>:null;
}

/** Marks a patient record as deceased, or takes the mark away, always with a reason. The command id is kept until the registry confirms. */
export function DeathMarkPanel({patient,lang,editable}:{patient:string;lang:Lang;editable:boolean}){
 const t=text[lang],id=useId();
 const [mark,setMark]=useState<Mark|"failed"|null>(null),[open,setOpen]=useState(false),[reason,setReason]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState(false);
 const key=useRef("");
 async function load(){const r=await bff<Mark>("registry","GET","death-mark/"+patient);setMark(r.ok&&r.data.patientId===patient?r.data:"failed");}
 useEffect(()=>{setMark(null);setOpen(false);setReason("");setSaved(false);key.current="";void load();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[patient]);
 async function save(){
  if(!mark||mark==="failed"||busy)return;
  if(reason.trim().length<3){setError(t.short);return;}
  setBusy(true);setError("");
  const commandId=key.current||(key.current=newIntentKey());
  const r=await bff<{deceased:boolean}>("registry","POST","death-mark/"+patient,{body:{commandId,expectedRevision:mark.revision,deceased:!mark.deceased,reason:reason.trim()},idempotencyKey:commandId});
  setBusy(false);
  if(!r.ok){if(r.status!==0&&r.status!==503)key.current="";setError(serverMessage(r.error,lang));if(r.status===409)void load();return;}
  key.current="";setSaved(true);setOpen(false);setReason("");void load();
 }
 const say=(m:Mark)=>m.deceased?[t[("s"+m.source) as "sRECORDS"],m.occurredAt?t.at.replace("{t}",showTime(m.occurredAt)):"",m.reason??""].filter(Boolean).join(" · ")
  :m.revision>0&&m.recordedAt?t.corrected.replace("{t}",showTime(m.recordedAt)).replace("{r}",(m.reason??"").replace(/\.$/,"")):t.none;
 return <Panel title={t.title} headingLevel={3} icon={UserRoundX}>
  {mark===null?<StateMessage kind="loading" message="…" lang={lang}/>:mark==="failed"?<StateMessage kind="error" message={t.unread} lang={lang} onRetry={()=>void load()}/>:<>
   <p>{say(mark)}</p>
   {saved&&<p role="status">{t.saved}</p>}
   {editable&&!open&&<button type="button" className="button-secondary" onClick={()=>{setOpen(true);setSaved(false);setError("");}}><UserRoundX className="icon-md" aria-hidden="true"/>{mark.deceased?t.correct:t.mark}</button>}
   {editable&&open&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
    <p>{mark.deceased?t.after:t.markHint}</p>
    <Field lang={lang} label={t.reason} required hint={t.hint} error={error||undefined}><textarea id={id} rows={2} maxLength={500} value={reason} onChange={e=>{setReason(e.target.value);key.current="";}}/></Field>
    <button type="submit" className="button" disabled={busy}><Save className="icon-md" aria-hidden="true"/>{t.save}</button>
   </form>}
  </>}
 </Panel>;
}
