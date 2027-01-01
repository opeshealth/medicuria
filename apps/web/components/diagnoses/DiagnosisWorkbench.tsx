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
import {Badge,Field,FormActions,InFrontDialog,RequiredNote,StateMessage,WithInFrontConfirm,confirmAccessible,type InFrontQuestion} from "../dashboards/kit";
import {HeadAction,PanelHead} from "../ui/PanelHead";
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
import {Ban,FilePlus2,PenLine,RefreshCcw} from "lucide-react";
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
  recordNew:"Record a diagnosis",correctRow:"Correct",withdrawRow:"Withdraw",correctTitle:"Correct the diagnosis",saveCorrection:"Save the correction",rowActions:"Actions",
  listTitle:"Diagnoses recorded for this visit",loading:"Loading the diagnoses.",empty:"No diagnosis recorded for this visit yet.",invalid:"Check what you entered.",denied:"Not saved: ",ok:"Saved.",okReload:"Saved. Refresh the list before the next change.",unavailable:"The diagnoses could not be loaded or saved. Try again.",retry:"Try again",
  noSelection:"First select an active diagnosis in the list.",confirmFor:"Patient",
  warning:"You enter the diagnosis yourself: the system never suggests, infers or codes a diagnosis. A correction replaces the earlier entry and keeps it in the history.",
  recordedBy:"Recorded by",supersedes:"Replaces"},
 fr:{language:"Langue",refresh:"Actualiser",system:"Système de codage",code:"Code",display:"Diagnostic",
  certainty:"Certitude",role:"Rôle",differential:"Différentiel de (diagnostic actif)",none:"Aucun",evidence:"Note à l’appui (facultatif)",onset:"Date de début (facultatif)",onsetHint:"Lors d’une correction, laisser vide pour conserver la date de début actuelle.",recordedAt:"Saisi le",entryTitle:"Saisir ou corriger un diagnostic",closeTitle:"Retirer un diagnostic saisi par erreur",closeNote:"Sélectionnez d’abord un diagnostic actif dans la liste.",selected:"Sélection",codeError:"Saisissez un code (lettres, chiffres, points, tirets ; 32 au plus).",displayError:"Saisissez le diagnostic en toutes lettres (200 caractères au plus).",onsetError:"La date de début ne peut pas être dans le futur.",record:"Enregistrer le diagnostic",
  correct:"Corriger le diagnostic sélectionné",markError:"Marquer comme saisi par erreur",errReason:"Motif",chooseReason:"Choisir un motif",select:"Sélectionner",status:"État",
  recordNew:"Saisir un diagnostic",correctRow:"Corriger",withdrawRow:"Retirer",correctTitle:"Corriger le diagnostic",saveCorrection:"Enregistrer la correction",rowActions:"Actions",
  listTitle:"Diagnostics enregistrés pour cette consultation",loading:"Chargement des diagnostics.",empty:"Aucun diagnostic enregistré pour cette consultation.",invalid:"Vérifiez votre saisie.",denied:"Non enregistré : ",ok:"Enregistré.",okReload:"Enregistré. Actualisez la liste avant la modification suivante.",unavailable:"Les diagnostics n’ont pas pu être chargés ou enregistrés. Réessayez.",retry:"Réessayer",
  noSelection:"Sélectionnez d’abord un diagnostic actif dans la liste.",confirmFor:"Patient",
  warning:"Vous saisissez vous-même le diagnostic : le système ne suggère, ne déduit et ne code jamais un diagnostic. Une correction remplace l’entrée précédente et la conserve dans l’historique.",
  recordedBy:"Saisi par",supersedes:"Remplace"}
} as const;
/** Which form is open in front of the list: a new diagnosis, the correction of one row, or the withdrawal of one row. */
type Editor="record"|"correct"|"withdraw";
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
 // The editor opens in front of the list from the head button (a new diagnosis) or from a row (correct, withdraw). `base` is what it held when it
 // opened: only a difference from it is unsaved work, so a correction opened and closed untouched asks nothing.
 const [editor,setEditor]=useState<Editor|null>(null),[base,setBase]=useState<typeof emptyFields>(emptyFields);
 const epoch=useRef(0),inFlight=useRef(false),scope=useRef(""),retry=useRef<{fingerprint:string;key:string;body:object}|null>(null);
 const [loadedFor,setLoadedFor]=useState("");
 const currentScope=f.patient.toLowerCase()+"/"+f.encounter.toLowerCase();scope.current=currentScope;
 const dirty=(Object.keys(emptyFields) as (keyof typeof emptyFields)[]).some(k=>f[k]!==base[k]);
 const discard=()=>!dirty?Promise.resolve(true):confirmAccessible(M05_LEAVE_PROMPT[lang],lang);
 const set=<K extends keyof typeof f>(k:K)=>(v:(typeof f)[K])=>{if(!inFlight.current)setF(s=>({...s,[k]:v}));};
 const clearPrivate=()=>{dropContext();epoch.current++;retry.current=null;setRows([]);setSel(null);setLoaded(false);setLoadedFor("");setHanded(null);setF(s=>({...s,...emptyFields}));setBase(emptyFields);setEditor(null);};
 /** Opens the editor in front: empty for a new diagnosis, filled from the row for a correction. A row is named in the title of the dialog. */
 const openEditor=(mode:Editor,r:Row|null)=>{
  if(inFlight.current)return;
  const pick=<T extends string>(all:readonly T[],v:string,fallback:T)=>(all as readonly string[]).includes(v)?v as T:fallback;
  const start=mode==="correct"&&r?{...emptyFields,system:pick(SYSTEMS,r.codeSystem,"ICD-10"),code:r.code,display:r.display,certainty:pick(CERTAINTY,r.certainty,"CONFIRMED"),role:pick(ROLES,r.role,"PRIMARY"),onset:r.onsetOn??""}:emptyFields;
  setTried(false);setNotice("");setF(s=>({...s,...start}));setBase(start);setSel(r);setEditor(mode);
 };
 /** The dialog asked first when something was typed (InFrontDialog, dirty): here the entry is dropped. A command whose answer was lost keeps its
  * identity, so the same content typed again is still the same command. */
 const closeEditor=()=>{if(inFlight.current)return;setTried(false);setNotice("");setSel(null);setF(s=>({...s,...emptyFields}));setBase(emptyFields);setEditor(null);};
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
   retry.current=null;setTried(false);setF(s=>({...s,...emptyFields}));setBase(emptyFields);setSel(null);setEditor(null);setLoaded(false);setLoadedFor("");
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
 const markError=(inFront:((q:InFrontQuestion)=>Promise<boolean>)|null)=>{
  if(!loaded||loadedFor!==currentScope||!sel||!rows.some(r=>r.diagnosisId===sel.diagnosisId&&r.status==="ACTIVE")){setNotice(t.noSelection);return;}
  if(!reason.test(f.errReason)){setNotice(t.invalid);return;}
  const target=sel.diagnosisId;
  // Withdrawing an entry is final: the question names the patient and the diagnosis. It is asked inside the open dialog, never in a second one.
  const words=sel.code+" · "+sel.display,who=patientName(f.patient);
  void (inFront?inFront({title:t.markError,message:words,patientName:who,confirmLabel:t.markError,tone:"danger"})
   :confirmAccessible(t.confirmFor+": "+who+". "+words,lang,{title:t.markError,confirmLabel:t.markError,tone:"danger"})).then(ok=>{if(ok)void run("error/"+target,{reasonCode:f.errReason});});
 };
 const active=rows.filter(r=>r.status==="ACTIVE");
 const codeBad=!/^[A-Za-z0-9][A-Za-z0-9.\-]{0,31}$/.test(f.code.trim()),displayBad=!f.display.trim()||f.display.length>200;
 const named=(id:string|null)=>{const r=rows.find(x=>x.diagnosisId===id);return r?r.code+" · "+r.display:"—";};
 const canAct=!busy&&!!sel&&loadedFor===currentScope;
 const editing=state==="ready"?editor:null;
 const editorTitle=editing==="record"||!sel?t.recordNew:(editing==="correct"?t.correctTitle:t.closeTitle)+": "+sel.code+" · "+sel.display;
 return <section className={styles.root} lang={lang} data-screen-id="M05-S03">
  <div className={styles.head}><h1>{screenLabel("M05-S03",lang)}</h1>
   <OutsideShell><label className={styles.lang} htmlFor="dg-lang">{t.language}<select id="dg-lang" value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <PatientContextBar idPrefix="dg" lang={lang} patient={f.patient} encounter={f.encounter} disabled={busy} onChange={next=>changeScope(next.patient,next.encounter)}/>
  <div aria-live="polite">{notice&&!editing&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/><button type="button" className={act.secondary} onClick={()=>{void load();}}><RefreshCcw className="icon-md" aria-hidden="true"/>{t.retry}</button></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<StateMessage kind="unavailable" message={t.unavailable} action={<button type="button" className={act.secondary} onClick={()=>{void load();}}><RefreshCcw className="icon-md" aria-hidden="true"/>{t.retry}</button>}/>}
  {state==="ready"&&<div className={styles.panel}><PanelHead actions={<>
     <button type="button" className="button-secondary" disabled={busy} onClick={()=>{void discard().then(ok=>{if(!ok)return;retry.current=null;setTried(false);setF(s=>({...s,...emptyFields}));setBase(emptyFields);void load();});}}><RefreshCcw aria-hidden="true"/><span>{t.refresh}</span></button>
     <HeadAction primary label={t.recordNew} icon={FilePlus2} hook="record-diagnosis" disabled={busy||!loaded||loadedFor!==currentScope} onClick={()=>openEditor("record",null)}/>
    </>}><h2>{t.listTitle}</h2></PanelHead>
   {!rows.length?<StateMessage kind="empty" message={t.empty}/>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th scope="col">{t.system}</th><th scope="col">{t.code}</th><th scope="col">{t.display}</th><th scope="col">{t.certainty}</th><th scope="col">{t.role}</th><th scope="col">{t.status}</th><th scope="col">{t.onset}</th><th scope="col">{t.recordedAt}</th><th scope="col">{t.recordedBy}</th><th scope="col">{t.rowActions}</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.diagnosisId}>
     <td>{r.codeSystem}</td><td>{r.code}</td><td>{r.display}{r.differentialOf?<small> ({t.differential}: {named(r.differentialOf)})</small>:null}</td><td>{stateLabel(r.certainty,lang)}</td><td>{stateLabel(r.role,lang)}</td><td><Badge tone={r.status==="ACTIVE"?"good":undefined}>{stateLabel(r.status,lang)}</Badge>{r.supersedes?" · "+t.supersedes+" "+named(r.supersedes):""}{r.errorReason?" · "+stateLabel(r.errorReason,lang):""}</td><td>{r.onsetOn??"—"}</td><td>{r.recordedAt?showTime(r.recordedAt):"—"}</td><td>{staffName(staff,r.recordedBy,lang)}</td>
     <td>{r.status==="ACTIVE"&&<div className="button-row">
      <button type="button" className={act.secondary} disabled={busy||r.status!=="ACTIVE"} aria-haspopup="dialog" aria-label={t.correctRow+" "+r.code} aria-pressed={editing==="correct"&&sel?.diagnosisId===r.diagnosisId} data-row-action="correct" onClick={()=>openEditor("correct",r)}><PenLine className="icon-md" aria-hidden="true"/>{t.correctRow}</button>
      <button type="button" className={act.secondary} disabled={busy||r.status!=="ACTIVE"} aria-haspopup="dialog" aria-label={t.withdrawRow+" "+r.code} aria-pressed={editing==="withdraw"&&sel?.diagnosisId===r.diagnosisId} data-row-action="withdraw" onClick={()=>openEditor("withdraw",r)}><Ban className="icon-md" aria-hidden="true"/>{t.withdrawRow}</button>
     </div>}</td></tr>)}</tbody></table></div>}
  </div>}
  <InFrontDialog open={editing!==null} onClose={closeEditor} title={editorTitle} icon={editing==="withdraw"?Ban:editing==="correct"?PenLine:FilePlus2} size={editing==="withdraw"?"form":"wide"}
   patient={{name:patientName(f.patient)}} lang={lang} busy={busy} dirty={dirty}>
   {notice&&<p className={styles.notice} role="status">{notice}</p>}
   {editing!=="withdraw"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(editing==="correct")correct();else record();}}>
    <fieldset disabled={busy} className="form-section" data-columns={2}>
     <p className="form-note">{t.warning}</p>
     <RequiredNote lang={lang}/>
     <Field lang={lang} label={t.system} required><select id="dg-sys" value={f.system} onChange={e=>set("system")(e.target.value as typeof SYSTEMS[number])}>{SYSTEMS.map(x=><option key={x}>{x}</option>)}</select></Field>
     <Field lang={lang} label={t.code} required error={tried&&codeBad?t.codeError:null}><input id="dg-code" value={f.code} maxLength={32} spellCheck={false} autoComplete="off" onChange={e=>set("code")(e.target.value)}/></Field>
     <Field lang={lang} label={t.display} required wide error={tried&&displayBad?t.displayError:null}><input id="dg-disp" value={f.display} maxLength={200} autoComplete="off" onChange={e=>set("display")(e.target.value)}/></Field>
     <Field lang={lang} label={t.certainty} required><select id="dg-cert" value={f.certainty} onChange={e=>set("certainty")(e.target.value as typeof CERTAINTY[number])}>{CERTAINTY.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
     <Field lang={lang} label={t.role} required><select id="dg-role" value={f.role} onChange={e=>set("role")(e.target.value as typeof ROLES[number])}>{ROLES.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
     <Field lang={lang} label={t.differential}><select id="dg-diff" value={f.differential} disabled={f.certainty!=="SUSPECTED"} onChange={e=>set("differential")(e.target.value)}>
      <option value="">{t.none}</option>{active.map(r=><option key={r.diagnosisId} value={r.diagnosisId}>{r.code} · {r.display}</option>)}</select></Field>
     <Field lang={lang} label={t.onset} hint={editing==="correct"?t.onsetHint:undefined} error={f.onset>today()?t.onsetError:null}><DateInput id="dg-onset" type="date" max={today()} value={f.onset} onChange={e=>set("onset")(e.target.value)}/></Field>
     <NotePicker id="dg-evi" lang={lang} label={t.evidence} patient={f.patient} encounter={f.encounter} value={f.evidence} onChange={set("evidence")}/>
     {editing==="correct"
      ?<FormActions primary={t.saveCorrection} icon={<PenLine aria-hidden="true"/>} disabled={!canAct}/>
      :<FormActions primary={t.record} icon={<FilePlus2 aria-hidden="true"/>} disabled={busy||!loaded||loadedFor!==currentScope}/>}
    </fieldset>
   </form>}
   {editing==="withdraw"&&<WithInFrontConfirm>{inFront=><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();markError(inFront);}}>
    <fieldset disabled={busy} className="form-section">
     <Field lang={lang} label={t.errReason} required><select id="dg-err" value={f.errReason} onChange={e=>set("errReason")(e.target.value)}><option value="">{t.chooseReason}</option>{ERROR_REASONS.map(([code,en,fr])=><option key={code} value={code}>{lang==="fr"?fr:en}</option>)}</select></Field>
     <div className="form-actions"><button type="submit" className="button-danger" disabled={!canAct}><Ban aria-hidden="true"/>{t.markError}</button></div>
    </fieldset>
   </form>}</WithInFrontConfirm>}
  </InFrontDialog>
  <M05TaskLinks from="M05-S03" lang={lang} targets={["M05-S01","M05-S02","M05-S04","M05-S05"]}
   dirty={Boolean(f.code.trim()||f.display.trim())}
   ctx={loaded&&loadedFor===currentScope&&state==="ready"&&uuid.test(f.patient)&&uuid.test(f.encounter)?{patient:f.patient.toLowerCase(),encounter:f.encounter.toLowerCase(),...(handed?.note&&handed.encounter===f.encounter.toLowerCase()?{note:handed.note}:{})}:null}/>
 </section>;
}
