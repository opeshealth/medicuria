"use client";
/** M16: staff choose an issued authority proof from the evidence register instead of typing its identifier. The service still checks that the proof is
 * bound to this patient, facility, referral and step; this list only narrows what is offered. */
import {useEffect,useState} from "react";
import {Field,StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {listEvidence,type EvidenceRow} from "../../lib/evidence/client";
import {showTime} from "../../lib/facility-profile";

type Lang="en"|"fr";
const T={
 en:{choose:"Select an issued proof",none:"No issued proof is waiting for this step. Record one under Authority evidence on Referral preparation.",
  failed:"The evidence register could not be read. This does not mean there is no proof.",denied:"Your job cannot read the issued proofs. Medical records keeps them: ask there for the reference and enter it below.",manual:"Enter a proof reference by hand",ref:"Proof reference",until:"valid until",issued:"Issued proof"},
 fr:{choose:"Choisir une preuve émise",none:"Aucune preuve émise pour cette étape. Enregistrez-en une sous Preuves d'autorité, dans Préparation d'une référence.",
  failed:"Le registre des preuves n'a pas pu être lu. Cela ne signifie pas qu'aucune preuve n'existe.",denied:"Votre fonction ne peut pas lire les preuves émises. Le service des dossiers médicaux les garde : demandez-lui la référence et saisissez-la ci-dessous.",manual:"Saisir une référence de preuve à la main",ref:"Référence de la preuve",until:"valide jusqu'au",issued:"Preuve émise"}
} as const;
export type IssuedProof={proofId:string;patientRef:string;recipientFacility:string;validUntil:string};
const text=(v:unknown)=>typeof v==="string"?v:"";

/** Chooses one of the proofs issued for a referral, so nobody types a reference. */
export function EvidenceProofPicker({label,lang,kind,referralId,value,onChange,error,required,version,patient,mayRead=true}:{label:string;lang:Lang;kind:string;
 referralId?:string|null;value:string;onChange:(proofId:string,proof:IssuedProof|null)=>void;error?:string|null;required?:boolean;version?:unknown;
 /** When the patient is already chosen, only that patient's proofs are offered (wrong-patient check). */
 patient?:string;
 /** False: this job may not read the list of proofs. The list is not asked for; the reference is entered by hand. */
 mayRead?:boolean}){
 const t=T[lang];
 const [read,setRead]=useState<{rows:EvidenceRow[];failed:boolean;denied?:boolean}|null>(null);
 useEffect(()=>{if(!mayRead){setRead({rows:[],failed:true,denied:true});return;}
  let live=true;void listEvidence("M16","ISSUED").then(r=>{if(live)setRead(r.ok?{rows:r.value,failed:false}:{rows:[],failed:true,denied:r.status===403});});
  return ()=>{live=false;};},[kind,referralId,version,mayRead]);
 const proofs:IssuedProof[]=(read?.rows??[]).filter(r=>r.state==="ISSUED"&&r.kind===kind&&!!r.proof_id
  &&(referralId===null?!r.claim.referral_id:r.claim.referral_id===referralId)&&Date.parse(text(r.claim.valid_until))>Date.now()
  &&(!patient||text(r.claim.patient_ref).toLowerCase()===patient.toLowerCase()))
  .map(r=>({proofId:r.proof_id!,patientRef:text(r.claim.patient_ref),recipientFacility:text(r.claim.recipient_facility),validUntil:text(r.claim.valid_until)}));
 const listed=proofs.some(p=>p.proofId===value);
 const identities=usePatientIdentities(proofs.map(p=>p.patientRef));
 return <div>
  {/* Without the right to read the list there is nothing to choose from: one field for the reference instead of an empty list. */}
  {read?.denied?<><Field label={label+" · "+t.ref} lang={lang} required={required} error={error} hint={t.denied}><input value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value.trim(),null)}/></Field></>:<><Field label={label} lang={lang} required={required} error={error} hint={read&&!read.failed&&!proofs.length?t.none:undefined}>
   <select value={listed?value:""} onChange={e=>onChange(e.target.value,proofs.find(p=>p.proofId===e.target.value)??null)}>
    <option value="">{t.choose}</option>
    {proofs.map(p=><option key={p.proofId} value={p.proofId}>{(p.patientRef?patientLabel(identities[p.patientRef],lang):t.issued)+" · "+t.until+" "+showTime(p.validUntil)}</option>)}
   </select></Field>
  {read?.failed&&<StateMessage kind="unavailable" message={t.failed}/>}
  <details><summary>{t.manual}</summary>
   <Field label={t.ref} lang={lang}><input value={listed?"":value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value.trim(),null)}/></Field>
  </details></>}
 </div>;
}
