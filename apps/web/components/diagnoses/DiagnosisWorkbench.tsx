"use client";
/** Diagnoses of one visit. A mistake is corrected by a new entry that replaces the old one; nothing is erased. */
import {SIGN_IN_AGAIN,useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import {uuidV4} from "../../lib/uuid";
import {answerCode} from "../../lib/answer-lost";
import {refusedMessage,serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {OutsideShell} from "../app-shell/ShellControls";
import {screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {NotePicker} from "../shared-pickers/pickers";
import {Badge,Field,FormActions,RequiredNote,StateMessage,confirmAccessible} from "../dashboards/kit";
import {PatientContextBar,takeHandedPatient} from "../encounters/PatientContext";
import {facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import act from "../shared-pickers/actions.module.css";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import {bff,csrfHeader,uuid,reason} from "../../lib/clinical-bff";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {takeContext,dropContext,type M05Context} from "../../lib/clinical-notes-and-diagnoses/task-context";
import {useUnsavedNavigation} from "../notes/use-unsaved-navigation";
import {M05TaskLinks,M05_LEAVE_PROMPT} from "../notes/M05TaskLinks";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {Ban,Check,FilePlus2,PenLine,RefreshCcw} from "lucide-react";
type Locale="en"|"fr";
type Row={diagnosisId:string;codeSystem:string;code:string;display:string;certainty:string;role:string;differentialOf:string|null;status:string;supersedes:string|null;errorReason:string|null;recordedBy:string;recordedAt:string;onsetOn?:string|null};
const SYSTEMS=["ICD-10","ICD-11","SNOMED-CT","LOCAL"] as const;
const CERTAINTY=["CONFIRMED","PROVISIONAL","SUSPECTED","RULED_OUT"] as const;
const ROLES=["PRIMARY","SECONDARY","COMPLICATION"] as const;
/** Default reasons for withdrawing an entry; staff choose words, the code behind them is what is recorded. */
const ERROR_REASONS=[
 ["WRONG_PATIENT","Recorded for the wrong patient","Saisi pour le mauvais patient"],
 ["WRONG_DIAGNOSIS","Wrong diagnosis chosen","Mauvais diagnostic choisi"],
 ["DUPLICATE_ENTRY","Entered twice","Saisi en double"],
 ["DATA_ENTRY_ERROR","Typing mistake","Erreur de saisie"]
] as const;
const dict={
 en:{language:"Language",refresh:"Refresh",system:"Code system",code:"Code",display:"Diagnosis",
  certainty:"Certainty",role:"Role",differential:"Differential of (active diagnosis)",none:"None",evidence:"Supporting note (optional)",onset:"Onset date (optional)",onsetHint:"When correcting, leave empty to keep the current onset date.",recordedAt:"Recorded",entryTitle:"Record or correct a diagnosis",closeTitle:"Withdraw a diagnosis entered in error",closeNote:"First select an active diagnosis in the list.",selected:"Selected",codeError:"Enter a code (letters, digits, dots, hyphens; up to 32).",displayError:"Enter the diagnosis in words (up to 200 characters).",onsetError:"The onset date cannot be in the future.",record:"Record diagnosis",
  correct:"Correct the selected diagnosis",markError:"Mark as entered in error",errReason:"Reason",chooseReason:"Choose a reason",select:"Select",status:"Status",
  listTitle:"Diagnoses recorded for this visit",loading:"Loading the diagnoses.",empty:"No diagnosis recorded for this visit yet.",invalid:"Check what you entered.",denied:"Not saved: ",ok:"Saved.",okReload:"Saved. Refresh the list before the next change.",unavailable:"The diagnoses could not be loaded or saved. Try again.",retry:"Try again",
  noSelection:"First select an active diagnosis in the list.",confirmFor:"Patient",
  warning:"You enter the diagnosis yourself: the system never suggests, infers or codes a diagnosis. A correction replaces the earlier entry and keeps it in the history.",
  recordedBy:"Recorded by",supersedes:"Replaces"},
 fr:{language:"Langue",refresh:"Actualiser",system:"Système de codage",code:"Code",display:"Diagnostic",
  certainty:"Certitude",role:"Rôle",differential:"Différentiel de (diagnostic actif)",none:"Aucun",evidence:"Note à l’appui (facultatif)",onset:"Date de début (facultatif)",onsetHint:"Lors d’une correction, laisser vide pour conserver la date de début actuelle.",recordedAt:"Saisi le",entryTitle:"Saisir ou corriger un diagnostic",closeTitle:"Retirer un diagnostic saisi par erreur",closeNote:"Sélectionnez d’abord un diagnostic actif dans la liste.",selected:"Sélection",codeError:"Saisissez un code (lettres, chiffres, points, tirets ; 32 au plus).",displayError:"Saisissez le diagnostic en toutes lettres (200 caractères au plus).",onsetError:"La date de début ne peut pas être dans le futur.",record:"Enregistrer le diagnostic",
  correct:"Corriger le diagnostic sélectionné",markError:"Marquer comme saisi par erreur",errReason:"Motif",chooseReason:"Choisir un motif",select:"Sélectionner",status:"État",
  listTitle:"Diagnostics enregistrés pour cette consultation",loading:"Chargement des diagnostics.",empty:"Aucun diagnostic enregistré pour cette consultation.",invalid:"Vérifiez votre saisie.",denied:"Non enregistré : ",ok:"Enregistré.",okReload:"Enregistré. Actualisez la liste avant la modification suivante.",unavailable:"Les diagnostics n’ont pas pu être chargés ou enregistrés. Réessayez.",retry:"Réessayer",
  noSelection:"Sélectionnez d’abord un diagnostic actif dans la liste.",confirmFor:"Patient",
  warning:"Vous saisissez vous-même le diagnostic : le système ne suggère, ne déduit et ne code jamais un diagnostic. Une correction remplace l’entrée précédente et la conserve dans l’historique.",
  recordedBy:"Saisi par",supersedes:"Remplace"}
} as const;
/** The hospital's day, not the day of this computer's clock. */
const today=()=>facilityToday();
export function DiagnosisWorkbench(){
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 useFacilityProfile();const staff=useStaffNames();
 const [f,setF]=useState({encounter:"",patient:"",system:"ICD-10" as typeof SYSTEMS[number],code:"",display:"",certainty:"CONFIRMED" as typeof CERTAINTY[number],role:"PRIMARY" as typeof ROLES[number],differential:"",evidence:"",errReason:"",onset:""});
 const [rows,setRows]=useState<Row[]>([]),[sel,setSel]=useState<Row|null>(null),[loaded,setLoaded]=useState(false);
 const [state,setState]=useState<"idle"|"loading"|"ready"|"signin"|"forbidden"|"error">("idle");
 const patientName=usePatientNames([f.patient]);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [tried,setTried]=useState(false);
 const emptyFields={system:"ICD-10" as typeof SYSTEMS[number],code:"",display:"",certainty:"CONFIRMED" as typeof CERTAINTY[number],role:"PRIMARY" as typeof ROLES[number],differential:"",evidence:"",errReason:"",onset:""};
 const epoch=useRef(0),inFlight=useRef(false),scope=useRef(""),retry=useRef<{fingerprint:string;key:string;body:object}|null>(null);
 const [loadedFor,setLoadedFor]=useState("");
 const currentScope=f.patient.toLowerCase()+"/"+f.encounter.toLowerCase();scope.current=currentScope;
 const dirty=!!(f.code||f.display||f.onset||f.evidence||f.errReason||f.differential||f.system!=="ICD-10"||f.certainty!=="CONFIRMED"||f.role!=="PRIMARY");
 const discard=()=>!dirty?Promise.resolve(true):confirmAccessible(M05_LEAVE_PROMPT[lang],lang);
 const set=<K extends keyof typeof f>(k:K)=>(v:(typeof f)[K])=>{if(!inFlight.current)setF(s=>({...s,[k]:v}));};
 const clearPrivate=()=>{dropContext();epoch.current++;retry.current=null;setRows([]);setSel(null);setLoaded(false);setLoadedFor("");setHanded(null);setF(s=>({...s,...emptyFields}));};
 const changeScope=(patient:string,encounter:string)=>{if(inFlight.current)return;void discard().then(ok=>{if(!ok||inFlight.current)return;clearPrivate();scope.current=patient.toLowerCase()+"/"+encounter.toLowerCase();setF(s=>({...s,...emptyFields,patient,encounter}));setState("idle");setNotice("");setAutoLoad(uuid.test(patient)&&uuid.test(encounter));});};
 useUnsavedNavigation({dirty,pending:inFlight,lang});
 useEffect(()=>()=>{epoch.current++;},[]);
 useForgetOnNewPerson(()=>{clearPrivate();setF(s=>({...s,patient:"",encounter:""}));setState("idle");setNotice("");});
 const encounterOk=uuid.test(f.encounter);
 // One-use M05/encounter hand-off; any legacy URL query parameters are scrubbed immediately and the BFF re-authorizes the read.
 const [handed,setHanded]=useState<M05Context|null>(null),[autoLoad,setAutoLoad]=useState(false);
 useEffect(()=>{
  const v=takeContext(),handedOver=takeHandedPatient();
  if(v){setHanded(v);setF(s=>({...s,patient:v.patient,encounter:v.encounter}));setAutoLoad(true);return;}
  if(handedOver){setF(s=>({...s,patient:handedOver.patient,encounter:handedOver.encounter}));setAutoLoad(Boolean(handedOver.encounter));}
 },[]);
 const load=useCallback(async()=>{
  if(!uuid.test(f.encounter)||!uuid.test(f.patient)){setNotice(t.invalid);return false;}
  const requested=f.patient.toLowerCase()+"/"+f.encounter.toLowerCase(),ticket=++epoch.current;
  setLoaded(false);setLoadedFor("");setRows([]);setSel(null);setState("loading");
  const r=await bff<{diagnoses:Row[]}>("diagnoses","GET","lineage/"+f.encounter.toLowerCase());
  if(ticket!==epoch.current||scope.current!==requested)return false;
  if(r.ok&&Array.isArray(r.data?.diagnoses)){setRows(r.data.diagnoses);setLoaded(true);setLoadedFor(requested);setState("ready");return true;}
  setNotice("");setState(!r.ok&&r.status===401?"signin":!r.ok&&(r.status===403||r.status===404)?"forbidden":"error");
  if(!r.ok&&[403,404].includes(r.status))clearPrivate();
  return false;
 },[f.patient,f.encounter,t.invalid]);
 useEffect(()=>{if(autoLoad&&uuid.test(f.patient)&&uuid.test(f.encounter)){setAutoLoad(false);void load();}},[autoLoad,f.patient,f.encounter,load]);
 /** Sends one diagnosis command for the open visit. An answer for a visit that is no longer open is dropped, and a retry of the same content repeats the
  * same command. */
 const run=async(route:string,body:Record<string,unknown>)=>{
  if(inFlight.current||!loaded||loadedFor!==currentScope)return;
  inFlight.current=true;setBusy(true);setNotice("");const requested=currentScope;
  const fingerprint=JSON.stringify([requested,route,body]);
  if(retry.current?.fingerprint!==fingerprint){const key=uuidV4();retry.current={fingerprint,key,body:route.startsWith("error/")?body:{commandId:key,...body}};}
  const command=retry.current;
  try{
   const response=await fetch("/api/diagnoses/proxy/"+route,{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":command.key,...csrfHeader()},cache:"no-store",credentials:"same-origin",body:JSON.stringify(command.body)});
   const value=await response.json().catch(()=>null);
   if(scope.current!==requested)return;
   if(response.status===401){setNotice(SIGN_IN_AGAIN[lang]);return;}
   if(!response.ok){if([403,404].includes(response.status)){clearPrivate();setState("forbidden");}setNotice(refusedMessage(t.denied,answerCode("diagnoses","POST",route,value?.error||value?.code||(response.status>=500?"diagnoses_unavailable":"request_failed")),lang));return;}
   // Require an object acknowledgement. An uncertain response retains the exact retry identity.
   if(!value||typeof value!=="object"||Array.isArray(value)||(route.startsWith("error/")?value.status!=="ENTERED_IN_ERROR":!uuid.test(value.diagnosisId)||typeof value.replay!=="boolean")){setNotice(refusedMessage(t.denied,"diagnoses_answer_lost",lang));return;}
   retry.current=null;setTried(false);setF(s=>({...s,...emptyFields}));setLoaded(false);setLoadedFor("");
   const refreshed=await load();setNotice(refreshed?t.ok:t.okReload);
  }catch{setNotice(t.unavailable);}
  finally{inFlight.current=false;setBusy(false);}
 };
 const entry=()=>({codeSystem:f.system,code:f.code.trim(),display:f.display.trim(),certainty:f.certainty,role:f.role,
  differentialOf:f.differential||null,evidenceNoteRef:f.evidence.trim()?f.evidence.trim().toLowerCase():null,...(f.onset?{onsetOn:f.onset}:{})});
 const valid=()=>{
  if(!encounterOk||!f.code.trim()||!/^[A-Za-z0-9][A-Za-z0-9.\-]{0,31}$/.test(f.code.trim())||!f.display.trim()||f.display.length>200)return false;
  if(f.evidence.trim()&&!uuid.test(f.evidence.trim()))return false;
  if(f.differential&&f.certainty!=="SUSPECTED")return false;
  if(f.onset&&f.onset>today())return false;
  return true;
 };
 const record=()=>{
  setTried(true);
  if(!valid()||!uuid.test(f.patient)){setNotice(t.invalid);return;}
  void run("record/"+f.encounter.toLowerCase(),{patientId:f.patient.toLowerCase(),...entry()});
 };
 const correct=()=>{
  setTried(true);
  if(!loaded||loadedFor!==currentScope||!sel||!rows.some(r=>r.diagnosisId===sel.diagnosisId&&r.status==="ACTIVE")){setNotice(t.noSelection);return;}
  if(!valid()){setNotice(t.invalid);return;}
  // A correction supersedes the whole row, so an onset left empty carries the current one forward.
  void run("correct/"+sel.diagnosisId,{...(sel.onsetOn?{onsetOn:sel.onsetOn}:{}),...entry()});
 };
 const markError=()=>{
  if(!loaded||loadedFor!==currentScope||!sel||!rows.some(r=>r.diagnosisId===sel.diagnosisId&&r.status==="ACTIVE")){setNotice(t.noSelection);return;}
  if(!reason.test(f.errReason)){setNotice(t.invalid);return;}
  const target=sel.diagnosisId;
  // Withdrawing an entry is final: the dialog names the patient and the diagnosis.
  void confirmAccessible(t.confirmFor+": "+patientName(f.patient)+". "+sel.code+" · "+sel.display,lang,{title:t.markError,confirmLabel:t.markError,tone:"danger"}).then(ok=>{if(ok)void run("error/"+target,{reasonCode:f.errReason});});
 };
 const active=rows.filter(r=>r.status==="ACTIVE");
 const codeBad=!/^[A-Za-z0-9][A-Za-z0-9.\-]{0,31}$/.test(f.code.trim()),displayBad=!f.display.trim()||f.display.length>200;
 const named=(id:string|null)=>{const r=rows.find(x=>x.diagnosisId===id);return r?r.code+" · "+r.display:"—";};
 const canAct=!busy&&!!sel&&loadedFor===currentScope;
 return <section className={styles.root} lang={lang} data-screen-id="M05-S03">
  <div className={styles.head}><h1>{screenLabel("M05-S03",lang)}</h1>
   <OutsideShell><label className={styles.lang} htmlFor="dg-lang">{t.language}<select id="dg-lang" value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <PatientContextBar idPrefix="dg" lang={lang} patient={f.patient} encounter={f.encounter} disabled={busy} onChange={next=>changeScope(next.patient,next.encounter)}/>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/><button type="button" className={act.secondary} onClick={()=>{void load();}}><RefreshCcw className="icon-md" aria-hidden="true"/>{t.retry}</button></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<StateMessage kind="unavailable" message={t.unavailable} action={<button type="button" className={act.secondary} onClick={()=>{void load();}}><RefreshCcw className="icon-md" aria-hidden="true"/>{t.retry}</button>}/>}
  {state==="ready"&&<div className={styles.panel}><div className={styles.head}><h2>{t.listTitle}</h2>
    <button type="button" className={act.secondary} disabled={busy} onClick={()=>{void discard().then(ok=>{if(!ok)return;retry.current=null;setTried(false);setF(s=>({...s,...emptyFields}));void load();});}}><RefreshCcw className="icon-md" aria-hidden="true"/>{t.refresh}</button></div>
   {!rows.length?<StateMessage kind="empty" message={t.empty}/>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th scope="col">{t.select}</th><th scope="col">{t.system}</th><th scope="col">{t.code}</th><th scope="col">{t.display}</th><th scope="col">{t.certainty}</th><th scope="col">{t.role}</th><th scope="col">{t.status}</th><th scope="col">{t.onset}</th><th scope="col">{t.recordedAt}</th><th scope="col">{t.recordedBy}</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.diagnosisId}><td><button type="button" className={act.secondary} disabled={busy||r.status!=="ACTIVE"} aria-label={t.select+" "+r.code} aria-pressed={sel?.diagnosisId===r.diagnosisId} onClick={()=>{if(inFlight.current)return;void discard().then(ok=>{if(!ok||inFlight.current)return;retry.current=null;setTried(false);const sys=(SYSTEMS as readonly string[]).includes(r.codeSystem)?r.codeSystem as typeof SYSTEMS[number]:"ICD-10";const cert=(CERTAINTY as readonly string[]).includes(r.certainty)?r.certainty as typeof CERTAINTY[number]:"CONFIRMED";const role=(ROLES as readonly string[]).includes(r.role)?r.role as typeof ROLES[number]:"PRIMARY";setF(s=>({...s,...emptyFields,system:sys,code:r.code,display:r.display,certainty:cert,role,onset:r.onsetOn??""}));setSel(r);});}}><Check className="icon-md" aria-hidden="true"/>{t.select}</button></td>
     <td>{r.codeSystem}</td><td>{r.code}</td><td>{r.display}{r.differentialOf?<small> ({t.differential}: {named(r.differentialOf)})</small>:null}</td><td>{stateLabel(r.certainty,lang)}</td><td>{stateLabel(r.role,lang)}</td><td><Badge tone={r.status==="ACTIVE"?"good":undefined}>{stateLabel(r.status,lang)}</Badge>{r.supersedes?" · "+t.supersedes+" "+named(r.supersedes):""}{r.errorReason?" · "+stateLabel(r.errorReason,lang):""}</td><td>{r.onsetOn??"—"}</td><td>{r.recordedAt?showTime(r.recordedAt):"—"}</td><td>{staffName(staff,r.recordedBy,lang)}</td></tr>)}</tbody></table></div>}
  </div>}
  {state==="ready"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();record();}}>
   <fieldset disabled={busy} className="form-section" data-columns={2}><legend>{t.entryTitle}</legend>
    <p className="form-note">{t.warning}</p>
    <RequiredNote lang={lang}/>
    {sel&&<p className="form-note" role="status">{t.selected}: {sel.code} · {sel.display}</p>}
    <Field lang={lang} label={t.system} required><select id="dg-sys" value={f.system} onChange={e=>set("system")(e.target.value as typeof SYSTEMS[number])}>{SYSTEMS.map(x=><option key={x}>{x}</option>)}</select></Field>
    <Field lang={lang} label={t.code} required error={tried&&codeBad?t.codeError:null}><input id="dg-code" value={f.code} maxLength={32} spellCheck={false} autoComplete="off" onChange={e=>set("code")(e.target.value)}/></Field>
    <Field lang={lang} label={t.display} required wide error={tried&&displayBad?t.displayError:null}><input id="dg-disp" value={f.display} maxLength={200} autoComplete="off" onChange={e=>set("display")(e.target.value)}/></Field>
    <Field lang={lang} label={t.certainty} required><select id="dg-cert" value={f.certainty} onChange={e=>set("certainty")(e.target.value as typeof CERTAINTY[number])}>{CERTAINTY.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
    <Field lang={lang} label={t.role} required><select id="dg-role" value={f.role} onChange={e=>set("role")(e.target.value as typeof ROLES[number])}>{ROLES.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
    <Field lang={lang} label={t.differential}><select id="dg-diff" value={f.differential} disabled={f.certainty!=="SUSPECTED"} onChange={e=>set("differential")(e.target.value)}>
     <option value="">{t.none}</option>{active.map(r=><option key={r.diagnosisId} value={r.diagnosisId}>{r.code} · {r.display}</option>)}</select></Field>
    <Field lang={lang} label={t.onset} hint={t.onsetHint} error={f.onset>today()?t.onsetError:null}><DateInput id="dg-onset" type="date" max={today()} value={f.onset} onChange={e=>set("onset")(e.target.value)}/></Field>
    <NotePicker id="dg-evi" lang={lang} label={t.evidence} patient={f.patient} encounter={f.encounter} value={f.evidence} onChange={set("evidence")}/>
    <FormActions primary={t.record} icon={<FilePlus2 className="icon-md" aria-hidden="true"/>} primaryClassName="button" disabled={busy||!loaded||loadedFor!==currentScope}
     secondary={<button type="button" className={act.secondary} disabled={!canAct} onClick={correct}><PenLine className="icon-md" aria-hidden="true"/>{t.correct}</button>}/>
   </fieldset>
   <fieldset disabled={busy} className="form-section"><legend>{t.closeTitle}</legend>
    {!sel&&<p className="form-note">{t.closeNote}</p>}
    <Field lang={lang} label={t.errReason}><select id="dg-err" value={f.errReason} onChange={e=>set("errReason")(e.target.value)}><option value="">{t.chooseReason}</option>{ERROR_REASONS.map(([code,en,fr])=><option key={code} value={code}>{lang==="fr"?fr:en}</option>)}</select></Field>
    <div className="form-actions"><button type="button" className={act.secondary} disabled={!canAct} onClick={markError}><Ban className="icon-md" aria-hidden="true"/>{t.markError}</button></div>
   </fieldset>
  </form>}
  <M05TaskLinks from="M05-S03" lang={lang} targets={["M05-S01","M05-S02","M05-S04","M05-S05"]}
   dirty={Boolean(f.code.trim()||f.display.trim())}
   ctx={loaded&&loadedFor===currentScope&&state==="ready"&&uuid.test(f.patient)&&uuid.test(f.encounter)?{patient:f.patient.toLowerCase(),encounter:f.encounter.toLowerCase(),...(handed?.note&&handed.encounter===f.encounter.toLowerCase()?{note:handed.note}:{})}:null}/>
 </section>;
}
