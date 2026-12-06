"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {containDialogFocus} from "../../lib/ui/dialog";

import {screenPath,screenIdForHref} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState,refusalTitle} from "../app-shell/RefusalState";
import {isOutage,UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {MyWorkday} from "../hr/MyWorkday";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useRef,useState} from "react";
import {ArrowLeft,ClipboardList,ChevronRight,Ban,Check,ClipboardCheck,Eraser,FilePen,Inbox,Pencil,RefreshCw,Save,Send,Trash2,User,UserPlus,X} from "lucide-react";
import styles from "./nursing-workspace.module.css";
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
 en:{workspace:"Nursing workspace",back:"Back to worklist",care:"Care plan",work:"Care tasks",handover:"Handover",review:"Plan review",openTask:"Open task",context:"Current care context",start:"Open your tasks, or enter a verified ward reference to load the ward worklist.",loading:"Loading nursing work…",unsaved:"You have unsaved changes. Use the action for this form to save them before leaving.",discardTitle:"Leave these changes?",keep:"Keep editing",discard:"Discard changes and continue",clear:"Clear form",noContext:"Select a task from the worklist to carry its patient and encounter into care.",notLoaded:"Load a nursing worklist to begin.",language:"Language",gated:"Clinical use is not certified. Nursing actions require independent hospital authorization.",notAuthorized:"This module is not authorized for use. No action is available.",
  notIntegrated:"The clinical cell is not integrated for this module yet.",signin:"Hospital sign-in required.",forbidden:"Your role cannot do this.",ok:"The server accepted the action.",refused:"Action refused: ",invalid:"Check the entered values.",
  load:"Load",ward:"Ward reference",encounter:"Encounter reference",patient:"Patient reference",plan:"Care plan reference",task:"Task reference",assignee:"Assigned nurse reference",receiver:"Receiving nurse reference",
  empty:"Nothing to show.",overdue:"Overdue",onTime:"on time",due:"Due",status:"Status",priority:"Priority",assigned:"Assigned to",category:"Category",open:"Open care plan",
  s01:"Ward nursing worklist",s02:"Nursing care plan",s03:"Nursing task execution",s04:"Shift handover",s05:"Care plan review",
  title:"Title",goals:"Goals (one per line)",activities:"Interventions (one per line, entered by the nurse)",frequency:"Frequency (text)",reviewDate:"Review date (YYYY-MM-DD)",
  createDraft:"Create draft",publish:"Publish care plan",proposeRevision:"Propose revision",version:"Version",revisions:"Revision history (nothing is overwritten)",
  perform:"Record task outcome",note:"Note (optional)",notDone:"Mark not done",reasonCode:"Reason code (e.g. PATIENT_UNAVAILABLE)",verify:"Verify (independent)",assign:"Assign",cancel:"Cancel task",events:"Task ledger",
  mine:"My open tasks",toVerify:"Awaiting verification",situation:"Situation",background:"Background",assessment:"Assessment",recommendation:"Recommendation",outstanding:"Outstanding task references (comma separated)",
  submit:"Submit handover",inbox:"My handover inbox",acknowledge:"Acknowledge handover",reject:"Reject",handoverNote:"A handover is complete only after the designated receiving nurse acknowledges it.",
  approve:"Approve revised plan",pending:"Pending revision",decisionReason:"Rejection reason code",noPending:"No revision is waiting for review."},
 fr:{workspace:"Espace infirmier",back:"Retour à la liste de travail",care:"Plan de soins",work:"Tâches de soins",handover:"Transmission",review:"Revue du plan",openTask:"Ouvrir la tâche",context:"Contexte de soins actuel",start:"Ouvrez vos tâches ou saisissez une référence de service vérifiée pour charger sa liste de travail.",loading:"Chargement du travail infirmier…",unsaved:"Des modifications ne sont pas enregistrées. Utilisez l’action du formulaire pour les enregistrer avant de quitter.",discardTitle:"Quitter ces modifications ?",keep:"Continuer la saisie",discard:"Abandonner et continuer",clear:"Effacer le formulaire",noContext:"Sélectionnez une tâche dans la liste pour conserver son patient et son séjour dans les soins.",notLoaded:"Chargez une liste de travail infirmière pour commencer.",language:"Langue",gated:"L’utilisation clinique n’est pas certifiée. Les actions infirmières nécessitent une autorisation hospitalière indépendante.",notAuthorized:"Ce module n'est pas autorisé. Aucune action n'est disponible.",
  notIntegrated:"La cellule clinique n'est pas encore intégrée pour ce module.",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cette action.",ok:"Action acceptée par le serveur.",refused:"Action refusée : ",invalid:"Vérifiez les valeurs saisies.",
  load:"Charger",ward:"Référence du service",encounter:"Référence du séjour",patient:"Référence du patient",plan:"Référence du plan de soins",task:"Référence de la tâche",assignee:"Référence de l'infirmier assigné",receiver:"Référence de l'infirmier destinataire",
  empty:"Rien à afficher.",overdue:"En retard",onTime:"dans les temps",due:"Échéance",status:"État",priority:"Priorité",assigned:"Assigné à",category:"Catégorie",open:"Ouvrir le plan de soins",
  s01:"Liste de travail infirmière du service",s02:"Plan de soins infirmiers",s03:"Exécution des tâches infirmières",s04:"Transmission de relève",s05:"Revue du plan de soins",
  title:"Titre",goals:"Objectifs (un par ligne)",activities:"Interventions (une par ligne, saisies par l'infirmier)",frequency:"Fréquence (texte)",reviewDate:"Date de revue (AAAA-MM-JJ)",
  createDraft:"Créer un brouillon",publish:"Publier le plan de soins",proposeRevision:"Proposer une révision",version:"Version",revisions:"Historique des révisions (rien n'est écrasé)",
  perform:"Enregistrer le résultat de la tâche",note:"Note (facultative)",notDone:"Marquer non réalisée",reasonCode:"Code du motif (ex. PATIENT_UNAVAILABLE)",verify:"Vérifier (indépendant)",assign:"Assigner",cancel:"Annuler la tâche",events:"Journal de la tâche",
  mine:"Mes tâches ouvertes",toVerify:"En attente de vérification",situation:"Situation",background:"Contexte",assessment:"Évaluation",recommendation:"Recommandation",outstanding:"Références des tâches en cours (séparées par des virgules)",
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
function Field({id,label,value,onChange,area,disabled}:{id:string;label:string;value:string;onChange:(v:string)=>void;area?:boolean;disabled?:boolean}){
 return <label className={styles.field} htmlFor={id}>{label}{area
  ?<textarea disabled={disabled} id={id} rows={3} value={value} spellCheck={false} onChange={e=>onChange(e.target.value)}/>
  :<input disabled={disabled} id={id} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/>}</label>;
}
const lines=(s:string)=>s.split("\n").map(x=>x.trim()).filter(Boolean);
const arr=(v:unknown):Json[]=>Array.isArray(v)?v.filter(item=>item&&typeof item==="object"&&!Array.isArray(item)) as Json[]:[];
const str=(v:unknown)=>typeof v==="string"?v:"";

export function NursingWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [view,setView]=useState<Screen>(screen);
 useEffect(()=>{setView(screen);},[screen]);
 useEffect(()=>{const sync=()=>{const id=screenIdForHref(location.pathname+location.search+location.hash);if(id&&/^M10-S0[1-5]$/.test(id))setView(id as Screen);};window.addEventListener("popstate",sync);return()=>window.removeEventListener("popstate",sync);},[]);
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const enumLabels:Record<string,readonly [string,string]>={PLANNED:["Planned","Planifiée"],ASSIGNED:["Assigned","Assignée"],PERFORMED:["Performed","Réalisée"],REVIEWED:["Reviewed","Revue"],NOT_DONE:["Not performed","Non réalisée"],CANCELLED:["Cancelled","Annulée"],DRAFT:["Draft","Brouillon"],ACTIVE:["Active","Actif"],REVISED:["Revised","Révisé"],CLOSED:["Closed","Clôturé"],PROPOSED:["Proposed","Proposée"],APPROVED:["Approved","Approuvée"],REJECTED:["Rejected","Rejetée"],SUBMITTED:["Submitted","Soumise"],ACKNOWLEDGED:["Acknowledged","Accusée reçue"],ROUTINE:["Routine","Courante"],URGENT:["Urgent","Urgente"],ASAP:["As soon as possible","Dès que possible"],STAT:["Immediate","Immédiate"]};
 const display=(value:unknown)=>{const code=str(value);return enumLabels[code]?.[lang==="fr"?1:0]??stateLabel(code,lang);};
 const changeLang=(v:Locale)=>{setLang(v);};
 const [f,setF]=useState({ward:"",encounter:"",patient:"",plan:"",task:"",assignee:"",receiver:"",title:"",goals:"",activities:"",frequency:"",reviewDate:"",note:"",reason:"",outstanding:"",
  situation:"",background:"",assessment:"",recommendation:""});
 const [loading,setLoading]=useState(false);
 const loadingEpoch=useRef(0);
 const taskListEpoch=useRef(0);
 const writing=useRef(false);
 const draftKeys=["title","goals","activities","frequency","reviewDate","note","reason","outstanding","situation","background","assessment","recommendation","assignee","receiver"] as const;
 const baseline=useRef(JSON.stringify(draftKeys.map(()=>"")));
 const draftValue=JSON.stringify(draftKeys.map(key=>f[key]));
 const dirty=draftValue!==baseline.current;
 const [confirmLeave,setConfirmLeave]=useState(false);
 const leaveAction=useRef<null|(()=>void)>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const allowLeave=useRef(false);
 const context=useRef(f);context.current=f;
 const clearDrafts=()=>{baseline.current=JSON.stringify(draftKeys.map(()=>""));setF(previous=>{const next={...previous};for(const key of draftKeys)next[key]="";return next;});};
 const set=(key:keyof typeof f)=>(value:string)=>{
  if(writing.current)return;
  if(["patient","encounter","task","plan"].includes(key)){loadingEpoch.current++;setPlanDoc(null);setTaskDoc(null);setNotice("");}
  setF(previous=>({...previous,[key]:value}));
 };
 const askLeave=(action:()=>void)=>{if(writing.current)return;if(dirty){leaveAction.current=action;setConfirmLeave(true);}else action();};
 const navigate=(next:Screen)=>{setView(next);window.history.pushState(null,"",screenPath(next));window.dispatchEvent(new Event("medicuria:navigation-change"));};
 const openContext=(row:Json,next:Screen)=>{
  if(!UUID.test(str(row.taskId))||!UUID.test(str(row.encounterId))||!UUID.test(str(row.patientId))){setNotice(t.invalid);return;}
  askLeave(()=>{loadingEpoch.current++;setPlanDoc(null);setTaskDoc(null);clearDrafts();setF(previous=>({...previous,task:str(row.taskId),encounter:str(row.encounterId),patient:str(row.patientId),plan:""}));navigate(next);});
 };
 useEffect(()=>{if(!confirmLeave)return;dialog.current?.showModal();return()=>dialog.current?.close();},[confirmLeave]);
 useEffect(()=>{
  const before=(event:BeforeUnloadEvent)=>{if(!allowLeave.current&&(dirty||writing.current)){event.preventDefault();event.returnValue="";}};
  const click=(event:MouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;const anchor=event.target instanceof Element?event.target.closest("a[href]"):null;if(!(anchor instanceof HTMLAnchorElement)||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download"))return;const next=new URL(anchor.href,location.href);if(next.href===location.href||next.pathname===location.pathname&&next.search===location.search&&next.hash)return;if(!dirty&&!writing.current)return;event.preventDefault();event.stopImmediatePropagation();if(!writing.current)askLeave(()=>{allowLeave.current=true;location.assign(next.href);});};
  window.addEventListener("beforeunload",before);document.addEventListener("click",click,true);return()=>{window.removeEventListener("beforeunload",before);document.removeEventListener("click",click,true);};
 },[dirty]);
 const [state,setState]=useState<"idle"|"ready"|"gated"|"integrated"|"signin"|"forbidden"|"error">("idle");
 const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [tasks,setTasks]=useState<Json[]>([]),[planDoc,setPlanDoc]=useState<Json|null>(null),[taskDoc,setTaskDoc]=useState<Json|null>(null),[inbox,setInbox]=useState<Json[]>([]);
 const [readFailure,setReadFailure]=useState<ReadFailure|null>(null);
 const pending=useRef<Record<string,string>>({});
 /** A command id is kept until the action succeeds, so a retry after a lost response is an idempotent replay, not a second action. */
 const commandId=(key:string)=>(pending.current[key]??=crypto.randomUUID());
 useEffect(()=>{
  // Accept the earlier one-use encounter handoff for compatibility; the current worklist keeps context in memory.
  try{const h=window.sessionStorage.getItem(HANDOFF)||"";window.sessionStorage.removeItem(HANDOFF);if(UUID.test(h)&&screen==="M10-S02")setF(s=>({...s,encounter:h.toLowerCase()}));}catch{/* ignore */}
 },[screen]);
 const fail=useCallback((r:{error:string;status:number})=>{
  if(r.error==="module_not_authorized"){setState("gated");return;}
  if(r.error==="cell_not_integrated"){setState("integrated");return;}
  if(r.status===401){setState("signin");return;}
  if(r.status===403){setState("forbidden");setNotice(t.refused+serverMessage(r.error,lang));return;}
  setNotice(t.refused+serverMessage(r.error,lang));
 },[t.refused]);
 const read=useCallback(async(route:string,query?:string)=>{
  const epoch=loadingEpoch.current;
  const r=await call("GET",route,undefined,query);
  if(epoch!==loadingEpoch.current)return null;
  if(!r.ok){setReadFailure({status:r.status,code:r.error});fail(r);if(isOutage({status:r.status,code:r.error}))setNotice(refusalTitle("unreachable",lang));return null;}
  setReadFailure(null);setState("ready");setNotice("");return r.data;
 },[fail,lang]);
 const act=async(key:string,route:string,body:Json,after?:(data:Json)=>Promise<void>)=>{
  if(writing.current)return;writing.current=true;setBusy(true);setNotice("");
  try{
   const r=await call("POST",route,{commandId:commandId(key+JSON.stringify(body)),...body});
   if(!r.ok){fail(r);if(r.status!==0&&r.status!==503)delete pending.current[key+JSON.stringify(body)];return;}
   const identity=route.includes("care-plans")?"planId":route.startsWith("tasks/")?"taskId":"handoverId";
   const expected=route.match(/^(?:care-plans|tasks|handovers)\/([a-f0-9-]{36})(?:\/|$)/)?.[1];
   if(!UUID.test(str(r.data[identity]))||expected&&r.data[identity]!==expected||typeof r.data.status!=="string"||identity!=="handoverId"&&(typeof r.data.version!=="number"||!Number.isSafeInteger(r.data.version)||r.data.version<1)){setNotice(t.refused+"invalid response");return;}
   delete pending.current[key+JSON.stringify(body)];baseline.current=draftValue;setNotice(t.ok);setState("ready");if(after)await after(r.data);
  }finally{writing.current=false;setBusy(false);}
 };
 const ok=(v:string)=>UUID.test(v);
 const version=(d:Json|null)=>typeof d?.version==="number"?d.version:0;

 const loadTasks=async(route:string,query="limit=100")=>{const epoch=++taskListEpoch.current;setLoading(true);setTasks([]);const data=await read(route,query);if(epoch!==taskListEpoch.current)return;if(data&&Array.isArray(data.tasks))setTasks(arr(data.tasks));else if(data)setNotice(t.refused+"invalid response");setLoading(false);};
 const loadWard=async()=>{if(!ok(f.ward)){setNotice(t.invalid);return;}await loadTasks("wards/"+f.ward.toLowerCase()+"/tasks");};
 const loadMine=async()=>{await loadTasks("my-tasks");};
 const loadVerify=async()=>{await loadTasks("tasks-to-verify");};
 const loadPlan=async(id=f.plan)=>{setPlanDoc(null);if(!ok(id)){setNotice(t.invalid);return;}const d=await read("care-plans/"+id.toLowerCase());if(!d)return;if(str(d.planId)!==id.toLowerCase()||context.current.patient&&d.patientId!==context.current.patient||context.current.encounter&&d.encounterId!==context.current.encounter){setNotice(t.invalid);return;}setPlanDoc(d);};
 const loadPlans=async()=>{
  if(!ok(f.encounter)){setNotice(t.invalid);return;}
  const d=await read("encounters/"+f.encounter.toLowerCase()+"/care-plans");
  const first=d?arr(d.carePlans)[0]:undefined;
  if(first&&typeof first.planId==="string"){setF(s=>({...s,plan:first.planId as string}));await loadPlan(first.planId as string);}else setPlanDoc(null);
 };
 const loadTask=async(id=f.task)=>{setTaskDoc(null);if(!ok(id)){setNotice(t.invalid);return;}const d=await read("tasks/"+id.toLowerCase());if(!d)return;if(str(d.taskId)!==id.toLowerCase()||!ok(str(d.patientId))||!ok(str(d.encounterId))||context.current.patient&&d.patientId!==context.current.patient||context.current.encounter&&d.encounterId!==context.current.encounter){setNotice(t.invalid);return;}setTaskDoc(d);setF(previous=>({...previous,patient:str(d.patientId),encounter:str(d.encounterId)}));};
 const loadInbox=async()=>{const d=await read("my-handovers");if(d)setInbox(arr(d.handovers));};

 useEffect(()=>{if(view==="M10-S01")void loadMine();if(view==="M10-S02"&&ok(f.encounter))void loadPlans();},[view]);
 useEffect(()=>{if(view==="M10-S03"&&ok(f.task))void loadTask(f.task);},[view,f.task]);

 const content=()=>({title:f.title.trim(),
  ...(lines(f.goals).length?{goals:lines(f.goals).map(description=>({description}))}:{}),
  ...(lines(f.activities).length?{activities:lines(f.activities).map(description=>({description,...(f.frequency.trim()?{frequencyText:f.frequency.trim()}:{})}))}:{}),
  ...(f.reviewDate.trim()?{reviewDate:f.reviewDate.trim()}:{})});
 const contentOk=()=>f.title.trim().length>0&&f.title.length<=200;

 const taskTable=(rows:Json[],open:(row:Json)=>void,label:string=t.open)=>!rows.length?<p role="status">{t.empty}</p>:
  <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.category}</th><th>{t.priority}</th><th>{t.due}</th><th>{t.status}</th><th>{t.assigned}</th><th></th></tr></thead>
   <tbody>{rows.map(r=><tr key={str(r.taskId)}><td>{str(r.categoryDisplay)}<br/><span className={styles.muted}>{str(r.description)}</span></td><td>{display(r.priority)}</td><td>{str(r.dueAt)?showTime(str(r.dueAt)):"—"}</td>
    <td>{display(r.status)}{r.verificationPending===true?" · "+t.toVerify:""}{" "}<strong>{r.overdue===true?t.overdue:r.overdue===false?t.onTime:""}</strong></td><td>{str(r.assignedTo).slice(0,8)}</td>
    <td><button type="button" disabled={busy||loading} onClick={()=>open(r)}><ChevronRight size={20} aria-hidden="true"/>{label}</button></td></tr>)}</tbody></table></div>;

 const head=<>
  <div className={styles.head}><div><p className={styles.eyebrow}><ClipboardList size={24} aria-hidden="true"/>{t.workspace}</p><h1>{t[view==="M10-S01"?"s01":view==="M10-S02"?"s02":view==="M10-S03"?"s03":view==="M10-S04"?"s04":"s05"]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>changeLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.gated}</p>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="gated"&&<div role="alert"><RefusalState kind="off"/></div>}
  {state==="integrated"&&<div role="alert"><RefusalState kind="setup"/></div>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
 </>;
 const locked=state==="gated"||state==="integrated"||state==="signin"||state==="forbidden";
 useEffect(()=>{if(!locked)return;loadingEpoch.current++;taskListEpoch.current++;setLoading(false);pending.current={};setTasks([]);setPlanDoc(null);setTaskDoc(null);setInbox([]);clearDrafts();setF(previous=>({...previous,patient:"",encounter:"",task:"",plan:""}));},[locked]);
 const revs=arr(planDoc?.revisions);
 const pendingRev=revs.find(r=>r.status==="PROPOSED");

 return <main className={styles.root} lang={lang} data-real-screen-id={view}>
  {head}
  {view==="M10-S01"&&<section className={styles.panel}><MyWorkday lang={lang}/></section>}
  <nav className={styles.nav} aria-label={t.workspace}>
   <button type="button" disabled={busy} aria-current={view==="M10-S01"?"page":undefined} onClick={()=>askLeave(()=>navigate("M10-S01"))}><ArrowLeft size={20} aria-hidden="true"/>{t.back}</button>
   {([["M10-S02",t.care],["M10-S03",t.work],["M10-S04",t.handover],["M10-S05",t.review]] as const).map(([target,label])=><button key={target} type="button" disabled={busy||locked} aria-current={view===target?"page":undefined} onClick={()=>askLeave(()=>navigate(target))}>{label}<ChevronRight size={20} aria-hidden="true"/></button>)}
  </nav>
  {!locked?<section className={styles.context} aria-label={t.context}><h2>{t.context}</h2>{f.patient||f.encounter?<dl><div><dt>{t.patient}</dt><dd>{f.patient||"—"}</dd></div><div><dt>{t.encounter}</dt><dd>{f.encounter||"—"}</dd></div></dl>:<p>{t.noContext}</p>}</section>:null}
  {dirty&&<div className={styles.notice}><p role="status">{t.unsaved}</p><button type="button" disabled={busy} onClick={()=>askLeave(clearDrafts)}><Eraser aria-hidden="true"/>{t.clear}</button></div>}
  <dialog onKeyDown={containDialogFocus} ref={dialog} aria-labelledby="nursing-leave-title" onCancel={event=>{event.preventDefault();setConfirmLeave(false);leaveAction.current=null;}}><h2 id="nursing-leave-title">{t.discardTitle}</h2><p>{t.unsaved}</p><div className={styles.actions}><button type="button" onClick={()=>{setConfirmLeave(false);leaveAction.current=null;}}><Pencil aria-hidden="true"/>{t.keep}</button><button type="button" onClick={()=>{const action=leaveAction.current;leaveAction.current=null;clearDrafts();setConfirmLeave(false);action?.();}}><Trash2 aria-hidden="true"/>{t.discard}</button></div></dialog>
  <fieldset disabled={busy} className={styles.work} aria-busy={busy}>
  {view==="M10-S01"&&!locked&&<div className={styles.panel}>
   <p>{t.start}</p>
   <div className={styles.grid}><Field id="nw-ward" label={t.ward} value={f.ward} onChange={set("ward")}/></div>
   <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>void loadWard()}><RefreshCw aria-hidden="true"/>{t.load}</button>
    <button type="button" disabled={busy} onClick={()=>void loadMine()}><User aria-hidden="true"/>{t.mine}</button><button type="button" disabled={busy} onClick={()=>void loadVerify()}><ClipboardCheck aria-hidden="true"/>{t.toVerify}</button></div>
   {loading?<p role="status">{t.loading}</p>:readFailure?<UnreadList failure={readFailure} reading={false}/>:state==="ready"?taskTable(tasks,row=>openContext(row,"M10-S02")):<p className={styles.muted}>{t.notLoaded}</p>}
  </div>}

  {view==="M10-S02"&&!locked&&<div className={styles.panel}>
   <div className={styles.grid}><Field disabled={dirty} id="nw-enc" label={t.encounter} value={f.encounter} onChange={set("encounter")}/><Field disabled={dirty} id="nw-pat" label={t.patient} value={f.patient} onChange={set("patient")}/></div>
   <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>void loadPlans()}><RefreshCw aria-hidden="true"/>{t.load}</button></div>
   <div className={styles.grid}><Field id="nw-title" label={t.title} value={f.title} onChange={set("title")}/><Field id="nw-rd" label={t.reviewDate} value={f.reviewDate} onChange={set("reviewDate")}/><Field id="nw-fr" label={t.frequency} value={f.frequency} onChange={set("frequency")}/></div>
   <div className={styles.grid}><Field id="nw-goals" label={t.goals} value={f.goals} onChange={set("goals")} area/><Field id="nw-acts" label={t.activities} value={f.activities} onChange={set("activities")} area/></div>
   <div className={styles.actions}>
    <button className={planDoc?.status==="DRAFT"?undefined:styles.primaryAction} type="button" disabled={busy||!ok(f.encounter)||!ok(f.patient)||!contentOk()} onClick={()=>void act("plan-create","encounters/"+f.encounter.toLowerCase()+"/care-plans",{patientId:f.patient.toLowerCase(),content:content()},async data=>{setF(previous=>({...previous,plan:str(data.planId)}));await loadPlan(str(data.planId));})}><Save aria-hidden="true"/>{t.createDraft}</button>
    <button className={planDoc?.status==="DRAFT"?styles.primaryAction:undefined} type="button" disabled={busy||!planDoc||planDoc.status!=="DRAFT"} onClick={()=>void act("plan-publish-"+f.plan+version(planDoc),"care-plans/"+f.plan.toLowerCase()+"/publish",{expectedVersion:version(planDoc)},()=>loadPlan())}><Send aria-hidden="true"/>{t.publish}</button>
    <button type="button" disabled={busy||!planDoc||planDoc.status!=="ACTIVE"||!contentOk()} onClick={()=>void act("plan-revise-"+f.plan+version(planDoc),"care-plans/"+f.plan.toLowerCase()+"/revisions",{expectedVersion:version(planDoc),baseRevision:typeof planDoc?.approvedRevision==="number"?planDoc.approvedRevision:1,content:content()},()=>loadPlan())}><FilePen aria-hidden="true"/>{t.proposeRevision}</button></div>
   {planDoc&&<><h2>{t.revisions}</h2><p>{display(planDoc.status)} · {t.version} {version(planDoc)}</p>
    <ul>{revs.map(r=><li key={String(r.revision)}>#{String(r.revision)} · {display(r.status)} · {str((r.content as Json|undefined)?.title)}</li>)}</ul></>}
  </div>}

  {view==="M10-S03"&&!locked&&<div className={styles.panel}>
   <div className={styles.grid}><Field disabled={dirty} id="nw-task" label={t.task} value={f.task} onChange={set("task")}/><Field id="nw-asg" label={t.assignee} value={f.assignee} onChange={set("assignee")}/>
    <Field id="nw-note" label={t.note} value={f.note} onChange={set("note")}/><Field id="nw-rs" label={t.reasonCode} value={f.reason} onChange={set("reason")}/></div>
   <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>void loadTask()}><RefreshCw aria-hidden="true"/>{t.load}</button><button type="button" disabled={busy} onClick={()=>void loadMine()}><User aria-hidden="true"/>{t.mine}</button></div>
   {loading?<p role="status">{t.loading}</p>:tasks.length>0&&taskTable(tasks,row=>{openContext(row,"M10-S03");},t.openTask)}
   {taskDoc&&<><p>{str(taskDoc.categoryDisplay)} · {display(taskDoc.status)} · <strong>{taskDoc.overdue===true?t.overdue:t.onTime}</strong> · {t.version} {version(taskDoc)}</p>
    <div className={styles.actions}>
     <button className={taskDoc.status==="PERFORMED"?undefined:styles.primaryAction} type="button" disabled={busy||taskDoc.status!=="ASSIGNED"} onClick={()=>void act("perform-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/perform",{expectedVersion:version(taskDoc),...(f.note.trim()?{note:f.note.trim()}:{})},()=>loadTask())}><ClipboardCheck aria-hidden="true"/>{t.perform}</button>
     <button type="button" disabled={busy||taskDoc.status!=="ASSIGNED"||!REASON.test(f.reason)} onClick={()=>void act("notdone-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/not-done",{expectedVersion:version(taskDoc),reasonCode:f.reason,...(f.note.trim()?{note:f.note.trim()}:{})},()=>loadTask())}><Ban aria-hidden="true"/>{t.notDone}</button>
     <button className={taskDoc.status==="PERFORMED"?styles.primaryAction:undefined} type="button" disabled={busy||taskDoc.status!=="PERFORMED"||taskDoc.requiresVerification!==true} onClick={()=>void act("verify-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/verify",{expectedVersion:version(taskDoc)},()=>loadTask())}><Check aria-hidden="true"/>{t.verify}</button>
     <button type="button" disabled={busy||!ok(f.assignee)||(taskDoc.status!=="PLANNED"&&taskDoc.status!=="ASSIGNED")} onClick={()=>void act("assign-"+f.task+version(taskDoc)+f.assignee,"tasks/"+f.task.toLowerCase()+"/assign",{expectedVersion:version(taskDoc),assigneeId:f.assignee.toLowerCase()},()=>loadTask())}><UserPlus aria-hidden="true"/>{t.assign}</button>
     <button type="button" disabled={busy||!REASON.test(f.reason)||(taskDoc.status!=="PLANNED"&&taskDoc.status!=="ASSIGNED")} onClick={()=>void act("cancel-"+f.task+version(taskDoc),"tasks/"+f.task.toLowerCase()+"/cancel",{expectedVersion:version(taskDoc),reasonCode:f.reason},()=>loadTask())}><X aria-hidden="true"/>{t.cancel}</button></div>
    <h2>{t.events}</h2><ol>{arr(taskDoc.events).map(e=><li key={String(e.seq)}>{display(e.type)} · {str(e.at)?showTime(str(e.at)):"—"} · {str(e.actorId).slice(0,8)}</li>)}</ol></>}
  </div>}

  {view==="M10-S04"&&!locked&&<div className={styles.panel}>
   <p role="note">{t.handoverNote}</p>
   <div className={styles.grid}><Field disabled={dirty} id="nw-enc" label={t.encounter} value={f.encounter} onChange={set("encounter")}/><Field disabled={dirty} id="nw-pat" label={t.patient} value={f.patient} onChange={set("patient")}/><Field id="nw-rcv" label={t.receiver} value={f.receiver} onChange={set("receiver")}/>
    <Field id="nw-out" label={t.outstanding} value={f.outstanding} onChange={set("outstanding")}/></div>
   <div className={styles.grid}><Field id="nw-s" label={t.situation} value={f.situation} onChange={set("situation")} area/><Field id="nw-b" label={t.background} value={f.background} onChange={set("background")} area/>
    <Field id="nw-a" label={t.assessment} value={f.assessment} onChange={set("assessment")} area/><Field id="nw-r" label={t.recommendation} value={f.recommendation} onChange={set("recommendation")} area/></div>
   <div className={styles.actions}>
    <button className={styles.primaryAction} type="button" disabled={busy||!ok(f.encounter)||!ok(f.patient)||!ok(f.receiver)||![f.situation,f.background,f.assessment,f.recommendation].every(x=>x.trim().length>0)}
     onClick={()=>{const ids=f.outstanding.split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);if(!ids.every(ok)){setNotice(t.invalid);return;}
      void act("ho-submit","encounters/"+f.encounter.toLowerCase()+"/handovers",{patientId:f.patient.toLowerCase(),receiverId:f.receiver.toLowerCase(),situation:f.situation.trim(),background:f.background.trim(),assessment:f.assessment.trim(),recommendation:f.recommendation.trim(),outstandingTaskIds:ids});}}><Send aria-hidden="true"/>{t.submit}</button>
    <button type="button" disabled={busy} onClick={()=>void loadInbox()}><Inbox aria-hidden="true"/>{t.inbox}</button></div>
   {state==="ready"&&inbox.length>0&&<ul>{inbox.map(h=><li key={str(h.handoverId)}><p><strong>S</strong> {str(h.situation)} <strong>B</strong> {str(h.background)} <strong>A</strong> {str(h.assessment)} <strong>R</strong> {str(h.recommendation)}</p>
    <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>void act("ho-ack-"+str(h.handoverId),"handovers/"+str(h.handoverId)+"/acknowledge",{},loadInbox)}><Check aria-hidden="true"/>{t.acknowledge}</button>
     <button type="button" disabled={busy||!REASON.test(f.reason)} onClick={()=>void act("ho-rej-"+str(h.handoverId),"handovers/"+str(h.handoverId)+"/reject",{reasonCode:f.reason},loadInbox)}><X aria-hidden="true"/>{t.reject}</button></div></li>)}</ul>}
   <div className={styles.grid}><Field id="nw-rs" label={t.reasonCode} value={f.reason} onChange={set("reason")}/></div>
  </div>}

  {view==="M10-S05"&&!locked&&<div className={styles.panel}>
   <div className={styles.grid}><Field disabled={dirty} id="nw-plan" label={t.plan} value={f.plan} onChange={set("plan")}/><Field id="nw-rs" label={t.decisionReason} value={f.reason} onChange={set("reason")}/></div>
   <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>void loadPlan()}><RefreshCw aria-hidden="true"/>{t.load}</button></div>
   {planDoc&&<><p>{display(planDoc.status)} · {t.version} {version(planDoc)}</p>
    {pendingRev?<><h2>{t.pending} #{String(pendingRev.revision)}</h2><section className={styles.revision}><h3>{str((pendingRev.content as Json|undefined)?.title)}</h3><h4>{t.goals}</h4><ul>{arr((pendingRev.content as Json|undefined)?.goals).map((goal,index)=><li key={index}>{str(goal.description)}</li>)}</ul><h4>{t.activities}</h4><ul>{arr((pendingRev.content as Json|undefined)?.activities).map((activity,index)=><li key={index}>{str(activity.description)}{str(activity.frequencyText)?" · "+str(activity.frequencyText):""}</li>)}</ul></section>
     <div className={styles.actions}>
      <button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>void act("plan-approve-"+f.plan+String(pendingRev.revision),"care-plans/"+f.plan.toLowerCase()+"/revisions/"+String(pendingRev.revision)+"/decision",{expectedVersion:version(planDoc),decision:"APPROVE"},()=>loadPlan())}><Check aria-hidden="true"/>{t.approve}</button>
      <button type="button" disabled={busy||!REASON.test(f.reason)} onClick={()=>void act("plan-reject-"+f.plan+String(pendingRev.revision),"care-plans/"+f.plan.toLowerCase()+"/revisions/"+String(pendingRev.revision)+"/decision",{expectedVersion:version(planDoc),decision:"REJECT",reasonCode:f.reason},()=>loadPlan())}><X aria-hidden="true"/>{t.reject}</button></div></>
     :<p role="status">{t.noPending}</p>}</>}
  </div>}
  </fieldset>
 </main>;
}
