"use client";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useRef,useState} from "react";
import Link from "next/link";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {csrfHeader,uuid} from "../../lib/clinical-bff";
import act from "../shared-pickers/actions.module.css";
type Locale="en"|"fr";
/** Same closed set as TriageIntakeService.ARRIVAL_CHANNELS; the server refuses anything else. */
const ARRIVAL=["WALK_IN","APPOINTMENT","REFERRAL","TRANSFER"] as const;
const BIRTH=["UNKNOWN","ESTIMATED_AGE","KNOWN"] as const;
type Arrival=typeof ARRIVAL[number];type Birth=typeof BIRTH[number];
type Done={patientId:string;caseId:string;revision:number;replay:boolean};
const emptyArrival=()=>({arrival:"WALK_IN" as Arrival,birth:"UNKNOWN" as Birth,name:"",dob:"",age:"",lang:"en" as Locale});
const dict={
 en:{title:"Emergency intake",language:"Language",warning:"Creates a PROVISIONAL patient and an arrival triage case in one step. Unknown name or birth date is stored as unknown, never invented. No acuity or priority is assigned here; a different person verifies or merges the identity later.",
  arrival:"Arrival mode",arrivalNames:{WALK_IN:"Walk-in",APPOINTMENT:"Appointment",REFERRAL:"Referral",TRANSFER:"Transfer"} as Record<Arrival,string>,
  birth:"Birth information",birthNames:{UNKNOWN:"Unknown",ESTIMATED_AGE:"Estimated age",KNOWN:"Known date of birth"} as Record<Birth,string>,
  name:"Legal name (leave empty if unknown)",dob:"Date of birth (YYYY-MM-DD)",age:"Estimated age (years)",lang2:"Preferred language",
  submit:"Register provisional patient and open triage case",dispo:"Immediate disposition",openEncounter:"Open emergency encounter",
  blocked:"Unavailable: the encounter command service is not integrated yet, so no emergency encounter or disposition can be recorded from this screen.",
  invalid:"Check the entered values.",ok:"Provisional patient and triage case created.",replay:"This request was already processed; the original result is shown.",
  patient:"Patient (PROVISIONAL)",kase:"Triage case",revision:"Revision",toQueue:"Go to the triage queue",
  firstLook:"Staff can begin the emergency pathway before registration or payment. Use this form to record the arrival.",
  retry:"Retry the original registration",next:"Register a different patient",reconcile:"Check the previous arrival with the intake team before entering that person again.",
  e401:"Hospital sign-in required.",e404:"Your role or scope cannot perform emergency intake.",e503:"Registration is unconfirmed. Retry the original request to finish this arrival.",
  notCertified:"Not clinically certified; synthetic engineering evidence only."},
 fr:{title:"Admission en urgence",language:"Langue",warning:"Crée un patient PROVISOIRE et un dossier de triage d'arrivée en une seule étape. Un nom ou une date de naissance inconnus sont enregistrés comme inconnus, jamais inventés. Aucune acuité ni priorité n'est attribuée ici ; une autre personne vérifiera ou fusionnera l'identité ensuite.",
  arrival:"Mode d'arrivée",arrivalNames:{WALK_IN:"Sans rendez-vous",APPOINTMENT:"Rendez-vous",REFERRAL:"Référence",TRANSFER:"Transfert"} as Record<Arrival,string>,
  birth:"Information de naissance",birthNames:{UNKNOWN:"Inconnue",ESTIMATED_AGE:"Âge estimé",KNOWN:"Date de naissance connue"} as Record<Birth,string>,
  name:"Nom légal (laisser vide si inconnu)",dob:"Date de naissance (AAAA-MM-JJ)",age:"Âge estimé (années)",lang2:"Langue préférée",
  submit:"Enregistrer le patient provisoire et ouvrir le dossier de triage",dispo:"Orientation immédiate",openEncounter:"Ouvrir le séjour d'urgence",
  blocked:"Indisponible : le service de commandes de séjour n'est pas encore intégré ; aucun séjour d'urgence ni orientation ne peut être enregistré depuis cet écran.",
  invalid:"Vérifiez les valeurs saisies.",ok:"Patient provisoire et dossier de triage créés.",replay:"Cette demande a déjà été traitée ; le résultat initial est affiché.",
  patient:"Patient (PROVISOIRE)",kase:"Dossier de triage",revision:"Révision",toQueue:"Aller à la file de triage",
  firstLook:"Le personnel peut engager la prise en charge urgente avant l’enregistrement ou le paiement. Ce formulaire sert à consigner l’arrivée.",
  retry:"Renvoyer la demande initiale",next:"Enregistrer un autre patient",reconcile:"Vérifiez l’arrivée précédente auprès de l’équipe d’accueil avant de réinscrire cette personne.",
  e401:"Connexion hospitalière requise.",e404:"Votre rôle ou périmètre ne permet pas l'admission en urgence.",e503:"L’enregistrement reste à confirmer. Renvoyez la demande initiale pour terminer l’enregistrement de cette arrivée.",
  notCertified:"Non certifié cliniquement ; preuves d'ingénierie synthétiques uniquement."}
} as const;
export function EmergencyIntakeWorkbench(){
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const [f,setF]=useState(emptyArrival);
 const [pending,setPending]=useState<{body:string;csrf:string}|null>(null);
 const sending=useRef(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<"invalid"|"ok"|"replay"|"e401"|"e404"|"e503"|"reconcile"|null>(null),[done,setDone]=useState<Done|null>(null);
 const locked=busy||pending!==null||done!==null;
 const set=<K extends keyof typeof f>(k:K)=>(v:(typeof f)[K])=>{if(!locked)setF(s=>({...s,[k]:v}));};
 const body=()=>{
  const name=f.name.trim();const out:Record<string,unknown>={commandId:crypto.randomUUID(),arrivalMode:f.arrival,birthInformation:f.birth,language:f.lang};
  if(name)out.legalName=name;
  if(f.birth==="KNOWN")out.dateOfBirth=f.dob.trim();
  if(f.birth==="ESTIMATED_AGE")out.estimatedAgeYears=Number(f.age);
  return out;
 };
 const valid=()=>{
  if(f.name.length>200)return false;
  if(f.birth==="KNOWN")return /^\d{4}-\d\d-\d\d$/.test(f.dob.trim())&&Number.isFinite(Date.parse(f.dob.trim()+"T00:00:00Z"));
  if(f.birth==="ESTIMATED_AGE")return /^\d{1,3}$/.test(f.age.trim())&&Number(f.age)<=130;
  return true;
 };
 const submit=async()=>{
  if(sending.current||done)return;
  if(!pending&&!valid()){setNotice("invalid");return;}
  const headers=csrfHeader();
  const csrf=headers["x-synq-ops-csrf"];
  const previous=pending;
  if(previous&&previous.csrf!==csrf){setPending(null);setF(emptyArrival());setNotice("reconcile");return;}
  const request=previous??{body:JSON.stringify(body()),csrf};
  setPending(request);sending.current=true;setBusy(true);setNotice(null);
  try{
   const res=await fetch("/api/clinical/triage/emergency-intake",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...headers},cache:"no-store",credentials:"same-origin",redirect:"error",body:request.body});
   let value:Record<string,unknown>|null=null;
   try{value=await res.json();}catch{value=null;}
   if(csrfHeader()["x-synq-ops-csrf"]!==csrf){setPending(null);setF(emptyArrival());setNotice("reconcile");return;}
   if(res.status===200&&value&&typeof value.patientId==="string"&&uuid.test(value.patientId)&&typeof value.caseId==="string"&&uuid.test(value.caseId)&&typeof value.revision==="number"&&Number.isSafeInteger(value.revision)&&value.revision>0&&value.identityStatus==="PROVISIONAL"&&value.stage==="ARRIVED"&&typeof value.replay==="boolean"){
    setDone({patientId:value.patientId,caseId:value.caseId,revision:value.revision,replay:value.replay});
    setNotice(value.replay?"replay":"ok");setPending(null);
   }else if(res.status===401||res.status===403||res.status===404){
    setPending(null);setF(emptyArrival());setNotice(previous?"reconcile":res.status===401?"e401":"e404");
   }else if((res.status===400||res.status===422)&&!previous){
    setPending(null);setNotice("invalid");
   }else setNotice("e503");
  }catch{setNotice("e503");}
  finally{sending.current=false;setBusy(false);}
 };
 const nextPatient=()=>{
  if(sending.current)return;
  if(pending&&!window.confirm(t.reconcile))return;
  setPending(null);setDone(null);setNotice(null);setF(emptyArrival());
 };
 return <main className={styles.root} lang={lang} data-screen-id="M03-S02">
  <div className={styles.head}><div><h1>{t.title}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.firstLook} {t.warning}</p>
  <form className={styles.panel} onSubmit={e=>{e.preventDefault();void submit();}} noValidate>
   <fieldset disabled={locked} style={{border:0,padding:0,margin:0,minWidth:0}}><legend>{t.title}</legend><div className={styles.grid}>
    <label className={styles.field} htmlFor="ei-arrival">{t.arrival}<select id="ei-arrival" value={f.arrival} onChange={e=>set("arrival")(e.target.value as Arrival)}>{ARRIVAL.map(x=><option key={x} value={x}>{t.arrivalNames[x]}</option>)}</select></label>
    <label className={styles.field} htmlFor="ei-birth">{t.birth}<select id="ei-birth" value={f.birth} onChange={e=>set("birth")(e.target.value as Birth)}>{BIRTH.map(x=><option key={x} value={x}>{t.birthNames[x]}</option>)}</select></label>
    <label className={styles.field} htmlFor="ei-name">{t.name}<input id="ei-name" value={f.name} maxLength={200} spellCheck={false} autoComplete="off" onChange={e=>set("name")(e.target.value)}/></label>
    {f.birth==="KNOWN"&&<label className={styles.field} htmlFor="ei-dob">{t.dob}<input id="ei-dob" value={f.dob} inputMode="numeric" autoComplete="off" onChange={e=>set("dob")(e.target.value)}/></label>}
    {f.birth==="ESTIMATED_AGE"&&<label className={styles.field} htmlFor="ei-age">{t.age}<input id="ei-age" value={f.age} inputMode="numeric" autoComplete="off" onChange={e=>set("age")(e.target.value)}/></label>}
    <label className={styles.field} htmlFor="ei-lang">{t.lang2}<select id="ei-lang" value={f.lang} onChange={e=>set("lang")(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label>
    <label className={styles.field} htmlFor="ei-disp">{t.dispo}<select id="ei-disp" disabled aria-describedby="ei-blocked"><option value="">-</option></select></label>
   </div></fieldset>
   <div className={styles.actions}>
    {!done&&<button type="submit" disabled={busy}>{pending?t.retry:t.submit}</button>}
    {!busy&&(pending||done)&&<button className={act.secondary} type="button" onClick={nextPatient}>{t.next}</button>}
    <button type="button" disabled aria-disabled="true" aria-describedby="ei-blocked">{t.openEncounter}</button>
   </div>
   <p id="ei-blocked" className={styles.footer}>{t.blocked}</p>
  </form>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{t[notice]}</p>}</div>
  {done&&<div className={styles.panel}><dl>
   <dt>{t.patient}</dt><dd>{done.patientId}</dd><dt>{t.kase}</dt><dd>{done.caseId}</dd><dt>{t.revision}</dt><dd>{done.revision}</dd></dl>
   <p><Link href={screenPath("M03-S01")}>{t.toQueue}</Link></p></div>}
  <p className={styles.footer}>{t.notCertified}</p>
 </main>;
}
