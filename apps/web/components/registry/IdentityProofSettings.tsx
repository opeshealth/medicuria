"use client";
import {clientIntents,requestIntent} from "../../lib/uuid";
import {refusedMessage} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import {bff} from "../../lib/clinical-bff";
import {codeFromWords} from "../../lib/signing/codes";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {Save} from "lucide-react";
import ps from "./patient-search.module.css";

/** M01-S06. Facility settings for identity proofs. The service checks the bounds, keeps every version and applies a change to the next proof. */
type Locale="en"|"fr";
export const PURPOSES=["BOOK","WAITLIST","ARRIVAL"] as const,KINDS=["DEMOGRAPHICS","MRN","DOCUMENT","GUARDIAN","PROVISIONAL_RECORD"] as const;
export type ProofSettings={version:number;verifiedDays:number;provisionalDays:number;presentMinutes:number;intakeMinutes:number;verifiedPurposes:string;evidenceKinds:string;documentTypes:string;registrarMayProve:boolean;changedAt:string|null};
export const documentTypes=(s:string)=>s.split("\n").map(l=>l.split("|")).filter(p=>p.length===3).map(([code,en,fr])=>({code,en,fr}));
const dict={
 en:{title:"Identity proof settings",note:"These values apply to this facility from the next proof. Every change is recorded.",verifiedDays:"Days a proof of a verified identity stays valid (1 to 365)",provisionalDays:"Days a proof of a provisional identity stays valid (1 to 30)",
  presentMinutes:"Minutes to present a new proof (2 to 15)",intakeMinutes:"Minutes to book with a presented proof (5 to 60)",needVerified:"Only a verified identity is accepted for",kinds:"Accepted checks",types:"Accepted documents, one per line: CODE|English name|French name",registrar:"The person who registered the patient may also confirm the identity for a booking. Off: a colleague must do it.",
  purposes:{BOOK:"Booking",WAITLIST:"Waitlist",ARRIVAL:"Arrival"},kindNames:{DEMOGRAPHICS:"Name and date of birth",MRN:"Recorded number",DOCUMENT:"Identity document",GUARDIAN:"Parent, guardian or next of kin",PROVISIONAL_RECORD:"Newborn, unidentified or undocumented"},
  why:"Reason (a few words)",save:"Save settings",invalid:"Check the values and give the reason.",saved:"Settings saved.",asked:"Asked for. Nothing changes until another person makes the same change here.",stale:"Someone else changed the settings. The current values were loaded again.",refused:"Refused: ",denied:"Your role cannot view these settings.",fail:"Settings unavailable.",version:"Version",standard:"standard values"},
 fr:{title:"Paramètres des preuves d'identité",note:"Ces valeurs s'appliquent à cet établissement dès la prochaine preuve. Chaque modification est enregistrée.",verifiedDays:"Jours de validité d'une preuve d'identité vérifiée (1 à 365)",provisionalDays:"Jours de validité d'une preuve d'identité provisoire (1 à 30)",
  presentMinutes:"Minutes pour présenter une nouvelle preuve (2 à 15)",intakeMinutes:"Minutes pour réserver avec une preuve présentée (5 à 60)",needVerified:"Seule une identité vérifiée est acceptée pour",kinds:"Contrôles acceptés",types:"Documents acceptés, un par ligne : CODE|Nom anglais|Nom français",registrar:"La personne qui a enregistré le patient peut aussi confirmer son identité pour une réservation. Désactivé : un collègue doit le faire.",
  purposes:{BOOK:"Réservation",WAITLIST:"Liste d'attente",ARRIVAL:"Arrivée"},kindNames:{DEMOGRAPHICS:"Nom et date de naissance",MRN:"Numéro enregistré",DOCUMENT:"Pièce d'identité",GUARDIAN:"Parent, tuteur ou proche",PROVISIONAL_RECORD:"Nouveau-né, non identifié ou sans papiers"},
  why:"Motif (quelques mots)",save:"Enregistrer les paramètres",invalid:"Vérifiez les valeurs et indiquez le motif.",saved:"Paramètres enregistrés.",asked:"Demande envoyée. Rien ne change tant qu’une autre personne ne fait pas la même modification ici.",stale:"Une autre personne a modifié les paramètres. Les valeurs actuelles ont été rechargées.",refused:"Refusé : ",denied:"Votre rôle ne permet pas de voir ces paramètres.",fail:"Paramètres indisponibles.",version:"Version",standard:"valeurs standard"}
} as const;
const NUMBERS=["verifiedDays","provisionalDays","presentMinutes","intakeMinutes"] as const;
/** The hospital's rules for identity proofs. A change needs a reason and the version that was read. */
export function IdentityProofSettings({lang}:{lang:Locale}){
 useFacilityProfile();
 const t=dict[lang];
 const [s,setS]=useState<ProofSettings|null>(null),[why,setWhy]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{
  const r=await bff<ProofSettings>("registry","GET","identity-proof-settings");
  if(r.ok)setS(r.data);else{setS(null);setNote(r.status===403?t.denied:t.fail);}
 },[t]);
 useEffect(()=>{void load();},[load]);
 const save=async()=>{
  if(!s||busy)return;
  if(!codeFromWords(why)||NUMBERS.some(k=>!Number.isInteger(s[k])||s[k]<1)||!s.evidenceKinds){setNote(t.invalid);return;}
  setBusy(true);setNote("");
  try{
   const {version,changedAt:_,...values}=s;
   // One commandId per intent: a retry after a lost answer replays the original result instead of reporting a false "changed by someone else".
   const plain={expectedVersion:version,...values,reasonCode:codeFromWords(why)},intent=requestIntent("POST","registry/identity-proof-settings",plain),commandId=clientIntents.id(intent);
   const r=await bff("registry","POST","identity-proof-settings",{body:{commandId,...plain},idempotencyKey:commandId});
   clientIntents.settle(intent,r.status);
   if(r.ok){setWhy("");await load();setNote(r.status===202?t.asked:t.saved);}
   else if(r.error==="stale_revision"){await load();setNote(t.stale);}
   else setNote(r.error==="invalid_settings"?t.invalid:refusedMessage(t.refused,r.error,lang));
  }finally{setBusy(false);}
 };
 const boxes=(key:"verifiedPurposes"|"evidenceKinds",all:readonly string[],names:Record<string,string>,legend:string)=>s&&<fieldset><legend>{legend}</legend>{all.map(v=>{const on=s[key].split(",").includes(v);
  return <label key={v} style={{display:"block"}}><input type="checkbox" checked={on} onChange={()=>setS({...s,[key]:all.filter(x=>x===v?!on:s[key].split(",").includes(x)).join(",")})}/> {names[v]}</label>;})}</fieldset>;
 return <section className={styles.panel} aria-labelledby="ps-title" data-m01-proof-settings=""><h2 id="ps-title">{t.title}</h2><p className={styles.muted}>{t.note}</p>
  <p role="status" aria-live="polite">{note}</p>
  {s&&<><p>{t.version} {s.version}{s.changedAt?" · "+showTime(s.changedAt):" · "+t.standard}</p>
   <div className={styles.grid}>{NUMBERS.map(k=><label key={k} className={styles.field} htmlFor={"ps-"+k}>{t[k]}<input id={"ps-"+k} type="number" min={1} value={s[k]||""} onChange={e=>setS({...s,[k]:Number(e.target.value)})}/></label>)}</div>
   {boxes("verifiedPurposes",PURPOSES,t.purposes,t.needVerified)}{boxes("evidenceKinds",KINDS,t.kindNames,t.kinds)}
   <label style={{display:"block"}}><input type="checkbox" checked={s.registrarMayProve} onChange={e=>setS({...s,registrarMayProve:e.target.checked})}/> {t.registrar}</label>
   <label className={styles.field} htmlFor="ps-types">{t.types}<textarea id="ps-types" rows={7} maxLength={4000} spellCheck={false} value={s.documentTypes} onChange={e=>setS({...s,documentTypes:e.target.value})}/></label>
   <div className={styles.grid}><label className={styles.field} htmlFor="ps-why">{t.why}<input id="ps-why" value={why} maxLength={64} autoComplete="off" onChange={e=>setWhy(e.target.value)}/></label></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void save()}><Save className={ps.icon} size={20} aria-hidden="true"/>{t.save}</button></div></>}
 </section>;
}
