"use client";
import {notePriorityRight,priorityRight,usePriorityRight} from "../../lib/triage/priority-names";
import {uuidV4} from "../../lib/uuid";
import {useCallback,useEffect,useRef,useState} from "react";
import {CircleAlert,CircleCheck,RefreshCw,ShieldCheck} from "lucide-react";
import {StateMessage,useConfirmDialog} from "../dashboards/kit";
import {csrfHeader} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {ConsentCheckNotice} from "./ConsentCheckNotice";
import {StandardValuesNote} from "./StandardValuesNote";
import {mayBeSaved} from "../../lib/answer-lost";
import {answerLostText} from "../../lib/clinical/server-message";
import {consentUnanswered} from "../../lib/triage/consent-unanswered.mjs";
import styles from "./TriageAssessmentWorkspace.module.css";

/**
 * M03-S03 second-clinician step: set the priority of a signed assessment. A signed case leaves the facility queue, so it is read from the
 * AWAITING_PRIORITY view (no time limit, so a signed case cannot drop out of reach). Labels come only from the hospital's active acuity policy. The panel is not shown to a role
 * that cannot read those labels (triage:prioritize); where the hospital asks for a second person, the server refuses the signer.
 */
type Row={patientId:string;caseId:string;stage:string;revision:number;arrivedAt:string};
type Label={code:string;labelEn:string;labelFr:string};
const TEXT={
 en:{title:"Set priority",hint:"Signed assessments that have no priority yet.",patient:"Signed assessment",priority:"Priority",none:"Select",set:"Set priority",
  empty:"No signed assessment is waiting for a priority.",noPolicy:"The hospital has not published its priority levels yet, so no priority can be set. Ask the administrator.",failed:"The list of signed assessments could not be loaded. This does not mean none is waiting.",
  labelsUnread:"The priority levels could not be read, so no priority can be set from here yet.",loading:"Loading signed assessments…",retry:"Try again",confirm:"Set the priority of {name} to {priority}?",
  truncated:"The list is long; not every case is shown.",done:"Priority recorded.",maker:"The clinician who signed this assessment cannot set its priority.",refused:"The priority was not recorded. Refresh and try again.",arrived:"arrived"},
 fr:{title:"Définir la priorité",hint:"Évaluations signées sans priorité.",patient:"Évaluation signée",priority:"Priorité",none:"Sélectionner",set:"Définir la priorité",
  empty:"Aucune évaluation signée n'attend de priorité.",noPolicy:"L'hôpital n'a pas encore publié ses niveaux de priorité ; aucune priorité ne peut être définie. Contactez l'administrateur.",failed:"La liste des évaluations signées n'a pas pu être chargée. Cela ne signifie pas qu'aucune n'attend.",
  labelsUnread:"Les niveaux de priorité n’ont pas pu être lus : aucune priorité ne peut encore être définie ici.",loading:"Chargement des évaluations signées…",retry:"Réessayer",confirm:"Définir la priorité de {name} sur {priority} ?",
  truncated:"La liste est longue ; tous les dossiers ne sont pas affichés.",done:"Priorité enregistrée.",maker:"Le clinicien qui a signé cette évaluation ne peut pas en définir la priorité.",refused:"La priorité n'a pas été enregistrée. Actualisez et réessayez.",arrived:"arrivé"}
} as const;
const get=(url:string)=>fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});

