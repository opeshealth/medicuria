"use client";
/** Patient details card of the consultation and the reception pages. Reads the registry, the allergies and the insurance separately. A part that could
 * not be read says so and is never shown as "none". */
import {useCallback,useEffect,useState} from "react";
import {BriefcaseBusiness,IdCard,Languages,MapPin,Phone,RefreshCw,ShieldCheck,TriangleAlert,UserRound} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {ageOf,sexLabel} from "../../lib/registry/patient-search";
import {ageLine} from "../../lib/consultation/queue-row-words.mjs";
import {showDate} from "../../lib/facility-profile";
import {api} from "../../lib/insurance/client";
import {allergyUrl,contactLabel,failedPhase,parseAllergies,parseCoverages,parseSummary,summaryUrl,
 type AllergySummary,type Coverage,type PatientSummary,type SummaryPhase} from "../../lib/consultation/patient-summary.mjs";
import styles from "./patient-demographics-card.module.css";

/**
 * Owner flow 2026-12-09, step 5: everything the hospital registered about the patient in front of the doctor - age, sex, occupation, address,
 * phone, emergency contact and next of kin (the contact uses the hospital governs), identity documents - with allergies (M07) and insurance (M20).
 * Each part is its own authorised, audited read; a part that cannot be read says so and is never shown as "none recorded".
 * Give the queue entry when the patient came from the consultation queue, otherwise the visit. patientId guards against a wrong-patient answer.
 */
type Lang="en"|"fr";
const dict={
 en:{title:"Patient details",loading:"Loading the patient's details…",failed:"The patient's details could not be loaded. This does not mean nothing is recorded.",retry:"Try again",
  denied:"Your role cannot read this patient's details.",login:"Sign in again to read the patient's details.",none:"No consultation queue entry for this visit, so the registered details cannot be shown here.",
  other:"The details returned belong to another patient and are not shown.",
  name:"Name",age:"Age",years:"years",estimated:"estimated",sex:"Sex",dob:"Date of birth",language:"Language",identity:"Identity",PROVISIONAL:"Not yet verified",VERIFIED:"Verified",MERGED:"Merged record",
  notRecorded:"Not recorded",occupation:"Occupation",address:"Address",contacts:"Phone and contacts",contactsHint:"Emergency contact and next of kin appear under the contact type the hospital set for them.",
  documents:"Identity documents",aliases:"Other names",issuedBy:"issued by",
  attrOff:"Address, contacts and occupation are not set up at this hospital (patient record keys not configured).",attrScope:"This patient is not in your care list, so address and contacts are not shown.",
  attrFailed:"Address, contacts and occupation could not be read. This does not mean none are recorded.",
  allergies:"Allergies",allergyOff:"The allergy record is not switched on at this hospital.",allergyDenied:"Your role cannot read allergies.",allergyFailed:"Allergies could not be read. Do not assume there are none.",
  HAS_ALLERGIES:"Allergies recorded",NO_KNOWN_ALLERGIES:"No known allergies (assessed)",NOT_ASSESSED:"Allergies not yet assessed",UNKNOWN:"Allergy status unknown",high:"High risk",
  insurance:"Insurance",insuranceDenied:"Your role cannot read insurance cover.",insuranceFailed:"Insurance cover could not be read.",noCover:"No insurance cover recorded.",policy:"Policy",member:"Member",payerUnread:"Payer not read",
  from:"from",to:"to",ACTIVE:"Active",ENDED:"Ended"},
 fr:{title:"Informations du patient",loading:"Chargement des informations du patient…",failed:"Les informations du patient n'ont pas pu être chargées. Cela ne signifie pas que rien n'est enregistré.",retry:"Réessayer",
  denied:"Votre rôle ne permet pas de lire les informations de ce patient.",login:"Reconnectez-vous pour lire les informations du patient.",none:"Aucune entrée de file de consultation pour cette visite : les informations enregistrées ne peuvent pas être affichées ici.",
  other:"Les informations reçues concernent un autre patient et ne sont pas affichées.",
  name:"Nom",age:"Âge",years:"ans",estimated:"estimé",sex:"Sexe",dob:"Date de naissance",language:"Langue",identity:"Identité",PROVISIONAL:"Non encore vérifiée",VERIFIED:"Vérifiée",MERGED:"Dossier fusionné",
  notRecorded:"Non renseigné",occupation:"Profession",address:"Adresse",contacts:"Téléphone et contacts",contactsHint:"La personne à prévenir et le proche apparaissent sous le type de contact défini par l'hôpital.",
  documents:"Pièces d'identité",aliases:"Autres noms",issuedBy:"délivrée par",
  attrOff:"L'adresse, les contacts et la profession ne sont pas configurés dans cet hôpital (clés du dossier patient non configurées).",attrScope:"Ce patient ne figure pas dans votre liste de soins : l'adresse et les contacts ne sont pas affichés.",
  attrFailed:"L'adresse, les contacts et la profession n'ont pas pu être lus. Cela ne signifie pas qu'aucun n'est enregistré.",
  allergies:"Allergies",allergyOff:"Le dossier des allergies n'est pas activé dans cet hôpital.",allergyDenied:"Votre rôle ne permet pas de lire les allergies.",allergyFailed:"Les allergies n'ont pas pu être lues. Ne supposez pas qu'il n'y en a aucune.",
  HAS_ALLERGIES:"Allergies enregistrées",NO_KNOWN_ALLERGIES:"Aucune allergie connue (évaluée)",NOT_ASSESSED:"Allergies non encore évaluées",UNKNOWN:"Statut allergique inconnu",high:"Risque élevé",
  insurance:"Assurance",insuranceDenied:"Votre rôle ne permet pas de lire la couverture d'assurance.",insuranceFailed:"La couverture d'assurance n'a pas pu être lue.",noCover:"Aucune couverture d'assurance enregistrée.",policy:"Police",member:"Adhérent",payerUnread:"Payeur non lu",
  from:"du",to:"au",ACTIVE:"Active",ENDED:"Terminée"},
} as const;
type Dict=(typeof dict)[Lang];

