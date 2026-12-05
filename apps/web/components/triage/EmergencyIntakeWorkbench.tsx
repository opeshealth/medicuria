"use client";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import styles from "./EmergencyIntakeWorkbench.module.css";
import {csrfHeader,uuid} from "../../lib/clinical-bff";
import act from "../shared-pickers/actions.module.css";
type Locale="en"|"fr";
/** Same closed set as TriageIntakeService.ARRIVAL_CHANNELS; the server refuses anything else; add modes there first. */
const ARRIVAL=["WALK_IN","APPOINTMENT","REFERRAL","TRANSFER"] as const;
const ARRIVAL_ORDER=["WALK_IN","REFERRAL","TRANSFER","APPOINTMENT"] as const;
const BIRTH=["UNKNOWN","ESTIMATED_AGE","KNOWN"] as const;
type Arrival=typeof ARRIVAL[number];type Birth=typeof BIRTH[number];
type Done={patientId:string;caseId:string;revision:number;replay:boolean};
type Notice="invalid"|"ok"|"replay"|"e401"|"e404"|"e503"|"reconcile";
const emptyArrival=()=>({arrival:"WALK_IN" as Arrival,birth:"UNKNOWN" as Birth,name:"",dob:"",age:"",lang:"en" as Locale});
const dict={
 en:{title:"Emergency intake",language:"Language",
  firstLook:"Staff can begin the emergency pathway before registration or payment. Use this form to record the arrival.",
  lead:"Unknown name or birth date is recorded as unknown. Acuity is set in the triage assessment, not here.",
  arrival:"Arrival mode",arrivalNames:{WALK_IN:"Walk-in",APPOINTMENT:"Appointment",REFERRAL:"Referral",TRANSFER:"Transfer"} as Record<Arrival,string>,
  birth:"Date of birth",birthNames:{UNKNOWN:"Unknown",ESTIMATED_AGE:"Estimated age",KNOWN:"Known"} as Record<Birth,string>,
  name:"Name",nameHint:"Leave empty if unknown",dob:"Date of birth",dobHint:"YYYY-MM-DD",age:"Estimated age (years)",lang2:"Patient's preferred language",
  submit:"Register emergency arrival",sending:"Registering…",
  invalid:"Check the date of birth or estimated age.",ok:"Emergency arrival registered.",replay:"This arrival was already registered; the original result is shown.",
  resultTitle:"Arrival registered",provisional:"Provisional identity",patient:"Provisional patient ID",kase:"Triage case ID",
  copy:"Copy",copied:"Copied",assess:"Start triage assessment",assessHint:"Enter these IDs on the assessment screen.",toQueue:"Triage queue",
  retry:"Retry the original registration",next:"Register a different patient",reconcile:"Check the previous arrival with the intake team before entering that person again.",
  e401:"Your session has ended. Sign in again.",e404:"You do not have access to emergency intake.",e503:"Registration is unconfirmed. Retry the original request to finish this arrival."},
 fr:{title:"Admission en urgence",language:"Langue",
  firstLook:"Le personnel peut engager la prise en charge urgente avant l’enregistrement ou le paiement. Ce formulaire sert à consigner l’arrivée.",
  lead:"Un nom ou une date de naissance inconnus sont enregistrés comme inconnus. L’acuité est fixée lors de l’évaluation de triage, pas ici.",
  arrival:"Mode d'arrivée",arrivalNames:{WALK_IN:"Sans rendez-vous",APPOINTMENT:"Rendez-vous",REFERRAL:"Référence",TRANSFER:"Transfert"} as Record<Arrival,string>,
  birth:"Date de naissance",birthNames:{UNKNOWN:"Inconnue",ESTIMATED_AGE:"Âge estimé",KNOWN:"Connue"} as Record<Birth,string>,
  name:"Nom",nameHint:"Laisser vide si inconnu",dob:"Date de naissance",dobHint:"AAAA-MM-JJ",age:"Âge estimé (années)",lang2:"Langue préférée du patient",
  submit:"Enregistrer l’arrivée en urgence",sending:"Enregistrement…",
  invalid:"Vérifiez la date de naissance ou l’âge estimé.",ok:"Arrivée en urgence enregistrée.",replay:"Cette arrivée était déjà enregistrée ; le résultat initial est affiché.",
  resultTitle:"Arrivée enregistrée",provisional:"Identité provisoire",patient:"ID patient provisoire",kase:"ID du dossier de triage",
  copy:"Copier",copied:"Copié",assess:"Commencer l’évaluation de triage",assessHint:"Saisissez ces identifiants sur l’écran d’évaluation.",toQueue:"File de triage",
  retry:"Renvoyer la demande initiale",next:"Enregistrer un autre patient",reconcile:"Vérifiez l’arrivée précédente auprès de l’équipe d’accueil avant de réinscrire cette personne.",
  e401:"Votre session a expiré. Reconnectez-vous.",e404:"Vous n’avez pas accès à l’admission en urgence.",e503:"L’enregistrement reste à confirmer. Renvoyez la demande initiale pour terminer l’enregistrement de cette arrivée."}
} as const;
const ERRORS=new Set<Notice>(["invalid","e401","e404","e503","reconcile"]);
export function EmergencyIntakeWorkbench(){
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const [f,setF]=useState(emptyArrival);
 const [pending,setPending]=useState<{body:string;csrf:string}|null>(null);
 const sending=useRef(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice|null>(null),[done,setDone]=useState<Done|null>(null);
 const [copied,setCopied]=useState<string|null>(null);
 const resultRef=useRef<HTMLElement>(null),errorRef=useRef<HTMLParagraphElement>(null);
 useEffect(()=>{if(done)resultRef.current?.focus();else if(notice&&ERRORS.has(notice))errorRef.current?.focus();},[done,notice]);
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
  setPending(null);setDone(null);setNotice(null);setCopied(null);setF(emptyArrival());
 };
 const copy=async(v:string)=>{try{await navigator.clipboard.writeText(v);setCopied(v);}catch{setCopied(null);}};
 const isError=notice!==null&&ERRORS.has(notice);
 return <main className={styles.root} lang={lang} data-screen-id="M03-S02">
  <div className={styles.head}><h1>{t.title}</h1>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.lead}>{t.firstLook} {t.lead}</p>
  {!done&&<form className={styles.panel} onSubmit={e=>{e.preventDefault();void submit();}} noValidate aria-busy={busy}>
   <fieldset disabled={locked} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <fieldset className={styles.group}><legend>{t.arrival}</legend><div className={styles.choices}>
     {ARRIVAL_ORDER.map(x=><label key={x} className={styles.choice}><input type="radio" name="ei-arrival" value={x} checked={f.arrival===x} onChange={()=>set("arrival")(x)}/><span>{t.arrivalNames[x]}</span></label>)}
    </div></fieldset>
    <div className={styles.grid}>
     <label className={styles.field} htmlFor="ei-name">{t.name} <span className={styles.hint}>{t.nameHint}</span><input id="ei-name" value={f.name} maxLength={200} spellCheck={false} autoComplete="off" onChange={e=>set("name")(e.target.value)}/></label>
     <label className={styles.field} htmlFor="ei-lang">{t.lang2}<select id="ei-lang" value={f.lang} onChange={e=>set("lang")(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label>
    </div>
    <fieldset className={styles.group} style={{marginTop:18}}><legend>{t.birth}</legend><div className={`${styles.choices} ${styles.choices3}`}>
     {BIRTH.map(x=><label key={x} className={styles.choice}><input type="radio" name="ei-birth" value={x} checked={f.birth===x} onChange={()=>set("birth")(x)}/><span>{t.birthNames[x]}</span></label>)}
    </div></fieldset>
    {f.birth==="KNOWN"&&<div className={styles.grid}><label className={styles.field} htmlFor="ei-dob">{t.dob} <span className={styles.hint}>{t.dobHint}</span><input id="ei-dob" value={f.dob} inputMode="numeric" autoComplete="off" placeholder={t.dobHint} aria-invalid={notice==="invalid"} onChange={e=>set("dob")(e.target.value)}/></label></div>}
    {f.birth==="ESTIMATED_AGE"&&<div className={styles.grid}><label className={styles.field} htmlFor="ei-age">{t.age}<input id="ei-age" value={f.age} inputMode="numeric" autoComplete="off" aria-invalid={notice==="invalid"} onChange={e=>set("age")(e.target.value)}/></label></div>}
   </fieldset>
   <div className={styles.actions}>
    <button className={styles.primary} type="submit" disabled={busy}>{busy?t.sending:pending?t.retry:t.submit}</button>
    {!busy&&pending&&<button className={act.secondary} type="button" onClick={nextPatient}>{t.next}</button>}
   </div>
  </form>}
  <div aria-live="polite">{notice&&!done&&<p ref={errorRef} tabIndex={-1} className={`${styles.notice} ${isError?styles.error:""}`} role="status">{t[notice]}</p>}</div>
  {done&&<section ref={resultRef} tabIndex={-1} className={`${styles.panel} ${styles.result}`} aria-labelledby="ei-result">
   <h2 id="ei-result">{t.resultTitle}<span className={styles.badge}>{t.provisional}</span></h2>
   <p role="status">{t[notice??"ok"]}</p>
   <dl className={styles.ids}>
    <dt>{t.patient}</dt><dd>{done.patientId}</dd><dd><button className={act.secondary} type="button" onClick={()=>void copy(done.patientId)}>{copied===done.patientId?t.copied:t.copy}</button></dd>
    <dt>{t.kase}</dt><dd>{done.caseId}</dd><dd><button className={act.secondary} type="button" onClick={()=>void copy(done.caseId)}>{copied===done.caseId?t.copied:t.copy}</button></dd>
   </dl>
   <p className={styles.hint}>{t.assessHint}</p>
   <div className={styles.actions}>
    <Link className={styles.linkPrimary} href={screenPath("M03-S03")}>{t.assess}</Link>
    <Link className={styles.linkSecondary} href={screenPath("M03-S01")}>{t.toQueue}</Link>
    <button className={act.secondary} type="button" onClick={nextPatient}>{t.next}</button>
   </div>
  </section>}
 </main>;
}
