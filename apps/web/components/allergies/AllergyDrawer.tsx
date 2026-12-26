"use client";
/** "Allergies" from the consultation: record one allergy over the patient's page. What is already recorded is read and shown first; the substance and the
 * risk are asked, the rest of the full form is under More details. The allergy service checks the right and writes the audit record. */
import {useCallback,useEffect,useRef,useState} from "react";
import {Check,ExternalLink,FilePlus2} from "lucide-react";
import {allergyCall} from "../../lib/allergies/client";
import {createCommandIntents} from "../../lib/allergies/command-intent";
import {allergyGapWords,allergyName,allergyWords,readAllergySummary} from "../../lib/allergies/allergy-reading.mjs";
import {Acts,Btn,Drawer} from "../dashboards/doctor/drawn/Kit";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {setAllergyContext} from "./allergy-context";
import {EntryFields,emptyDraft,entryBody,type Draft} from "./AllergyWorkbench";
import {dict,errorText,type Key} from "./allergy-i18n";

const T={
 en:{title:"Allergies",now:"On record: ",none:"No known allergies",noneKnown:"No known allergies: record it",saved:"Allergy recorded.",savedNone:"Recorded: no known allergies.",lost:"The answer did not arrive. Press again: it is never recorded twice.",full:"Full allergy record"},
 fr:{title:"Allergies",now:"Au dossier\u00a0: ",none:"Aucune allergie connue",noneKnown:"Aucune allergie connue\u00a0: l’enregistrer",saved:"Allergie enregistrée.",savedNone:"Enregistré\u00a0: aucune allergie connue.",lost:"La réponse n’est pas arrivée. Appuyez de nouveau\u00a0: ce n’est jamais enregistré deux fois.",full:"Dossier complet des allergies"}
} as const;

export function AllergyDrawer({patient,encounter,name,lang,onClose,onSaved}:{patient:string;encounter:string;name:string;lang:"en"|"fr";onClose:()=>void;onSaved?:()=>void}){
 const t=T[lang],w=(k:Key)=>dict[lang][k],id=patient.toLowerCase();
 const [draft,setDraft]=useState<Draft>(emptyDraft()),[record,setRecord]=useState<ReturnType<typeof readAllergySummary>|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[said,setSaid]=useState("");
 const intents=useRef(createCommandIntents()).current;
 const read=useCallback(async()=>{const r=await allergyCall<unknown>("GET","summary/"+id);setRecord(r.ok?readAllergySummary(r.data,id):{status:"unknown",why:r.status===403?"denied":"unread",active:[]});},[id]);
 useEffect(()=>{void read();},[read]);
 const send=async(route:string,body:Record<string,unknown>,words:string)=>{
  if(busy)return;
  setBusy(true);setError("");setSaid("");
  // One command id per entry: a second press after a lost reply is answered with the first recording.
  const r=await allergyCall<unknown>("POST",route,{body:{commandId:intents.id(route,body),...body}});
  setBusy(false);
  if(!r.ok){setError(r.status===0||r.status>=500?t.lost:w("denied")+errorText(lang,r.error));return;}
  intents.done(route);setDraft(emptyDraft());setSaid(words);onSaved?.();void read();
 };
 const save=()=>{const body=entryBody({...draft,clinical:"active"},"new");if(!body){setError(w("invalid"));return;}void send("record/"+id,body,t.saved);};
 const names=record?record.active.map(e=>allergyName(e)).filter(Boolean).join(", "):"";
 return <Drawer title={t.title+(name?" · "+name:"")} onClose={()=>{if(!busy)onClose();}} lang={lang} width={860}>
  <p role="status">{t.now}{record===null?allergyGapWords("reading",lang):record.status==="none"?t.none:record.status==="present"?allergyWords({status:"present",summary:names},lang):allergyGapWords(record.why,lang)}</p>
  <EntryFields prefix="cw-al" d={draft} set={setDraft} lang={lang} t={w} mode="new" short/>
  {error&&<p role="alert">{error}</p>}{said&&<p role="status">{said}</p>}
  <Acts>
   <Btn primary icon={FilePlus2} busy={busy} onClick={save}>{w("recordAllergy")}</Btn>
   {/* Offered only when the record holds no allergy and nobody has said so yet; saying it is the clinician's own statement. */}
   {record?.status==="unknown"&&(record.why==="not-assessed"||record.why==="incomplete")&&<Btn icon={Check} busy={busy} onClick={()=>void send("assess/"+id,{kind:"NO_KNOWN_ALLERGIES",sourceType:"CLINICIAN"},t.savedNone)}>{t.noneKnown}</Btn>}
   <PatientTaskLink screen="M07-S01" patient={patient} encounter={encounter} className="sm" onNavigate={()=>setAllergyContext({patient})}><ExternalLink className="icon-md" aria-hidden="true"/>{t.full}</PatientTaskLink>
  </Acts>
 </Drawer>;
}