type Read<T>={phase:"loading"}|{phase:"ready";value:T}|{phase:SummaryPhase|"off"|"other"};

async function getJson(url:string):Promise<{status:number;body:unknown}>{
 const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
 let body:unknown=null;try{body=await r.json();}catch{body=null;}
 return {status:r.status,body};
}

/** The patient's recorded insurance covers with the payer's name (M20). */
function usePatientCover(patientId:string,attempt=0):Read<Coverage[]>{
 const [cover,setCover]=useState<Read<Coverage[]>>({phase:"loading"});
 useEffect(()=>{let live=true;setCover({phase:"loading"});(async()=>{
  // The answer for one patient carries the insurer's name: a desk with the narrow right reads no list of insurers.
  const rows=await api<unknown[]>("GET","coverages",{query:{patientRef:patientId.toLowerCase(),limit:10}});
  if(!live)return;
  if(!rows.ok){setCover({phase:rows.status===403?"denied":rows.status===401?"login":"unavailable"});return;}
  const v=parseCoverages(rows.data,[]);setCover(v?{phase:"ready",value:v}:{phase:"unavailable"});
 })();return()=>{live=false;};},[patientId,attempt]);
 return cover;
}

/** The recorded cover alone, for the desk that checks an insurance card. A refusal is said in words: it is never the same as "no cover". */
export function RecordedCover({patientId,lang}:{patientId:string;lang:Lang}){
 return <CoverPart read={usePatientCover(patientId)} t={dict[lang]}/>;
}