/** Cases whose priority a clinician must still set. It is shown only to people who may do so. */
export function SecondClinicianStep({lang,refreshKey,onChanged}:{lang:"en"|"fr";refreshKey:number;onChanged?:()=>void}){
 const t=TEXT[lang];
 const [labels,setLabels]=useState<Label[]|null|undefined>(undefined);
 const [rows,setRows]=useState<Row[]>([]),[state,setState]=useState<"loading"|"ready"|"failed">("loading"),[truncated,setTruncated]=useState(false),[unchecked,setUnchecked]=useState(0);
 const [standard,setStandard]=useState(false);
 const [caseId,setCaseId]=useState(""),[priority,setPriority]=useState(""),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<""|"done"|"maker"|"refused"|"lost">("");
 const commands=useRef(new Map<string,string>());
 const {ask,dialog}=useConfirmDialog(lang);

 const may=usePriorityRight();
 // A refusal keeps the panel hidden. A slow or failed reading is said, with a way to ask again: a hidden panel looks as if nothing waits for a priority.
 const [labelsFailed,setLabelsFailed]=useState(false),[labelsAsk,setLabelsAsk]=useState(0);
 useEffect(()=>{let live=true;if(may)void (async()=>{
  try{
   const r=await get("/api/clinical/triage/acuity-labels");
   if(!live)return;
   setLabelsFailed(r.status!==200&&![401,403,404].includes(r.status));
   if(r.status!==200)return;
   const v=await r.json() as {active?:{standard?:boolean;labels?:Label[]}|null};
   if(live)setStandard(v.active?.standard===true);
   if(live)setLabels(v.active&&Array.isArray(v.active.labels)?v.active.labels:null);
  }catch{if(live)setLabelsFailed(true);}
 })();return()=>{live=false;};},[may,labelsAsk]);
 const load=useCallback(async()=>{
  try{
   const r=await get("/api/clinical/triage/facility-queue?view=AWAITING_PRIORITY");
   const v=r.status===200?await r.json() as {items?:Row[];truncated?:boolean}:null;
   if(!v||!Array.isArray(v.items)){setState("failed");return;}
   notePriorityRight(v);
   setRows(v.items.filter(x=>x.stage==="ASSESSED"));setTruncated(v.truncated===true);setUnchecked(consentUnanswered(v));setState("ready");
  }catch{setState("failed");}
 },[]);
 const allowed=labels!==undefined;
 // No list of the page has said yet whether this job may read the names: this panel's own list is read for the answer.
 useEffect(()=>{if(priorityRight()===undefined)void load();},[load]);
 useEffect(()=>{if(allowed)void load();},[allowed,load,refreshKey]);
 useAutoRefresh(load,allowed);
 const who=usePatientIdentities(rows.map(r=>r.patientId));
 const row=rows.find(r=>r.caseId===caseId)??null;

 async function submit(e:React.FormEvent){
  e.preventDefault();
  if(!row||!priority||busy)return;
  const chosen=(labels??[]).find(l=>l.code===priority);
  if(!await ask({title:t.set,message:t.confirm.replace("{name}",patientLabel(who[row.patientId],lang)).replace("{priority}",chosen?(lang==="fr"?chosen.labelFr:chosen.labelEn):t.priority),confirmLabel:t.set,tone:"primary"}))return;
  setBusy(true);setNotice("");
  const key=[row.caseId,row.revision,priority].join("|");
  const commandId=commands.current.get(key)??uuidV4();commands.current.set(key,commandId);
  try{
   const r=await fetch("/api/clinical/triage/commands/"+row.patientId+"/"+row.caseId,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",
    body:JSON.stringify({screen:"M03-S03",commandId,expectedRevision:row.revision,action:"CLINICIAN_PRIORITY_SET",text:priority})});
   if(r.status===200){setNotice("done");setCaseId("");setPriority("");onChanged?.();}
   else{let v:{error?:unknown;code?:unknown}|null=null;try{v=await r.json();}catch{v=null;}
    setNotice(v?.error==="maker_checker_required"||v?.code==="maker_checker_required"?"maker":mayBeSaved({status:r.status,code:String(v?.code??v?.error??"")})?"lost":"refused");}
   await load();
  // Sent without an answer: it may be recorded, and the same choice pressed again keeps its command id.
  }catch{setNotice(n=>n||"lost");}
  finally{setBusy(false);}
 }

 if(!allowed)return may&&labelsFailed?<section className={styles.card} aria-label={t.title}><h2><ShieldCheck aria-hidden="true"/>{t.title}</h2>
  <StateMessage kind="unavailable" message={t.labelsUnread} action={<button type="button" className={styles.secondary} onClick={()=>setLabelsAsk(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/></section>:null;
 return <><form className={styles.card} onSubmit={e=>void submit(e)} noValidate aria-label={t.title}>
  <h2><ShieldCheck aria-hidden="true"/>{t.title}</h2><p className={styles.hint}>{t.hint}</p>
  <StandardValuesNote show={standard} lang={lang}/>
  {labels===null?<StateMessage kind="unavailable" message={t.noPolicy}/>:
   state==="loading"?<StateMessage kind="loading" message={t.loading}/>:
   state==="failed"?<StateMessage kind="error" message={t.failed} action={<button type="button" className={styles.secondary} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>:
   rows.length===0&&unchecked?<ConsentCheckNotice count={unchecked} lang={lang} onRetry={()=>void load()}/>:
   rows.length===0?<StateMessage kind="empty" message={t.empty}/>:
   <><div className={styles.grid}>
     <div className={styles.field}><label htmlFor="m03-s03-signed">{t.patient}</label>
      <select id="m03-s03-signed" value={caseId} onChange={e=>{setCaseId(e.target.value);setPriority("");setNotice("");}}><option value="">{t.none}</option>
       {rows.map(r=><option key={r.caseId} value={r.caseId}>{patientLabel(who[r.patientId],lang)} · {t.arrived} {showTime(r.arrivedAt)}</option>)}</select></div>
     <div className={styles.field}><label htmlFor="m03-s03-priority">{t.priority}</label>
      <select id="m03-s03-priority" value={priority} onChange={e=>setPriority(e.target.value)}><option value="">{t.none}</option>
       {(labels??[]).map(l=><option key={l.code} value={l.code}>{lang==="fr"?l.labelFr:l.labelEn}</option>)}</select></div>
    </div>
    {truncated&&<p className={styles.hint} role="note">{t.truncated}</p>}
    <div className={styles.actions}><button type="submit" className={styles.secondary} disabled={busy||!row||!priority}><ShieldCheck aria-hidden="true"/>{t.set}</button></div></>}
  <div aria-live="polite">{notice&&<p className={notice==="done"?styles.ok:styles.alert} role={notice==="done"?"status":"alert"}>{notice==="done"?<CircleCheck aria-hidden="true"/>:<CircleAlert aria-hidden="true"/>}{notice==="lost"?answerLostText(lang):t[notice]}</p>}</div>
 </form>{dialog}</>;
}
