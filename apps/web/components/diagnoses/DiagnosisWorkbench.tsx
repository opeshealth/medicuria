"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {OutsideShell} from "../app-shell/ShellControls";
import {EncounterPicker,PatientPicker} from "../shared-pickers/pickers";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useRef,useState} from "react";
import {bff,csrfHeader,uuid,reason} from "../../lib/clinical-bff";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {useEffect} from "react";
import {takeContext,dropContext,type M05Context} from "../../lib/m05/task-context";
import {useUnsavedNavigation} from "../notes/use-unsaved-navigation";
import {M05TaskLinks,M05_LEAVE_PROMPT} from "../notes/M05TaskLinks";
import {Ban,Check,FilePlus2,PenLine,RefreshCcw} from "lucide-react";
type Locale="en"|"fr";
type Row={diagnosisId:string;codeSystem:string;code:string;display:string;certainty:string;role:string;differentialOf:string|null;status:string;supersedes:string|null;errorReason:string|null;recordedBy:string;recordedAt:string};
const SYSTEMS=["ICD-10","ICD-11","SNOMED-CT","LOCAL"] as const;
const CERTAINTY=["CONFIRMED","PROVISIONAL","SUSPECTED","RULED_OUT"] as const;
const ROLES=["PRIMARY","SECONDARY","COMPLICATION"] as const;
const dict={
 en:{title:"Diagnosis and problem list",language:"Language",encounter:"Encounter ID",patient:"Patient ID",load:"Load diagnoses",system:"Code system",code:"Code",display:"Display text",
  certainty:"Certainty",role:"Role",differential:"Differential of (active diagnosis)",none:"None",evidence:"Evidence note ID (optional)",record:"Record diagnosis",
  correct:"Correct (supersede) selected",markError:"Mark selected entered-in-error",errReason:"Reason code (e.g. WRONG_PATIENT)",select:"Select",status:"Status",
  lineageTitle:"Full lineage (nothing is overwritten)",empty:"No diagnoses recorded for this encounter.",invalid:"Check the entered values.",denied:"Action refused: ",ok:"The server accepted the action.",
  signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",noSelection:"Select an active diagnosis first.",
  warning:"Diagnoses are entered by a clinician only. The system never suggests, infers or codes a diagnosis. A correction supersedes the earlier entry; it never overwrites it.",
  recordedBy:"Recorded by",supersedes:"Supersedes",notCertified:"Not clinically certified; code meaning is validated by the terminology service, not here."},
 fr:{title:"Diagnostics et liste des problèmes",language:"Langue",encounter:"Identifiant du séjour",patient:"Identifiant du patient",load:"Charger les diagnostics",system:"Système de codage",code:"Code",display:"Libellé",
  certainty:"Certitude",role:"Rôle",differential:"Différentiel de (diagnostic actif)",none:"Aucun",evidence:"Identifiant de la note justificative (facultatif)",record:"Enregistrer le diagnostic",
  correct:"Corriger (remplacer) la sélection",markError:"Marquer la sélection saisie par erreur",errReason:"Code du motif (ex. WRONG_PATIENT)",select:"Sélectionner",status:"État",
  lineageTitle:"Historique complet (rien n'est écrasé)",empty:"Aucun diagnostic enregistré pour ce séjour.",invalid:"Vérifiez les valeurs saisies.",denied:"Action refusée : ",ok:"Action acceptée par le serveur.",
  signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",noSelection:"Sélectionnez d'abord un diagnostic actif.",
  warning:"Les diagnostics sont saisis par un clinicien uniquement. Le système ne suggère, ne déduit et ne code jamais un diagnostic. Une correction remplace l'entrée précédente sans l'écraser.",
  recordedBy:"Saisi par",supersedes:"Remplace",notCertified:"Non certifié cliniquement ; le sens des codes est validé par le service de terminologie, pas ici."}
} as const;
function Field({id,label,value,onChange}:{id:string;label:string;value:string;onChange:(v:string)=>void}){
 return <label className={styles.field} htmlFor={id}>{label}<input id={id} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
}
export function DiagnosisWorkbench(){
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const [f,setF]=useState({encounter:"",patient:"",system:"ICD-10" as typeof SYSTEMS[number],code:"",display:"",certainty:"CONFIRMED" as typeof CERTAINTY[number],role:"PRIMARY" as typeof ROLES[number],differential:"",evidence:"",errReason:""});
 const [rows,setRows]=useState<Row[]>([]),[sel,setSel]=useState<Row|null>(null),[loaded,setLoaded]=useState(false);
 const [state,setState]=useState<"idle"|"ready"|"signin"|"forbidden"|"error">("idle");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const emptyFields={system:"ICD-10" as typeof SYSTEMS[number],code:"",display:"",certainty:"CONFIRMED" as typeof CERTAINTY[number],role:"PRIMARY" as typeof ROLES[number],differential:"",evidence:"",errReason:""};
 const epoch=useRef(0),inFlight=useRef(false),scope=useRef(""),retry=useRef<{fingerprint:string;key:string;body:object}|null>(null);
 const [loadedFor,setLoadedFor]=useState("");
 const currentScope=f.patient.toLowerCase()+"/"+f.encounter.toLowerCase();scope.current=currentScope;
 const dirty=!!(f.code||f.display||f.evidence||f.errReason||f.differential||f.system!=="ICD-10"||f.certainty!=="CONFIRMED"||f.role!=="PRIMARY");
 const discard=()=>!dirty||window.confirm(M05_LEAVE_PROMPT[lang]);
 const set=<K extends keyof typeof f>(k:K)=>(v:(typeof f)[K])=>{if(!inFlight.current)setF(s=>({...s,[k]:v}));};
 const clearPrivate=()=>{dropContext();epoch.current++;retry.current=null;setRows([]);setSel(null);setLoaded(false);setLoadedFor("");setHanded(null);setF(s=>({...s,...emptyFields}));};
 const changeScope=(patient:string,encounter:string)=>{if(inFlight.current||!discard())return;clearPrivate();scope.current=patient.toLowerCase()+"/"+encounter.toLowerCase();setF(s=>({...s,...emptyFields,patient,encounter}));setState("idle");setNotice("");};
 useUnsavedNavigation({dirty,pending:inFlight,lang});
 useEffect(()=>()=>{epoch.current++;},[]);
 const encounterOk=uuid.test(f.encounter);
 // One-use M05 hand-off from a note screen; identifiers never come from the URL and the BFF re-authorizes the read.
 const [handed,setHanded]=useState<M05Context|null>(null),[autoLoad,setAutoLoad]=useState(false);
 useEffect(()=>{const v=takeContext();if(v){setHanded(v);setF(s=>({...s,patient:v.patient,encounter:v.encounter}));setAutoLoad(true);}},[]);
 const load=useCallback(async()=>{
  if(!uuid.test(f.encounter)||!uuid.test(f.patient)){setNotice(t.invalid);return false;}
  const requested=f.patient.toLowerCase()+"/"+f.encounter.toLowerCase(),ticket=++epoch.current;
  setLoaded(false);setLoadedFor("");setRows([]);setSel(null);
  const r=await bff<{diagnoses:Row[]}>("diagnoses","GET","lineage/"+f.encounter.toLowerCase());
  if(ticket!==epoch.current||scope.current!==requested)return false;
  if(r.ok&&Array.isArray(r.data?.diagnoses)){setRows(r.data.diagnoses);setLoaded(true);setLoadedFor(requested);setState("ready");return true;}
  setNotice(serverMessage(r.ok?"invalid_response":r.error,lang));setState(!r.ok&&r.status===401?"signin":!r.ok&&(r.status===403||r.status===404)?"forbidden":"error");
  if(!r.ok&&[401,403,404].includes(r.status))clearPrivate();
  return false;
 },[f.patient,f.encounter,t.invalid]);
 useEffect(()=>{if(autoLoad&&uuid.test(f.encounter)){setAutoLoad(false);void load();}},[autoLoad,f.encounter,load]);
 const run=async(route:string,body:Record<string,unknown>)=>{
  if(inFlight.current||!loaded||loadedFor!==currentScope)return;
  inFlight.current=true;setBusy(true);setNotice("");const requested=currentScope;
  const fingerprint=JSON.stringify([requested,route,body]);
  if(retry.current?.fingerprint!==fingerprint){const key=crypto.randomUUID();retry.current={fingerprint,key,body:route.startsWith("error/")?body:{commandId:key,...body}};}
  const command=retry.current;
  try{
   const response=await fetch("/api/diagnoses/proxy/"+route,{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":command.key,...csrfHeader()},cache:"no-store",credentials:"same-origin",body:JSON.stringify(command.body)});
   const value=await response.json().catch(()=>null);
   if(scope.current!==requested)return;
   if(!response.ok){if([401,403,404].includes(response.status)){clearPrivate();setState(response.status===401?"signin":"forbidden");}setNotice(t.denied+serverMessage(value?.error||value?.code||"request_failed",lang));return;}
   // Require an object acknowledgement. An uncertain response retains the exact retry identity.
   if(!value||typeof value!=="object"||Array.isArray(value)||(route.startsWith("error/")?value.status!=="ENTERED_IN_ERROR":!uuid.test(value.diagnosisId)||typeof value.replay!=="boolean")){setNotice(t.denied+serverMessage("invalid_response",lang));return;}
   retry.current=null;setF(s=>({...s,...emptyFields}));setLoaded(false);setLoadedFor("");
   const refreshed=await load();setNotice(refreshed?t.ok:(lang==="fr"?"Action acceptée. Rechargez avant une autre action.":"Action accepted. Reload before another action."));
  }catch{setNotice(t.denied+"diagnoses_unavailable");}
  finally{inFlight.current=false;setBusy(false);}
 };
 const entry=()=>({codeSystem:f.system,code:f.code.trim(),display:f.display.trim(),certainty:f.certainty,role:f.role,
  differentialOf:f.differential||null,evidenceNoteRef:f.evidence.trim()?f.evidence.trim().toLowerCase():null});
 const valid=()=>{
  if(!encounterOk||!f.code.trim()||!/^[A-Za-z0-9][A-Za-z0-9.\-]{0,31}$/.test(f.code.trim())||!f.display.trim()||f.display.length>200)return false;
  if(f.evidence.trim()&&!uuid.test(f.evidence.trim()))return false;
  if(f.differential&&f.certainty!=="SUSPECTED")return false;
  return true;
 };
 const record=()=>{
  if(!valid()||!uuid.test(f.patient)){setNotice(t.invalid);return;}
  void run("record/"+f.encounter.toLowerCase(),{patientId:f.patient.toLowerCase(),...entry()});
 };
 const correct=()=>{
  if(!loaded||loadedFor!==currentScope||!sel||!rows.some(r=>r.diagnosisId===sel.diagnosisId&&r.status==="ACTIVE")){setNotice(t.noSelection);return;}
  if(!valid()){setNotice(t.invalid);return;}
  void run("correct/"+sel.diagnosisId,{...entry()});
 };
 const markError=()=>{
  if(!loaded||loadedFor!==currentScope||!sel||!rows.some(r=>r.diagnosisId===sel.diagnosisId&&r.status==="ACTIVE")){setNotice(t.noSelection);return;}
  if(!reason.test(f.errReason)){setNotice(t.invalid);return;}
  void run("error/"+sel.diagnosisId,{reasonCode:f.errReason});
 };
 const active=rows.filter(r=>r.status==="ACTIVE");
 return <main className={styles.root} lang={lang} data-screen-id="M05-S03">
  <div className={styles.head}><div><h1>{t.title}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <fieldset disabled={busy} className={styles.panel}><div className={styles.grid}>
   <EncounterPicker id="dg-enc" lang={lang} patient={f.patient} value={f.encounter} onChange={id=>changeScope(f.patient,id)}/>
   <PatientPicker id="dg-pat" lang={lang} value={f.patient} onChange={id=>changeScope(id,"")}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>{if(discard()){retry.current=null;setF(s=>({...s,...emptyFields}));void load();}}} className="button"><RefreshCcw className="icon-md" aria-hidden="true"/>{t.load}</button></div></fieldset>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="ready"&&<div className={styles.panel}><h2>{t.lineageTitle}</h2>
   {!rows.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.select}</th><th>{t.system}</th><th>{t.code}</th><th>{t.display}</th><th>{t.certainty}</th><th>{t.role}</th><th>{t.status}</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.diagnosisId}><td><button type="button" disabled={busy||r.status!=="ACTIVE"} aria-pressed={sel?.diagnosisId===r.diagnosisId} onClick={()=>{if(!inFlight.current&&discard()){retry.current=null;setF(s=>({...s,...emptyFields}));setSel(r);}}} className="button"><Check className="icon-md" aria-hidden="true"/>{r.diagnosisId.slice(0,8)}</button></td>
     <td>{r.codeSystem}</td><td>{r.code}</td><td>{r.display}</td><td>{stateLabel(r.certainty,lang)}</td><td>{stateLabel(r.role,lang)}</td><td>{stateLabel(r.status,lang)}{r.supersedes?" · "+t.supersedes+" "+r.supersedes.slice(0,8):""}{r.errorReason?" · "+r.errorReason:""}</td></tr>)}</tbody></table></div>}
  </div>}
  <fieldset disabled={busy} className={styles.panel}><div className={styles.grid}>
   <label className={styles.field} htmlFor="dg-sys">{t.system}<select id="dg-sys" value={f.system} onChange={e=>set("system")(e.target.value as typeof SYSTEMS[number])}>{SYSTEMS.map(x=><option key={x}>{x}</option>)}</select></label>
   <Field id="dg-code" label={t.code} value={f.code} onChange={set("code")}/>
   <Field id="dg-disp" label={t.display} value={f.display} onChange={set("display")}/>
   <label className={styles.field} htmlFor="dg-cert">{t.certainty}<select id="dg-cert" value={f.certainty} onChange={e=>set("certainty")(e.target.value as typeof CERTAINTY[number])}>{CERTAINTY.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></label>
   <label className={styles.field} htmlFor="dg-role">{t.role}<select id="dg-role" value={f.role} onChange={e=>set("role")(e.target.value as typeof ROLES[number])}>{ROLES.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></label>
   <label className={styles.field} htmlFor="dg-diff">{t.differential}<select id="dg-diff" value={f.differential} disabled={f.certainty!=="SUSPECTED"} onChange={e=>set("differential")(e.target.value)}>
    <option value="">{t.none}</option>{active.map(r=><option key={r.diagnosisId} value={r.diagnosisId}>{r.code} · {r.display}</option>)}</select></label>
   <Field id="dg-evi" label={t.evidence} value={f.evidence} onChange={set("evidence")}/>
   <Field id="dg-err" label={t.errReason} value={f.errReason} onChange={set("errReason")}/></div>
   <div className={styles.actions}><button type="button" disabled={busy||!loaded||loadedFor!==currentScope} onClick={record} className="button"><FilePlus2 className="icon-md" aria-hidden="true"/>{t.record}</button>
    <button type="button" disabled={busy||!sel||loadedFor!==currentScope} onClick={correct} className="button"><PenLine className="icon-md" aria-hidden="true"/>{t.correct}</button>
    <button type="button" disabled={busy||!sel||loadedFor!==currentScope} onClick={markError} className="button"><Ban className="icon-md" aria-hidden="true"/>{t.markError}</button></div></fieldset>
  <M05TaskLinks from="M05-S03" lang={lang} targets={["M05-S02","M05-S04","M05-S05"]}
   dirty={false}
   ctx={loaded&&loadedFor===currentScope&&state==="ready"&&uuid.test(f.patient)&&uuid.test(f.encounter)?{patient:f.patient.toLowerCase(),encounter:f.encounter.toLowerCase(),...(handed?.note&&handed.encounter===f.encounter.toLowerCase()?{note:handed.note}:{})}:null}/>
  <p className={styles.footer}>{t.notCertified}</p>
 </main>;
}