export function PatientDemographicsCard({patientId,entryId,encounterId,lang}:{patientId:string;entryId?:string|null;encounterId?:string|null;lang:Lang}){
 const t=dict[lang];
 const [summary,setSummary]=useState<Read<PatientSummary>>({phase:"loading"});
 const [allergies,setAllergies]=useState<Read<AllergySummary>>({phase:"loading"});
 const [attempt,setAttempt]=useState(0);
 const cover=usePatientCover(patientId,attempt);
 const url=summaryUrl({entryId,encounterId});
 const retry=useCallback(()=>setAttempt(n=>n+1),[]);

 useEffect(()=>{let live=true;setSummary({phase:"loading"});(async()=>{
  if(!url){setSummary({phase:"none"});return;}
  try{
   const r=await getJson(url);if(!live)return;
   if(r.status!==200){setSummary({phase:failedPhase(r.status)});return;}
   const v=parseSummary(r.body,patientId);
   setSummary(v?{phase:"ready",value:v}:{phase:parseSummary(r.body)?"other":"unavailable"});
  }catch{if(live)setSummary({phase:"unavailable"});}
 })();return()=>{live=false;};},[url,patientId,attempt]);

 useEffect(()=>{let live=true;setAllergies({phase:"loading"});(async()=>{
  const a=allergyUrl(patientId);if(!a){setAllergies({phase:"unavailable"});return;}
  try{
   const r=await getJson(a);if(!live)return;
   if(r.status===503&&(r.body as {code?:string}|null)?.code==="module_not_authorized"){setAllergies({phase:"off"});return;}
   if(r.status!==200){setAllergies({phase:failedPhase(r.status)==="none"?"unavailable":failedPhase(r.status)});return;}
   const v=parseAllergies(r.body);setAllergies(v?{phase:"ready",value:v}:{phase:"unavailable"});
  }catch{if(live)setAllergies({phase:"unavailable"});}
 })();return()=>{live=false;};},[patientId,attempt]);

 const head=<div className={styles.head}><h2><UserRound aria-hidden="true"/>{t.title}</h2>
  {summary.phase!=="loading"&&summary.phase!=="ready"&&<button type="button" className={styles.retry} onClick={retry}><RefreshCw aria-hidden="true"/>{t.retry}</button>}</div>;
 if(summary.phase==="loading")return <section className={styles.card} aria-busy="true">{head}<StateMessage kind="loading" message={t.loading}/></section>;
 if(summary.phase!=="ready"){
  const message=summary.phase==="denied"?t.denied:summary.phase==="login"?t.login:summary.phase==="none"?t.none:summary.phase==="other"?t.other:t.failed;
  return <section className={styles.card}>{head}<StateMessage kind={summary.phase==="none"?"empty":"error"} message={message}/></section>;
 }
 const s=summary.value,d=s.demographics;
 const age=ageLine({ageYears:d.ageYears,ageMonths:ageOf(d.dateOfBirth).ageMonths,ageEstimated:d.ageEstimated},lang)||t.notRecorded;
 const identity=d.identityStatus&&Object.hasOwn(t,d.identityStatus)?t[d.identityStatus as "PROVISIONAL"|"VERIFIED"|"MERGED"]:d.identityStatus??t.notRecorded;
 return <section className={styles.card} aria-label={t.title}>
  {head}
  <dl className={styles.facts}>
   <div><dt>{t.name}</dt><dd>{d.legalName??t.notRecorded}</dd></div>
   <div><dt>{t.age}</dt><dd>{age}</dd></div>
   <div><dt>{t.sex}</dt><dd>{sexLabel(d.administrativeSex,lang)}</dd></div>
   <div><dt>{t.dob}</dt><dd>{d.dateOfBirth?showDate(d.dateOfBirth,lang,"UTC"):t.notRecorded}</dd></div>
   <div><dt><Languages aria-hidden="true" className="icon-sm"/> {t.language}</dt><dd>{d.language??t.notRecorded}</dd></div>
   <div><dt>{t.identity}</dt><dd>{identity}</dd></div>
  </dl>
  <div className={styles.sections}>
   <Attributes s={s} t={t} lang={lang}/>
   <section className={styles.section} aria-label={t.allergies}><h3><TriangleAlert aria-hidden="true"/>{t.allergies}</h3><AllergyPart read={allergies} t={t}/></section>
   <section className={styles.section} aria-label={t.insurance}><h3><ShieldCheck aria-hidden="true"/>{t.insurance}</h3><CoverPart read={cover} t={t}/></section>
  </div>
 </section>;
}

