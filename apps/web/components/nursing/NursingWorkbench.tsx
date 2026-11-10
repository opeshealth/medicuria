"use client";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLangSync} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import styles from "../../app/workforce/referrals/referrals.module.css";
/**
 * M10 nursing screens M10-S01..S05 on the EXISTING canonical routes (GATED BUILD, Issue #71: disabled by default, fail closed).
 * Talks only to the same-origin BFF /api/nursing/proxy; no tenant, facility, actor or status is ever sent. The server answers
 * 503 module_not_authorized until the module is explicitly authorized; this screen then shows a plain refusal and offers no action.
 * No clinical content is built in: policies, categories, reason sets and wording are governed configuration or clinician-entered.
 */
export type Screen="M10-S01"|"M10-S02"|"M10-S03"|"M10-S04"|"M10-S05";
type Locale="en"|"fr";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const HANDOFF="synq.m10.worklist.encounter";
const REASON=/^[A-Z][A-Z0-9_]{2,63}$/;
const dict={
 en:{language:"Language",gated:"Gated build (Issue #71): not clinically certified, disabled until independently authorized.",notAuthorized:"This module is not authorized for use. No action is available.",
  notIntegrated:"The clinical cell is not integrated for this module yet.",signin:"Hospital sign-in required.",forbidden:"Your role cannot do this.",ok:"The server accepted the action.",refused:"Action refused: ",invalid:"Check the entered values.",
  load:"Load",ward:"Ward UUID",encounter:"Encounter UUID",patient:"Patient UUID",plan:"Care plan UUID",task:"Task UUID",assignee:"Assignee UUID",receiver:"Receiving nurse UUID",
  empty:"Nothing to show.",overdue:"OVERDUE",onTime:"on time",due:"Due",status:"Status",priority:"Priority",assigned:"Assigned to",category:"Category",open:"Open care plan",
  s01:"Ward nursing worklist",s02:"Nursing care plan",s03:"Nursing task execution",s04:"Shift handover",s05:"Care plan review",
  title:"Title",goals:"Goals (one per line)",activities:"Interventions (one per line, entered by the nurse)",frequency:"Frequency (text)",reviewDate:"Review date (YYYY-MM-DD)",
  createDraft:"Create draft",publish:"Publish care plan",proposeRevision:"Propose revision",version:"Version",revisions:"Revision history (nothing is overwritten)",
  perform:"Record task outcome",note:"Note (optional)",notDone:"Mark not done",reasonCode:"Reason code (e.g. PATIENT_UNAVAILABLE)",verify:"Verify (independent)",assign:"Assign",cancel:"Cancel task",events:"Task ledger",
  mine:"My open tasks",toVerify:"Awaiting verification",situation:"Situation",background:"Background",assessment:"Assessment",recommendation:"Recommendation",outstanding:"Outstanding task UUIDs (comma separated)",
  submit:"Submit handover",inbox:"My handover inbox",acknowledge:"Acknowledge handover",reject:"Reject",handoverNote:"A handover is complete only after the designated receiving nurse acknowledges it.",
  approve:"Approve revised plan",pending:"Pending revision",decisionReason:"Rejection reason code",noPending:"No revision is waiting for review."},
 fr:{language:"Langue",gated:"Version sous réserve (ticket 71) : non certifiée cliniquement, désactivée tant qu'elle n'est pas autorisée par un examen indépendant.",notAuthorized:"Ce module n'est pas autorisé. Aucune action n'est disponible.",
  notIntegrated:"La cellule clinique n'est pas encore intégrée pour ce module.",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cette action.",ok:"Action acceptée par le serveur.",refused:"Action refusée : ",invalid:"Vérifiez les valeurs saisies.",
  load:"Charger",ward:"UUID du service",encounter:"UUID du séjour",patient:"UUID du patient",plan:"UUID du plan de soins",task:"UUID de la tâche",assignee:"UUID de l'infirmier assigné",receiver:"UUID de l'infirmier destinataire",
  empty:"Rien à afficher.",overdue:"EN RETARD",onTime:"dans les temps",due:"Échéance",status:"État",priority:"Priorité",assigned:"Assigné à",category:"Catégorie",open:"Ouvrir le plan de soins",
  s01:"Liste de travail infirmière du service",s02:"Plan de soins infirmiers",s03:"Exécution des tâches infirmières",s04:"Transmission de relève",s05:"Revue du plan de soins",
  title:"Titre",goals:"Objectifs (un par ligne)",activities:"Interventions (une par ligne, saisies par l'infirmier)",frequency:"Fréquence (texte)",reviewDate:"Date de revue (AAAA-MM-JJ)",
  createDraft:"Créer un brouillon",publish:"Publier le plan de soins",proposeRevision:"Proposer une révision",version:"Version",revisions:"Historique des révisions (rien n'est écrasé)",
  perform:"Enregistrer le résultat de la tâche",note:"Note (facultative)",notDone:"Marquer non réalisée",reasonCode:"Code du motif (ex. PATIENT_UNAVAILABLE)",verify:"Vérifier (indépendant)",assign:"Assigner",cancel:"Annuler la tâche",events:"Journal de la tâche",
  mine:"Mes tâches ouvertes",toVerify:"En attente de vérification",situation:"Situation",background:"Contexte",assessment:"Évaluation",recommendation:"Recommandation",outstanding:"UUID des tâches en cours (séparés par des virgules)",
  submit:"Soumettre la transmission",inbox:"Ma boîte de transmissions",acknowledge:"Accuser réception",reject:"Rejeter",handoverNote:"Une transmission n'est terminée qu'après l'accusé de réception de l'infirmier destinataire désigné.",
  approve:"Approuver le plan révisé",pending:"Révision en attente",decisionReason:"Code du motif de rejet",noPending:"Aucune révision n'attend de revue."}
} as const;
type Json=Record<string,unknown>;
type Res={ok:true;data:Json;status:number}|{ok:false;error:string;status:number};
function csrf(){
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
async function call(method:"GET"|"POST",route:string,body?:unknown,query?:string):Promise<Res>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={"Accept":"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["x-synq-ops-csrf"]=csrf();}
 try{
  const res=await fetch("/api/nursing/proxy/"+route+(query?"?"+query:""),{method,headers,cache:"no-store",credentials:"same-origin",body:method==="POST"?JSON.stringify(body??{}):undefined});
  let value:unknown;
  try{value=await res.json();}catch{return {ok:false,status:503,error:"invalid_response"};}
  const o=(value&&typeof value==="object"?value:{}) as Json;
  if(res.ok)return {ok:true,data:o,status:res.status};
  return {ok:false,status:res.status,error:typeof o.code==="string"?o.code:typeof o.error==="string"?o.error:"request_failed"};
 }catch{return {ok:false,error:"nursing_unavailable",status:0};}
}
function Field({id,label,value,onChange,area}:{id:string;label:string;value:string;onChange:(v:string)=>void;area?:boolean}){
 return <label className={styles.field} htmlFor={id}>{label}{area
  ?<textarea id={id} rows={3} value={value} spellCheck={false} onChange={e=>onChange(e.target.value)}/>
  :<input id={id} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/>}</label>;
}
const lines=(s:string)=>s.split("\n").map(x=>x.trim()).filter(Boolean);
const arr=(v:unknown):Json[]=>Array.isArray(v)?v as Json[]:[];
const str=(v:unknown)=>typeof v==="string"?v:"";

export function NursingWorkbench({screen}:{screen:Screen}){
 const [lang,setLang]=useState<Locale>("en");useShellLangSync(setLang);const t=dict[lang];
 useEffect(()=>{try{const s=window.localStorage.getItem("synq_lang");if(s==="fr"||s==="en")setLang(s);}catch{/* storage may be blocked */}},[]);
 const changeLang=(v:Locale)=>{setLang(v);try{window.localStorage.setItem("synq_lang",v);}catch{/* ignore */}};
 const [f,setF]=useState({ward:"",encounter:"",patient:"",plan:"",task:"",assignee:"",receiver:"",title:"",goals:"",activities:"",frequency:"",reviewDate:"",note:"",reason:"",outstanding:"",
  situation:"",background:"",assessment:"",recommendation:""});
 const set=(k:keyof typeof f)=>(v:string)=>setF(s=>({...s,[k]:v}));
 const [state,setState]=useState<"idle"|"ready"|"gated"|"integrated"|"signin"|"forbidden"|"error">("idle");
 const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [tasks,setTasks]=useState<Json[]>([]),[planDoc,setPlanDoc]=useState<Json|null>(null),[taskDoc,setTaskDoc]=useState<Json|null>(null),[inbox,setInbox]=useState<Json[]>([]);
 const pending=useRef<Record<string,string>>({});
 /** A command id is kept until the action succeeds, so a retry after a lost response is an idempotent replay, not a second action. */
 const commandId=(key:string)=>(pending.current[key]??=crypto.randomUUID());
 useEffect(()=>{
  // The worklist hands the encounter to the care plan through same-tab sessionStorage, read once, so no identifier is put in the URL.
  try{const h=window.sessionStorage.getItem(HANDOFF)||"";window.sessionStorage.removeItem(HANDOFF);if(UUID.test(h)&&screen==="M10-S02")setF(s=>({...s,encounter:h.toLowerCase()}));}catch{/* ignore */}
 },[screen]);
 const fail=useCallback((r:{error:string;status:number})=>{
  if(r.error==="module_not_authorized"){setState("gated");return;}
  if(r.error==="cell_not_integrated"){setState("integrated");return;}
  if(r.status===401){setState("signin");return;}
  if(r.status===403){setState("forbidden");setNotice(t.refused+r.error.replaceAll("_"," "));return;}
  setNotice(t.refused+r.error.replaceAll("_"," "));
 },[t.refused]);
 const read=useCallback(async(route:string,query?:string)=>{
  const r=await call("GET",route,undefined,query);
  if(!r.ok){fail(r);return null;}
  setState("ready");setNotice("");return r.data;
 },[fail]);
 const act=async(key:string,route:string,body:Json,after?:()=>Promise<void>)=>{
  if(busy)return;setBusy(true);setNotice("");
  try{
   const r=await call("POST",route,{commandId:commandId(key),...body});
   if(!r.ok){fail(r);if(r.status!==0&&r.status!==503)delete pending.current[key];return;}
   delete pending.current[key];setNotice(t.ok);setState("ready");if(after)await after();
  }finally{setBusy(false);}
 };
 const ok=(v:string)=>UUID.test(v);
 const version=(d:Json|null)=>typeof d?.version==="number"?d.version:0;

 const loadWard=async()=>{if(!ok(f.ward)){setNotice(t.invalid);return;}const d=await read("wards/"+f.ward.toLowerCase()+"/tasks","limit=100");if(d)setTasks(arr(d.tasks));};
 const loadMine=async()=>{const d=await read("my-tasks","limit=100");if(d)setTasks(arr(d.tasks));};
 const loadVerify=async()=>{const d=await read("tasks-to-verify","limit=100");if(d)setTasks(arr(d.tasks));};
 const loadPlan=async(id=f.plan)=>{if(!ok(id)){setNotice(t.invalid);return;}const d=await read("care-plans/"+id.toLowerCase());if(d)setPlanDoc(d);};
 const loadPlans=async()=>{
  if(!ok(f.encounter)){setNotice(t.invalid);return;}
  const d=await read("encounters/"+f.encounter.toLowerCase()+"/care-plans");
  const first=d?arr(d.carePlans)[0]:undefined;
  if(first&&typeof first.planId==="string"){setF(s=>({...s,plan:first.planId as string}));await loadPlan(first.planId as string);}else setPlanDoc(null);
 };
 const loadTask=async(id=f.task)=>{if(!ok(id)){setNotice(t.invalid);return;}const d=await read("tasks/"+id.toLowerCase());if(d)setTaskDoc(d);};
 const loadInbox=async()=>{const d=await read("my-handovers");if(d)setInbox(arr(d.handovers));};

 const content=()=>({title:f.title.trim(),
  ...(lines(f.goals).length?{goals:lines(f.goals).map(description=>({description}))}:{}),
  ...(lines(f.activities).length?{activities:lines(f.activities).map(description=>({description,...(f.frequency.trim()?{frequencyText:f.frequency.trim()}:{})}))}:{}),
  ...(f.reviewDate.trim()?{reviewDate:f.reviewDate.trim()}:{})});
 const contentOk=()=>f.title.trim().length>0&&f.title.length<=200;

 const taskTable=(rows:Json[],open:(id:string,encounter:string)=>void)=>!rows.length?<p role="status">{t.empty}</p>:
  <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.category}</th><th>{t.priority}</th><th>{t.due}</th><th>{t.status}</th><th>{t.assigned}</th><th></th></tr></thead>
   <tbody>{rows.map(r=><tr key={str(r.taskId)}><td>{str(r.categoryDisplay)}<br/><span className={styles.muted}>{str(r.description)}</span></td><td>{str(r.priority)}</td><td>{str(r.dueAt).replace("T"," ").slice(0,16)}</td>
    <td>{str(r.status).replaceAll("_"," ")}{r.verificationPending===true?" · "+t.toVerify:""}{" "}<strong>{r.overdue===true?t.overdue:t.onTime}</strong></td><td>{str(r.assignedTo).slice(0,8)}</td>
    <td><button type="button" onClick={()=>open(str(r.taskId),str(r.encounterId))}>{t.open}</button></td></tr>)}</tbody></table></div>;

 const head=<>
  <div className={styles.head}><div><p className={styles.eyebrow}>SYNQORIA · M10 · {screen}</p><h1>{t[screen==="M10-S01"?"s01":screen==="M10-S02"?"s02":screen==="M10-S03"?"s03":screen==="M10-S04"?"s04":"s05"]}</h1></div>
   <label className={styles.lang}>{t.language}<select value={lang} onChange={e=>changeLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></div>
  <p className={styles.warning} role="note">{t.gated}</p>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="gated"&&<div role="alert"><RefusalState kind="off"/></div>}
  {state==="integrated"&&<div role="alert"><RefusalState kind="setup"/></div>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
 </>;
 const locked=state==="gated"||state==="integrated";
 const revs=arr(planDoc?.revisions);
 const pendingRev=revs.find(r=>r.status==="PROPOSED");

 return <main className={styles.root} lang={lang} data-real-screen-id={screen}>
  {head}
  {screen==="M10-S01"&&!locked&&<div className={styles.panel}>
   <div className={styles.grid}><Field id="nw-ward" label={t.ward} value={f.ward} onChange={set("ward")}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void loadWard()}>{t.load}</button>
    <button type="button" disabled={busy} onClick={()=>void loadMine()}>{t.mine}</button><button type="button" disabled={busy} onClick={()=>void loadVerify()}>{t.toVerify}</button></div>
   {state==="ready"&&taskTable(tasks,(_id,enc)=>{try{window.sessionStorage.setItem(HANDOFF,enc);}catch{/* ignore */}window.location.href="/workforce/clinical/M10-S02";})}
  </div>}

  {screen==="M10-S02"&&!locked&&<div className={styles.panel}>
   <div className={styles.grid}><Field id="nw-enc" label={t.encounter} value={f.encounter} onChange={set("encounter")}/><Field id="nw-pat" label={t.patient} value={f.patient} onChange={set("patient")}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void loadPlans()}>{t.load}</button></div>
   <div className={styles.grid}><Field id="nw-title" label={t.title} value={f.title} onChange={set("title")}/><Field id="nw-rd" label={t.reviewDate} value={f.reviewDate} onChange={set("reviewDate")}/><Field id="nw-fr" label={t.frequency} value={f.frequency} onChange={set("frequency")}/></div>
   <div className={styles.grid}><Field id="nw-goals" label={t.goals} value={f.goals} onChange={set("goals")} area/><Field id="nw-acts" label={t.activities} value={f.activities} onChange={set("activities")} area/></div>
   <div className={styles.actions}>
    <button type="button" disabled={busy||!ok(f.encounter)||!ok(f.patient)||!contentOk()} onClick={()=>void act("plan-create","encounters/"+f.encounter.toLowerCase()+"/care-plans",{patientId:f.patient.toLowerCase(),content:content()},loadPlans)}>{t.createDraft}</button>
    <button type="button" disabled={busy||!planDoc||planDoc.status!=="DRAFT"} onClick={()=>void act("plan-publish-"+f.plan+version(planDoc),"care-plans/"+f.plan.toLowerCase()+"/publish",{expectedVersion:version(planDoc)},()=>loadPlan())}>{t.publish}</button>
    <button type="button" disabled={busy||!planDoc||planDoc.status!=="ACTIVE"||!contentOk()} onClick={()=>void act("plan-revise-"+f.plan+version(planDoc),"care-plans/"+f.plan.toLowerCase()+"/revisions",{expectedVersion:version(planDoc),baseRevision:typeof planDoc?.approvedRevision==="number"?planDoc.approvedRevision:1,content:content()},()=>loadPlan())}>{t.proposeRevision}</button></div>
   {planDoc&&<><h2>{t.revisions}</h2><p>{str(planDoc.status)} · {t.version} {version(planDoc)}</p>
    <ul>{revs.map(r=><li key={String(r.revision)}>#{String(r.revision)} · {str(r.status)} · {str((r.content as Json|undefined)?.title)}</li>)}</ul></>}
  </div>}

  {screen==="M10-S03"&&!locked&&<div className={styles.panel}>
   <div className={styles.grid}><Field id="nw-task" label={t.task} value={f.task} onChange={set("task")}/><Field id="nw-asg" label={t.assignee} value={f.assignee} onChange={set("assignee")}/>
    <Field id="nw-note" label={t.note} value={f.note} onChange={set("note")}/><Field id="nw-rs" label={t.reasonCode} value={f.reason} onChange={set("reason")}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void loadTask()}>{t.load}</button><button type="button" disabled={busy} onClick={()=>void loadMine()}>{t.mine}</button></div>
   {tasks.length>0&&taskTable(tasks,id=>{setF(s=>({...s,task:id}));void loadTask(id);})}
   {taskDoc&&<><p>{str(taskDoc.categoryDisplay)} · {str(taskDoc.status)} · <strong>{taskDoc.overdue===true?t.overdue:t.onTime}</strong> · {t.version} {version(taskDoc)}</p>
    <div className={styles.actions}>
     <button type="button" disabled={busy||taskDoc.status!=="ASSIGNED"} onClick={()=>void act("perform-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/perform",{expectedVersion:version(taskDoc),...(f.note.trim()?{note:f.note.trim()}:{})},()=>loadTask())}>{t.perform}</button>
     <button type="button" disabled={busy||taskDoc.status!=="ASSIGNED"||!REASON.test(f.reason)} onClick={()=>void act("notdone-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/not-done",{expectedVersion:version(taskDoc),reasonCode:f.reason,...(f.note.trim()?{note:f.note.trim()}:{})},()=>loadTask())}>{t.notDone}</button>
     <button type="button" disabled={busy||taskDoc.status!=="PERFORMED"||taskDoc.requiresVerification!==true} onClick={()=>void act("verify-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/verify",{expectedVersion:version(taskDoc)},()=>loadTask())}>{t.verify}</button>
     <button type="button" disabled={busy||!ok(f.assignee)||(taskDoc.status!=="PLANNED"&&taskDoc.status!=="ASSIGNED")} onClick={()=>void act("assign-"+f.task+version(taskDoc)+f.assignee,"tasks/"+f.task.toLowerCase()+"/assign",{expectedVersion:version(taskDoc),assigneeId:f.assignee.toLowerCase()},()=>loadTask())}>{t.assign}</button>
     <button type="button" disabled={busy||!REASON.test(f.reason)||(taskDoc.status!=="PLANNED"&&taskDoc.status!=="ASSIGNED")} onClick={()=>void act("cancel-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/cancel",{expectedVersion:version(taskDoc),reasonCode:f.reason},()=>loadTask())}>{t.cancel}</button></div>
    <h2>{t.events}</h2><ol>{arr(taskDoc.events).map(e=><li key={String(e.seq)}>{str(e.type)} · {str(e.at).replace("T"," ").slice(0,16)} · {str(e.actorId).slice(0,8)}</li>)}</ol></>}
  </div>}

  {screen==="M10-S04"&&!locked&&<div className={styles.panel}>
   <p role="note">{t.handoverNote}</p>
   <div className={styles.grid}><Field id="nw-enc" label={t.encounter} value={f.encounter} onChange={set("encounter")}/><Field id="nw-pat" label={t.patient} value={f.patient} onChange={set("patient")}/><Field id="nw-rcv" label={t.receiver} value={f.receiver} onChange={set("receiver")}/>
    <Field id="nw-out" label={t.outstanding} value={f.outstanding} onChange={set("outstanding")}/></div>
   <div className={styles.grid}><Field id="nw-s" label={t.situation} value={f.situation} onChange={set("situation")} area/><Field id="nw-b" label={t.background} value={f.background} onChange={set("background")} area/>
    <Field id="nw-a" label={t.assessment} value={f.assessment} onChange={set("assessment")} area/><Field id="nw-r" label={t.recommendation} value={f.recommendation} onChange={set("recommendation")} area/></div>
   <div className={styles.actions}>
    <button type="button" disabled={busy||!ok(f.encounter)||!ok(f.patient)||!ok(f.receiver)||![f.situation,f.background,f.assessment,f.recommendation].every(x=>x.trim().length>0)}
     onClick={()=>{const ids=f.outstanding.split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);if(!ids.every(ok)){setNotice(t.invalid);return;}
      void act("ho-submit","encounters/"+f.encounter.toLowerCase()+"/handovers",{patientId:f.patient.toLowerCase(),receiverId:f.receiver.toLowerCase(),situation:f.situation.trim(),background:f.background.trim(),assessment:f.assessment.trim(),recommendation:f.recommendation.trim(),outstandingTaskIds:ids});}}>{t.submit}</button>
    <button type="button" disabled={busy} onClick={()=>void loadInbox()}>{t.inbox}</button></div>
   {state==="ready"&&inbox.length>0&&<ul>{inbox.map(h=><li key={str(h.handoverId)}><p><strong>S</strong> {str(h.situation)} <strong>B</strong> {str(h.background)} <strong>A</strong> {str(h.assessment)} <strong>R</strong> {str(h.recommendation)}</p>
    <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void act("ho-ack-"+str(h.handoverId),"handovers/"+str(h.handoverId)+"/acknowledge",{},loadInbox)}>{t.acknowledge}</button>
     <button type="button" disabled={busy||!REASON.test(f.reason)} onClick={()=>void act("ho-rej-"+str(h.handoverId),"handovers/"+str(h.handoverId)+"/reject",{reasonCode:f.reason},loadInbox)}>{t.reject}</button></div></li>)}</ul>}
   <div className={styles.grid}><Field id="nw-rs" label={t.reasonCode} value={f.reason} onChange={set("reason")}/></div>
  </div>}

  {screen==="M10-S05"&&!locked&&<div className={styles.panel}>
   <div className={styles.grid}><Field id="nw-plan" label={t.plan} value={f.plan} onChange={set("plan")}/><Field id="nw-rs" label={t.decisionReason} value={f.reason} onChange={set("reason")}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void loadPlan()}>{t.load}</button></div>
   {planDoc&&<><p>{str(planDoc.status)} · {t.version} {version(planDoc)}</p>
    {pendingRev?<><h2>{t.pending} #{String(pendingRev.revision)}</h2><pre>{JSON.stringify(pendingRev.content,null,1)}</pre>
     <div className={styles.actions}>
      <button type="button" disabled={busy} onClick={()=>void act("plan-approve-"+f.plan+String(pendingRev.revision),"care-plans/"+f.plan.toLowerCase()+"/revisions/"+String(pendingRev.revision)+"/decision",{expectedVersion:version(planDoc),decision:"APPROVE"},()=>loadPlan())}>{t.approve}</button>
      <button type="button" disabled={busy||!REASON.test(f.reason)} onClick={()=>void act("plan-reject-"+f.plan+String(pendingRev.revision),"care-plans/"+f.plan.toLowerCase()+"/revisions/"+String(pendingRev.revision)+"/decision",{expectedVersion:version(planDoc),decision:"REJECT",reasonCode:f.reason},()=>loadPlan())}>{t.reject}</button></div></>
     :<p role="status">{t.noPending}</p>}</>}
  </div>}
 </main>;
}
