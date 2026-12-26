"use client";
/** Patient card at the top of the consultation page (2-doctor.html). It joins separate reads: queue, registry, insurance, blood bank and Health ID
 * link. The Health ID comes from the link of the health programmes service and is never made up here. */
import {useEffect,useId,useMemo,useState} from "react";
import qrcode from "qrcode-generator";
import {AlertTriangle,BedDouble,Camera,ClipboardList,LayoutGrid,ListOrdered,ShieldAlert,ShieldCheck,User} from "lucide-react";
import {failedPhase,parseCoverages,parseSummary,summaryUrl,type Coverage,type PatientSummary,type SummaryPhase} from "../../lib/consultation/patient-summary.mjs";
import {bloodGroupOf,sinceText,initials,maskPhone,patientQrPayload,phoneOf,recordNumber,visitFromQueue,type BloodGroup,type QueueVisit} from "../../lib/consultation/patient-card.mjs";
import {QUEUE_API} from "../../lib/consultation/queue-client";
import {sexShort} from "../../lib/registry/patient-search";
import {api as insuranceApi} from "../../lib/insurance/client";
import {api as bloodBankApi} from "../../lib/blood-bank/client";
import {showTime} from "../../lib/facility-profile";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {stateLabel} from "../../lib/clinical/server-message";
import {allergyGapWords,allergyWords} from "../../lib/allergies/allergy-reading.mjs";
import styles from "./patient-summary-card.module.css";

/**
 * Owner request 2026-12-12: one card at the top of the clinical workspace with everything a doctor checks first - photo, name, age, sex,
 * date of birth, record number, blood group, Health ID, phone, payer, where and when this visit started, its triage priority and doctor,
 * allergies and active problems - and a QR code that opens the record. Each fact is its own authorised read; a read that failed says
 * "not read", never "none". The blood group counts only once the laboratory verified it (blood bank, M15). Photos are not stored yet.
 */
type Lang="en"|"fr";
type Read<T>={phase:"loading"}|{phase:"ready";value:T}|{phase:SummaryPhase};
export type CardAllergy={label:string;high:boolean};

const T={
 en:{card:"Patient summary",photo:"Photo",addPhoto:"Add photo",addPhotoShort:"Add photo",photoLater:"Patient photos cannot be stored yet. This will come with photo storage in the patient record.",
  est:"est.",bloodGroup:"Blood group",notTyped:"Not typed",groupConflict:"Results disagree: ask the laboratory",
  healthId:"Health ID",phone:"Phone",payer:"Payer",thisVisit:"This visit",arrived:"Arrived",priority:"Triage priority",doctor:"Doctor",
  notLinked:"Not linked",linkWaits:"waiting for approval",notRecorded:"Not recorded",notRead:"Not read",loading:"Reading…",selfPay:"No insurance recorded",emergency:"Emergency",noPriority:"No priority yet",
  allergy:"Allergy",highRisk:"high risk",noKnownAllergy:"No known allergies",allergyUnread:"Allergies not read: check before prescribing",allergyNotAssessed:"Allergies not yet assessed",
  fullRecord:"Full record",stepView:"Step view",onePage:"One page",birth:"Date of birth",mrn:"MRN",age:"years",moreAllergies:"+{n} more",
  problem:"Problem",scan:"Scan to open",qrAlt:"QR code that opens this patient's record",nameUnread:"Name not read"},
 fr:{card:"Résumé du patient",photo:"Photo",addPhoto:"Ajouter une photo",addPhotoShort:"Ajouter",photoLater:"Les photos des patients ne peuvent pas encore être enregistrées. Elles viendront avec le stockage des photos du dossier.",
  est:"estimé",bloodGroup:"Groupe sanguin",notTyped:"Non déterminé",groupConflict:"Résultats discordants : voir le laboratoire",
  healthId:"Identifiant santé",phone:"Téléphone",payer:"Payeur",thisVisit:"Cette consultation",arrived:"Arrivée",priority:"Priorité de triage",doctor:"Médecin",
  notLinked:"Non lié",linkWaits:"en attente d’approbation",notRecorded:"Non renseigné",notRead:"Non lu",loading:"Lecture…",selfPay:"Aucune assurance enregistrée",emergency:"Urgence",noPriority:"Pas encore de priorité",
  allergy:"Allergie",highRisk:"risque élevé",noKnownAllergy:"Aucune allergie connue",allergyUnread:"Allergies non lues : vérifier avant de prescrire",allergyNotAssessed:"Allergies non encore évaluées",
  fullRecord:"Dossier complet",stepView:"Vue par étapes",onePage:"Une page",birth:"Date de naissance",mrn:"N° de dossier",age:"ans",moreAllergies:"+{n} autres",
  problem:"Problème",scan:"Scanner pour ouvrir",qrAlt:"Code QR qui ouvre le dossier de ce patient",nameUnread:"Nom non lu"},
} as const;