function Attributes({s,t,lang}:{s:PatientSummary;t:Dict;lang:Lang}){
 if(s.attributesStatus!=="available"){
  const message=s.attributesStatus==="not_configured"?t.attrOff:s.attributesStatus==="outside_care_scope"?t.attrScope:t.attrFailed;
  return <section className={styles.section}><h3><MapPin aria-hidden="true"/>{t.address}</h3><StateMessage kind={s.attributesStatus==="not_configured"?"empty":"error"} message={message}/></section>;
 }
 const none=<p className={styles.muted}>{t.notRecorded}</p>;
 return <>
  <section className={styles.section} aria-label={t.occupation}><h3><BriefcaseBusiness aria-hidden="true"/>{t.occupation}</h3>
   {s.occupations?.length?<ul>{s.occupations.map((o,i)=><li key={i}>{o}</li>)}</ul>:none}</section>
  <section className={styles.section} aria-label={t.address}><h3><MapPin aria-hidden="true"/>{t.address}</h3>
   {s.addresses?.length?<ul>{s.addresses.map((a,i)=><li key={i}>{a}</li>)}</ul>:none}</section>
  <section className={styles.section} aria-label={t.contacts}><h3><Phone aria-hidden="true"/>{t.contacts}</h3>
   {s.contacts?.length?<ul>{s.contacts.map((c,i)=><li key={i}><span className={styles.label}>{contactLabel(c,lang)}:</span> {c.value}</li>)}</ul>:none}
   <p className={styles.muted}>{t.contactsHint}</p></section>
  <section className={styles.section} aria-label={t.documents}><h3><IdCard aria-hidden="true"/>{t.documents}</h3>
   {s.identifiers?.length?<ul>{s.identifiers.map((x,i)=><li key={i}><span className={styles.label}>{contactLabel({use:x.type,labelEn:x.labelEn,labelFr:x.labelFr},lang)}:</span> {x.value}{x.issuer?` (${t.issuedBy} ${x.issuer})`:""}</li>)}</ul>:none}
   {!!s.aliases?.length&&<p><span className={styles.label}>{t.aliases}:</span> {s.aliases.join(" · ")}</p>}</section>
 </>;
}

function AllergyPart({read,t}:{read:Read<AllergySummary>;t:Dict}){
 if(read.phase==="loading")return <StateMessage kind="loading" message={t.loading}/>;
 if(read.phase!=="ready")return <StateMessage kind={read.phase==="off"?"empty":"error"} message={read.phase==="off"?t.allergyOff:read.phase==="denied"?t.allergyDenied:read.phase==="login"?t.login:t.allergyFailed}/>;
 const v=read.value;
 const known=v.state==="HAS_ALLERGIES"||v.state==="NO_KNOWN_ALLERGIES";
 return <><p>{known?t[v.state]:<span className={styles.high}><TriangleAlert aria-hidden="true" className="icon-xs"/>{t[v.state]}</span>}</p>{v.items.length>0&&<ul>{v.items.map((a,i)=><li key={i}>{a.substance}{a.criticality==="high"&&<> <span className={styles.high}><TriangleAlert aria-hidden="true" className="icon-xs"/>{t.high}</span></>}</li>)}</ul>}</>;
}

function CoverPart({read,t}:{read:Read<Coverage[]>;t:Dict}){
 if(read.phase==="loading")return <StateMessage kind="loading" message={t.loading}/>;
 if(read.phase!=="ready")return <StateMessage kind="error" message={read.phase==="denied"?t.insuranceDenied:read.phase==="login"?t.login:t.insuranceFailed}/>;
 if(!read.value.length)return <p className={styles.muted}>{t.noCover}</p>;
 return <ul>{read.value.map(c=><li key={c.id}><strong>{c.payer??t.payerUnread}</strong>{c.status?` · ${c.status==="ACTIVE"?t.ACTIVE:c.status==="ENDED"?t.ENDED:c.status}`:""}
  {c.policyRef&&<><br/><span className={styles.label}>{t.policy}:</span> {c.policyRef}</>}{c.memberRef&&<> · <span className={styles.label}>{t.member}:</span> {c.memberRef}</>}
  {(c.from||c.to)&&<><br/><span className={styles.muted}>{c.from?`${t.from} ${c.from}`:""} {c.to?`${t.to} ${c.to}`:""}</span></>}</li>)}</ul>;
}
