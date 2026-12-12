"use client";
import {useCallback,useEffect,useState,type MouseEvent} from "react";
import Link from "next/link";
import {CircleCheck,Clock,Send,Stethoscope} from "lucide-react";
import {Badge,StateMessage} from "../dashboards/kit";
import {showTime} from "../../lib/facility-profile";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {fill} from "../../lib/triage-handoff.mjs";
import {loadSignedCases,type SignedCases} from "./signed-cases";

/**
 * Triage queue, after signing: each signed patient with where they are now, as a state and not a button ("Sent to …", "With the doctor at …").
 * Only a patient who is in no doctor's queue carries an action, "Send to the doctor", which opens the assessment screen on that patient.
 * No read says whether such a patient was never sent or is held until payment allows, so the wording is true of both and a note says so.
 * A list that cannot be read says so; it is never shown as empty.
 */
const TEXT={
 en:{title:"Signed, after triage",patient:"Patient",arrived:"Arrival",where:"Where the patient is",next:"Next step",emergency:"Emergency",
  sent:"Sent to {point}",withDoctor:"With the doctor at {point}",notSent:"Not in a doctor's queue yet",held:"A patient who was sent joins the doctor's queue once payment allows; until then they show as not in a queue.",unknown:"Could not be checked just now",
  send:"Send to the doctor",noAction:"Nothing to do",failed:"The signed patients could not be loaded. This does not mean every patient has been sent.",truncated:"The list is long; not every signed patient is shown."},
 fr:{title:"Signés, après le triage",patient:"Patient",arrived:"Arrivée",where:"Où se trouve le patient",next:"Étape suivante",emergency:"Urgence",
  sent:"Envoyé à {point}",withDoctor:"Avec le médecin à {point}",notSent:"Pas encore dans la file d'un médecin",held:"Un patient envoyé rejoint la file du médecin dès que le paiement le permet ; d'ici là, il apparaît comme n'étant dans aucune file.",unknown:"Vérification impossible pour l'instant",
  send:"Envoyer au médecin",noAction:"Rien à faire",failed:"Les patients signés n'ont pas pu être chargés. Cela ne signifie pas que tous les patients ont été envoyés.",truncated:"La liste est longue ; tous les patients signés ne sont pas affichés."}
} as const;

export function SignedPatients({lang,canSend}:{lang:"en"|"fr";
 /** Whether this session may send a patient to a consultation point, as the triage queue read says. */
 canSend:boolean}){
 const t=TEXT[lang];
 const [read,setRead]=useState<SignedCases|null>(null);
 const load=useCallback(async()=>{setRead(await loadSignedCases());},[]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,read?.state!=="hidden");
 const rows=read?.state==="ready"?read.rows:[];
 const who=usePatientIdentities(rows.map(r=>r.patientId));
 if(!read||read.state!=="ready")return read?.state==="failed"?<StateMessage kind="unavailable" message={t.failed} onRetry={()=>void load()} lang={lang}/>:null;
 if(rows.length===0)return null;
 const handoff=(patientId:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(patientId);};
 return <section aria-labelledby="m03-signed-patients" data-m03-signed="">
  <h2 id="m03-signed-patients">{t.title}</h2>
  {read.truncated&&<p role="note" className="form-note">{t.truncated}</p>}
  {rows.some(r=>read.places[r.caseId]?.kind==="notSent")&&<p role="note" className="form-note">{t.held}</p>}
  <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t.title}</caption>
   <thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.arrived}</th><th scope="col">{t.where}</th><th scope="col">{t.next}</th></tr></thead>
   <tbody>{rows.map(r=>{
    const where=read.places[r.caseId];
    const name=where&&where.kind!=="notSent"?(lang==="fr"?where.nameFr:where.nameEn):"";
    return <tr key={r.caseId} data-emergency={r.emergency||undefined}>
     <td data-primary="" data-label={t.patient}><span>{r.emergency&&<Badge tone="urgent">{t.emergency}</Badge>} {patientLabel(who[r.patientId],lang)}</span></td>
     <td data-time="" data-label={t.arrived}><time dateTime={r.arrivedAt}>{showTime(r.arrivedAt)}</time></td>
     <td data-label={t.where}>{!where?t.unknown:where.kind==="sent"?<Badge tone="good" icon={CircleCheck}>{fill(t.sent,{point:name})}</Badge>:where.kind==="withDoctor"?<Badge tone="info" icon={Stethoscope}>{fill(t.withDoctor,{point:name})}</Badge>:<Badge tone="warning" icon={Clock}>{t.notSent}</Badge>}</td>
     <td data-label={t.next}>{where?.kind==="notSent"&&canSend
      ?<Link className="button-primary" href={screenPath("M03-S03")+"?"+new URLSearchParams({patient:r.patientId,case:r.caseId}).toString()} onClick={handoff(r.patientId)}><Send aria-hidden="true"/>{t.send}</Link>
      :t.noAction}</td>
    </tr>;})}</tbody></table></div>
 </section>;
}
export default SignedPatients;