async function getJson(url:string):Promise<{status:number;body:unknown}>{
 const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
 let body:unknown=null;try{body=await r.json();}catch{body=null;}
 return {status:r.status,body};
}
/** A birth date is a calendar day, not an instant: shown day/month/year as registered, never shifted by a time zone. */
const birthDate=(iso:string)=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(iso);return m?`${m[3]}/${m[2]}/${m[1]}`:iso;};
const phaseOf=(status:number):SummaryPhase=>failedPhase(status)==="none"?"unavailable":failedPhase(status);

/** Draws the card for one visit. Each fact is asked separately, so one refused read leaves the other facts on screen and says "not read" in its own
 * place. */
export function PatientSummaryCard({patientId,encounterId,entryId,lang,place,allergies,allergyState,problems,nameHint,stage,view,onView,complaint,waiting}:{
 patientId:string;encounterId:string;entryId?:string|null;lang:Lang;
 /** Where the patient is when the queue does not say: ward and bed, or "outpatient". */
 place?:string;
 /** Active allergies; null while reading. */
 allergies:CardAllergy[]|null;
 /** The allergy service's assessment state; "" when the read failed. */
 allergyState:string|null;
 /** Active diagnoses of this visit, by name. */
 problems:string[];
 /** The name the identity list already holds, used while the summary is read. */
 nameHint?:string;
 /** The visit's stage from the encounter service (for example ACTIVE), shown beside the name. */
 stage?:string;
 /** On the consultation page the band switches the page: one page, step by step, or the full record. Without it Full record opens the details here. */
 view?:"one"|"steps"|"record";onView?:(v:"one"|"steps"|"record")=>void;
 /** Why the patient came, as triage wrote it. */
 complaint?:string;
 /** What this visit waits for, in words (an admission that was asked for), shown in the band. */
 waiting?:string;
}){
 const t=T[lang];
 const staff=useStaffNames();
 // What this job may not read is not asked for, and its line is left out: "Not read" would look like a fault.
 const mayCover=useMayRead("patientCover"),mayInsurers=useMayRead("insurers"),mayHealthId=useMayRead("healthIds");
 const [summary,setSummary]=useState<Read<PatientSummary>>({phase:"loading"});
 const [cover,setCover]=useState<Read<Coverage[]>>({phase:"loading"});
 const [blood,setBlood]=useState<Read<BloodGroup>>({phase:"loading"});
 const [visit,setVisit]=useState<Read<QueueVisit|null>>({phase:"loading"});
 const [photoNote,setPhotoNote]=useState(false);
 // The clock for "arrived … ago": moves on every minute while the page is open.
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),60_000);return()=>clearInterval(id);},[]);

 useEffect(()=>{let live=true;setSummary({phase:"loading"});(async()=>{
  const url=summaryUrl({entryId,encounterId});
  if(!url){setSummary({phase:"none"});return;}
  try{const r=await getJson(url);if(!live)return;
   if(r.status!==200){setSummary({phase:phaseOf(r.status)});return;}
   const v=parseSummary(r.body,patientId);setSummary(v?{phase:"ready",value:v}:{phase:"unavailable"});
  }catch{if(live)setSummary({phase:"unavailable"});}
 })();return()=>{live=false;};},[patientId,encounterId,entryId]);

 useEffect(()=>{if(!mayCover)return;let live=true;setCover({phase:"loading"});(async()=>{
  const [rows,payers]=await Promise.all([insuranceApi<unknown[]>("GET","coverages",{query:{patientRef:patientId.toLowerCase(),limit:10}}),mayInsurers?insuranceApi<unknown[]>("GET","payers",{query:{limit:100}}):null]);
  if(!live)return;
  if(!rows.ok){setCover({phase:phaseOf(rows.status)});return;}
  const v=parseCoverages(rows.data,payers?.ok?payers.data:[]);setCover(v?{phase:"ready",value:v}:{phase:"unavailable"});
 })();return()=>{live=false;};},[patientId,mayCover,mayInsurers]);

 useEffect(()=>{let live=true;setBlood({phase:"loading"});(async()=>{
  const r=await bloodBankApi<unknown>("GET","lab-results",{query:{limit:200}});
  if(!live)return;
  if(!r.ok){setBlood({phase:phaseOf(r.status)});return;}
  const v=bloodGroupOf(r.data,patientId);setBlood(v?{phase:"ready",value:v}:{phase:"unavailable"});
 })();return()=>{live=false;};},[patientId]);

 useEffect(()=>{let live=true;setVisit({phase:"loading"});(async()=>{
  try{const r=await getJson(QUEUE_API);if(!live)return;
   if(r.status!==200){setVisit({phase:phaseOf(r.status)});return;}
   setVisit({phase:"ready",value:visitFromQueue(r.body,{entryId,patientId,encounterId})});
  }catch{if(live)setVisit({phase:"unavailable"});}
 })();return()=>{live=false;};},[patientId,encounterId,entryId]);

 // The Health ID is a link to OHN kept by the identity service, not a patient identifier of the registry. Without the right to read it the card says so.
 const [link,setLink]=useState<Read<{id:string;waits:boolean}|null>>({phase:"loading"});
 useEffect(()=>{if(!mayHealthId)return;let live=true;setLink({phase:"loading"});void (async()=>{
  try{
   const r=await getJson("/api/programmes/proxy/identity/health-id-links?patientRef="+encodeURIComponent(patientId));
   if(!live)return;
   const items=(r.body as {items?:{patientRef?:string;healthId?:string|null;status?:string}[]}|null)?.items;
   if(r.status!==200||!Array.isArray(items)){setLink({phase:r.status===200?"unavailable":phaseOf(r.status)});return;}
   const x=items.find(i=>String(i.patientRef).toLowerCase()===patientId.toLowerCase()&&i.healthId);
   setLink({phase:"ready",value:x?{id:String(x.healthId),waits:x.status==="PROPOSED"}:null});
  }catch{if(live)setLink({phase:"unavailable"});}
 })();return()=>{live=false;};},[patientId,mayHealthId]);
 const [open,setOpen]=useState(false),detailsId=useId(),full=view?view==="record":open;
 const qr=useMemo(()=>{
  const payload=patientQrPayload(patientId);if(!payload)return null;
  const code=qrcode(0,"M");code.addData(payload);code.make();return code.createDataURL(4,0);
 },[patientId]);

 const d=summary.phase==="ready"?summary.value.demographics:null;
 const name=d?.legalName??nameHint??(summary.phase==="loading"?t.loading:t.nameUnread);
 const pending=(r:{phase:string})=>r.phase==="loading"?t.loading:t.notRead;
 const facts=[
  // The drawn order: sex, age, record number, why the patient came. The date of birth and the visit's state are in the details.
  sexShort(d?.administrativeSex,lang)||null,
  d?.ageYears!=null?`${d.ageYears} ${t.age}${d.ageEstimated?` (${t.est})`:""}`:null,
  recordNumber(patientId)?`${t.mrn} ${recordNumber(patientId)}`:null,
  complaint||null,
 ].filter(Boolean).join(" · ");
 const contacts=summary.phase==="ready"?summary.value.contacts:null;
 const attrRead=summary.phase==="ready"&&summary.value.attributesStatus==="available";
 const healthId=link.phase==="ready"&&link.value?link.value.id+(link.value.waits?" ("+t.linkWaits+")":""):link.phase==="ready"?t.notLinked:pending(link);
 const phone=summary.phase!=="ready"?pending(summary):!attrRead?t.notRead:maskPhone(phoneOf(contacts))??t.notRecorded;
 const active=cover.phase==="ready"?cover.value.filter(c=>(c.status??"").toUpperCase()==="ACTIVE"):[];
 const payer=cover.phase!=="ready"?pending(cover):active.length?active.map(c=>c.payer??c.policyRef??"—").join(", "):t.selfPay;
 const v=visit.phase==="ready"?visit.value:null;
 const visitPlace=v?(lang==="fr"?v.pointFr??v.pointEn:v.pointEn??v.pointFr)??place??t.notRecorded:visit.phase==="loading"?t.loading:place??t.notRead;
 const ago=v?.queuedAt?sinceText(v.queuedAt,now,lang):null;
 const arrived=v?.queuedAt?showTime(v.queuedAt)+(ago?" · "+ago:""):visit.phase==="loading"?t.loading:t.notRecorded;
 const priority=v?(v.emergency?t.emergency:(lang==="fr"?v.priorityFr??v.priorityEn:v.priorityEn??v.priorityFr)??t.noPriority):visit.phase==="loading"?t.loading:t.notRecorded;
 const doctor=v?.startedBy?staffName(staff,v.startedBy,lang):visit.phase==="loading"?t.loading:t.notRecorded;

 const groupCell=blood.phase!=="ready"?<span>{pending(blood)}</span>
  :blood.value.kind==="typed"?<span>{blood.value.group}</span>
  :blood.value.kind==="conflict"?<span className={styles.warn}><AlertTriangle aria-hidden="true"/>{t.groupConflict}</span>
  :<span className={styles.warn}>{t.notTyped}</span>;

 // FINAL-doctor.html (13 Dec): the patient band (avatar, name, the facts line, the allergy pill, Full record). Everything the card held before
 // opens under the band with Full record; the allergy state is always in the band.
 const list=allergies??[];
 // Why no substance is named, in words; "no known allergies" only for that exact answer. A state nobody defined counts as not read.
 const allergyGap=allergyState==="NOT_ASSESSED"?t.allergyNotAssessed:allergyState==="UNKNOWN"?allergyGapWords("incomplete",lang):allergyState==="HAS_ALLERGIES"?allergyWords({status:"present",summary:""},lang):t.allergyUnread;
 const allergyPill=list.length>0?<span className={styles.pill} data-tone="urgent"><AlertTriangle aria-hidden="true"/>{t.allergy}: {list[0].label}{list[0].high?` (${t.highRisk})`:""}{list.length>1?" "+t.moreAllergies.replace("{n}",String(list.length-1)):""}</span>
  :allergies&&allergyState==="NO_KNOWN_ALLERGIES"?<span className={styles.pill} data-tone="good"><ShieldCheck aria-hidden="true"/>{t.noKnownAllergy}</span>
  :allergyState===null?<span className={styles.pill}>{t.allergy}: {t.loading}</span>
  :<span className={styles.pill} data-tone={allergyState==="NOT_ASSESSED"||allergyState==="UNKNOWN"?"warning":"urgent"}><ShieldAlert aria-hidden="true"/>{allergyGap}</span>;
 return <section className={styles.card} aria-label={t.card} data-patient-summary-card data-full={full||undefined}>
  <div className={styles.band}>
   <span className={styles.avatar} aria-hidden="true"><User/></span>
   <div className={styles.bandText}>
    <h2 className={styles.bandName}>{name}</h2>
    <span className={styles.bandFacts}>{facts}</span>
   </div>
   {v&&(v.emergency||priority!==t.noPriority)&&<span className={styles.pill} data-tone={v.emergency||/^(urgent|urgence|emergency|très urgent|very urgent|immédiat|immediate)/i.test(priority)?"urgent":undefined} data-band-priority="">{priority}</span>}
   {allergyPill}
   {waiting&&<span className={styles.pill} data-tone="warning" data-band-waiting=""><BedDouble aria-hidden="true"/>{waiting}</span>}
   <span className={styles.bandSpace}/>
   <button type="button" className={styles.bandButton} aria-expanded={full} aria-controls={detailsId} onClick={()=>{if(onView)onView(full?"one":"record");else setOpen(x=>!x);}}><User aria-hidden="true"/>{t.fullRecord}</button>
   {onView&&<button type="button" className={styles.bandButton} data-step-view="" onClick={()=>onView(view==="steps"?"one":"steps")}>{view==="steps"?<LayoutGrid aria-hidden="true"/>:<ListOrdered aria-hidden="true"/>}{view==="steps"?t.onePage:t.stepView}</button>}
  </div>
  {full&&<div id={detailsId} className={styles.details}>
  <div className={styles.photo}>
   <div className={styles.portrait} role="img" aria-label={t.photo+": "+name}><span aria-hidden="true">{initials(d?.legalName??nameHint)}</span></div>
   <button type="button" className={"sm "+styles.photoButton} aria-expanded={photoNote} aria-label={t.addPhoto} onClick={()=>setPhotoNote(x=>!x)}><Camera aria-hidden="true"/>{t.addPhotoShort}</button>
  </div>
  <div className={styles.main}>
   {stage&&<p className={styles.name}><span className={styles.stage} data-stage={stage}><span className={styles.dot} aria-hidden="true"/>{stateLabel(stage,lang)}</span></p>}
   {photoNote&&<p className={styles.note} role="status">{t.photoLater}</p>}
   <dl className={styles.grid}>
    <div><dt>{t.birth}</dt><dd>{d?.dateOfBirth?birthDate(d.dateOfBirth):summary.phase==="ready"?t.notRecorded:pending(summary)}</dd></div>
    <div><dt>{t.bloodGroup}</dt><dd data-blood-group={blood.phase==="ready"?blood.value.kind:blood.phase}>{groupCell}</dd></div>
    {mayHealthId&&<div><dt>{t.healthId}</dt><dd>{healthId}</dd></div>}
    <div><dt>{t.phone}</dt><dd>{phone}</dd></div>
    {mayCover&&<div><dt>{t.payer}</dt><dd>{payer}</dd></div>}
    <div><dt>{t.thisVisit}</dt><dd>{visitPlace}</dd></div>
    <div><dt>{t.arrived}</dt><dd>{arrived}</dd></div>
    <div><dt>{t.priority}</dt><dd className={v?.emergency?styles.urgent:undefined}>{priority}</dd></div>
    <div><dt>{t.doctor}</dt><dd>{doctor}</dd></div>
   </dl>
   {/* The band above says the allergy state (none known, not read, the first allergy); only what it does not say is listed here. */}
   {(list.length>1||problems.length>0)&&<ul className={styles.tags} aria-label={(list.length>1?t.allergy+", ":"")+t.problem}>
    {list.slice(1).map(a=><li key={a.label} className={styles.tag+" "+styles.tagDanger}><AlertTriangle aria-hidden="true"/>{t.allergy}: {a.label}{a.high?` (${t.highRisk})`:""}</li>)}
    {problems.map(p=><li key={p} className={styles.tag}><ClipboardList aria-hidden="true"/>{p}</li>)}
   </ul>}
  </div>
  {qr&&<figure className={styles.qr}>
   {/* eslint-disable-next-line @next/next/no-img-element -- a generated data URL, nothing to optimise */}
   <img src={qr} alt={t.qrAlt} width={84} height={84}/>
   <figcaption>{t.scan}</figcaption>
  </figure>}
  </div>}
 </section>;
}
