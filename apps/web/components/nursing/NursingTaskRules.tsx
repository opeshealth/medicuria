"use client";
/**
 * M10 nursing task-category rules (governed configuration, maker/checker). A rule says, for one task category, how late a task may be before it
 * counts as overdue, whether it is critical (and then when it escalates) and whether a second nurse must verify it. Without an ACTIVE rule a
 * task of that category cannot be created. One person proposes; a DIFFERENT person activates or rejects (the service refuses the proposer).
 * Nothing is pre-filled: every value is entered by the proposer and cites the hospital policy document it comes from.
 */
import {uuidV4} from "../../lib/uuid";
import {answerCode,sameCommand} from "../../lib/answer-lost";
import {useCallback,useEffect,useRef,useState} from "react";
import {Ban,Check,Plus,RefreshCw,X} from "lucide-react";
import {Field,FormSection,InFrontDialog,StateMessage,useConfirmDialog} from "../dashboards/kit";
import {HeadAction,PanelHead} from "../ui/PanelHead";
import {stateLabel,refusedMessage} from "../../lib/clinical/server-message";
import {showTime} from "../../lib/facility-profile";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import actions from "../shared-pickers/actions.module.css";
import styles from "./nursing-workspace.module.css";

type Lang="en"|"fr";
type Json=Record<string,unknown>;
type Res={ok:true;data:Json;status:number}|{ok:false;error:string;status:number};
const str=(v:unknown)=>typeof v==="string"?v:"";
const SYSTEM=/^(https?:\/\/[A-Za-z0-9./_#-]{3,180}|urn:[A-Za-z0-9:._-]{3,180})$/;
const CODE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const T={
 en:{title:"Task category rules",lead:"A task can be created only for a category with an active rule. One person proposes a rule; a different person activates or rejects it, unless your hospital lets one person do both.",
  loading:"Loading the rules…",empty:"No rule has been proposed yet.",failed:"The rules could not be read. This does not mean there are none.",denied:"Your role cannot view the task category rules.",retry:"Try again",
  category:"Category",version:"Version",grace:"Overdue after",critical:"Critical",escalate:"Escalates after",verify:"Second-nurse check",source:"Policy document",status:"Status",proposed:"Proposed",by:"by",yes:"Yes",no:"No",minutes:"min",
  propose:"Propose a rule",system:"Category code system",systemHint:"The hospital's code system address, for example urn:hospital:nursing-task-category.",code:"Category code",codeHint:"Letters, digits, dot, dash or underscore.",
  graceMin:"Minutes after the due time before the task is overdue",criticalBox:"Critical task (escalates when overdue)",escalateMin:"Minutes overdue before escalation",verifyBox:"A second nurse must verify the task",
  sourceRef:"Hospital policy document reference",sourceHint:"The approved policy this rule comes from (3 to 300 characters).",submit:"Propose rule",invalid:"Check the values: every field is required, and minutes are whole numbers from 0 to 10080.",
  note:"Decision note",noteHint:"Required to reject (300 characters at most).",activate:"Activate",reject:"Reject",retire:"Retire",confirmActivate:"Activate the rule for {c}? It replaces the current active rule of this category.",
  confirmReject:"Reject the proposed rule for {c}?",confirmRetire:"Retire the active rule for {c}? Tasks of this category can no longer be created until a new rule is active.",
  done:"The service accepted the change.",refused:"Refused: ",needNote:"Enter a decision note to reject.",pending:"Awaiting a second person",noRole:"Your role cannot do this step."},
 fr:{title:"Règles des catégories de tâches",lead:"Une tâche ne peut être créée que pour une catégorie dotée d’une règle active. Une personne propose une règle ; une autre l’active ou la rejette, sauf si votre hôpital laisse une seule personne faire les deux.",
  loading:"Chargement des règles…",empty:"Aucune règle proposée pour l’instant.",failed:"Les règles n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune.",denied:"Votre rôle ne permet pas de voir les règles des catégories de tâches.",retry:"Réessayer",
  category:"Catégorie",version:"Version",grace:"En retard après",critical:"Critique",escalate:"Escalade après",verify:"Contrôle par un second infirmier",source:"Document de politique",status:"État",proposed:"Proposée",by:"par",yes:"Oui",no:"Non",minutes:"min",
  propose:"Proposer une règle",system:"Système de codes de la catégorie",systemHint:"Adresse du système de codes de l’hôpital, par exemple urn:hospital:nursing-task-category.",code:"Code de la catégorie",codeHint:"Lettres, chiffres, point, tiret ou soulignement.",
  graceMin:"Minutes après l’échéance avant que la tâche soit en retard",criticalBox:"Tâche critique (escalade en cas de retard)",escalateMin:"Minutes de retard avant l’escalade",verifyBox:"Un second infirmier doit vérifier la tâche",
  sourceRef:"Référence du document de politique de l’hôpital",sourceHint:"La politique approuvée dont provient cette règle (3 à 300 caractères).",submit:"Proposer la règle",invalid:"Vérifiez les valeurs : tous les champs sont requis et les minutes sont des nombres entiers de 0 à 10080.",
  note:"Note de décision",noteHint:"Requise pour rejeter (300 caractères au plus).",activate:"Activer",reject:"Rejeter",retire:"Retirer",confirmActivate:"Activer la règle pour {c} ? Elle remplace la règle active actuelle de cette catégorie.",
  confirmReject:"Rejeter la règle proposée pour {c} ?",confirmRetire:"Retirer la règle active pour {c} ? Les tâches de cette catégorie ne pourront plus être créées tant qu’une nouvelle règle n’est pas active.",
  done:"Le service a accepté la modification.",refused:"Refusé : ",needNote:"Saisissez une note de décision pour rejeter.",pending:"En attente d’une seconde personne",noRole:"Votre rôle ne permet pas cette étape."}
} as const;

function csrf(){
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
/** One call to the nursing service. Offline and refusals come back as a result, never as an exception. */
async function call(method:"GET"|"POST",route:string,body?:unknown):Promise<Res>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 const headers:Record<string,string>={Accept:"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["x-synq-ops-csrf"]=csrf();}
 const sent=method==="POST"?sameCommand("nursing",method,route,body??{},""):null;
 const refused=(code:string,status:number)=>{const error=answerCode("nursing",method,route,code);sent?.settle(error);return {ok:false as const,error,status};};
 try{
  const res=await fetch("/api/nursing/proxy/"+route,{method,headers,cache:"no-store",credentials:"same-origin",body:sent?JSON.stringify(sent.command.body):undefined});
  let value:unknown;try{value=await res.json();}catch{return refused("invalid_response",503);}
  const o=(value&&typeof value==="object"?value:{}) as Json;
  if(res.ok){sent?.settle(null);return {ok:true,data:o,status:res.status};}
  return refused(typeof o.code==="string"?o.code:typeof o.error==="string"?o.error:"request_failed",res.status);
 }catch{return refused("nursing_unavailable",0);}
}
const minutes=(v:string)=>/^\d{1,5}$/.test(v.trim())&&Number(v)<=10080?Number(v):null;
const EMPTY={system:"",code:"",grace:"",critical:false,escalate:"",verify:false,source:""};

/** The hospital's rules for nursing tasks: proposed by one person, activated or rejected in a review, and retired. */
export function NursingTaskRules({lang,listOnly=false}:{lang:Lang;/** The page has its own form to propose a rule. */listOnly?:boolean}){
 const t=T[lang];
 const [rows,setRows]=useState<Json[]|null>(null),[failure,setFailure]=useState<"denied"|"failed"|null>(null);
 const [f,setF]=useState(EMPTY),[note,setNote]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [denied,setDenied]=useState<Set<string>>(()=>new Set());
 /** The form that proposes a rule: open in front of the list, from the button of the panel head. */
 const [proposing,setProposing]=useState(false);
 const staff=useStaffDirectory();
 const {ask,dialog}=useConfirmDialog(lang);
 /** One command id per proposal content, kept until the service accepts it, so a retry after a lost answer is a replay. */
 const pending=useRef<Record<string,string>>({});
 const load=useCallback(async()=>{
  const r=await call("GET","policies");
  if(r.ok&&Array.isArray(r.data.policies)){setRows((r.data.policies as unknown[]).filter((x):x is Json=>!!x&&typeof x==="object"));setFailure(null);}
  else if(!r.ok&&r.status===403)setFailure("denied");
  else setFailure("failed");
 },[]);
 useEffect(()=>{void load();},[load]);
 const label=(p:Json)=>str(p.categoryCode)+" · v"+String(p.version??"");
 const send=async(kind:string,route:string,body:Json,after?:()=>void)=>{
  if(busy)return;setBusy(true);setNotice("");
  try{
   const r=await call("POST",route,body);
   if(r.ok){setNotice(t.done);after?.();await load();}
   else{if(r.status===403)setDenied(d=>new Set(d).add(kind));setNotice(refusedMessage(t.refused,r.error,lang));}
  }finally{setBusy(false);}
 };
 const propose=()=>{
  const grace=minutes(f.grace),esc=f.critical?minutes(f.escalate):null;
  if(!SYSTEM.test(f.system.trim())||!CODE.test(f.code.trim())||grace===null||(f.critical&&esc===null)||f.source.trim().length<3||f.source.trim().length>300){setNotice(t.invalid);return;}
  const body:Json={categorySystem:f.system.trim(),categoryCode:f.code.trim(),graceSeconds:grace*60,critical:f.critical,requiresVerification:f.verify,sourceRef:f.source.trim(),...(f.critical?{escalateAfterSeconds:(esc as number)*60}:{})};
  const key=JSON.stringify(body);
  const commandId=(pending.current[key]??=uuidV4());
  void send("propose","policies",{commandId,...body},()=>{delete pending.current[key];setF(EMPTY);setProposing(false);});
 };
 const decide=async(p:Json,activate:boolean)=>{
  if(!activate&&!note.trim()){setNotice(t.needNote);return;}
  if(!await ask({title:activate?t.activate:t.reject,message:(activate?t.confirmActivate:t.confirmReject).replace("{c}",label(p)),confirmLabel:activate?t.activate:t.reject,tone:activate?"primary":"danger"}))return;
  void send("review","policies/"+str(p.policyId)+"/review",{decision:activate?"ACTIVATE":"REJECT",...(note.trim()?{note:note.trim()}:{})},()=>setNote(""));
 };
 const retire=async(p:Json)=>{
  if(!await ask({title:t.retire,message:t.confirmRetire.replace("{c}",label(p)),confirmLabel:t.retire,tone:"danger"}))return;
  void send("review","policies/"+str(p.policyId)+"/retire",{});
 };
 const who=(ref:unknown)=>{const e=staff.find(str(ref));return e?e.displayName:"—";};
 const mins=(s:unknown)=>typeof s==="number"?Math.round(s/60)+" "+t.minutes:"—";
 const live=(rows??[]).filter(p=>p.status==="PROPOSED"||p.status==="ACTIVE");
 return <section className={styles.panel} aria-labelledby="ntr-title">
  <PanelHead actions={!listOnly&&!denied.has("propose")?<HeadAction primary hook="ntr-propose" label={t.propose} icon={Plus} onClick={()=>{setNotice("");setProposing(true);}}/>:undefined}>
   <h2 id="ntr-title">{t.title}</h2><p className={styles.muted}>{t.lead}</p>
  </PanelHead>
  {failure?<div className={styles.unread}><StateMessage kind={failure==="denied"?"denied":"error"} message={failure==="denied"?t.denied:t.failed}/>{failure==="failed"&&<button type="button" className={actions.secondary} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}</div>
   :!rows?<StateMessage kind="loading" message={t.loading}/>:!live.length?<StateMessage kind="empty" message={t.empty}/>:
   <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.category}</th><th>{t.grace}</th><th>{t.critical}</th><th>{t.verify}</th><th>{t.source}</th><th>{t.status}</th><th></th></tr></thead>
    <tbody>{live.map(p=><tr key={str(p.policyId)}>
     <td data-label={t.category}>{label(p)}<br/><span className={styles.muted}>{str(p.categorySystem)}</span></td>
     <td data-label={t.grace}>{mins(p.graceSeconds)}</td>
     <td data-label={t.critical}>{p.critical===true?t.yes+" · "+t.escalate+" "+mins(p.escalateAfterSeconds):t.no}</td>
     <td data-label={t.verify}>{p.requiresVerification===true?t.yes:t.no}</td>
     <td data-label={t.source}>{str(p.sourceRef)}</td>
     <td data-label={t.status}>{stateLabel(str(p.status),lang)}{p.status==="PROPOSED"?<><br/><span className={styles.muted}>{t.pending} · {t.proposed} {showTime(str(p.proposedAt))} {t.by} {who(p.proposedBy)}</span></>:null}</td>
     <td>{p.status==="PROPOSED"?<div className={styles.actions}>
       <button type="button" disabled={busy||denied.has("review")} onClick={()=>void decide(p,true)}><Check aria-hidden="true"/>{t.activate}</button>
       <button type="button" disabled={busy||denied.has("review")} onClick={()=>void decide(p,false)}><X aria-hidden="true"/>{t.reject}</button></div>
      :<button type="button" disabled={busy||denied.has("review")} onClick={()=>void retire(p)}><Ban aria-hidden="true"/>{t.retire}</button>}
      {denied.has("review")&&<p className={styles.muted}>{t.noRole}</p>}</td></tr>)}</tbody></table></div>}
  {live.some(p=>p.status==="PROPOSED")&&<Field lang={lang} label={t.note} hint={t.noteHint}><input id="ntr-note" value={note} maxLength={300} autoComplete="off" onChange={e=>setNote(e.target.value)}/></Field>}
  <div aria-live="polite">{!proposing&&notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {!listOnly&&<InFrontDialog open={proposing} onClose={()=>setProposing(false)} title={t.propose} icon={Plus} lang={lang} busy={busy}>
  {proposing&&notice&&<p className={styles.notice} role="alert">{notice}</p>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();propose();}}>
   <FormSection legend={t.propose} columns={2}>
    <Field lang={lang} label={t.system} required hint={t.systemHint}><input id="ntr-system" value={f.system} maxLength={190} spellCheck={false} autoComplete="off" onChange={e=>setF(s=>({...s,system:e.target.value}))}/></Field>
    <Field lang={lang} label={t.code} required hint={t.codeHint}><input id="ntr-code" value={f.code} maxLength={64} spellCheck={false} autoComplete="off" onChange={e=>setF(s=>({...s,code:e.target.value}))}/></Field>
    <Field lang={lang} label={t.graceMin} required><input id="ntr-grace" inputMode="numeric" value={f.grace} maxLength={5} autoComplete="off" onChange={e=>setF(s=>({...s,grace:e.target.value}))}/></Field>
    <label className={styles.check}><input type="checkbox" checked={f.verify} onChange={e=>setF(s=>({...s,verify:e.target.checked}))}/>{t.verifyBox}</label>
    <label className={styles.check}><input type="checkbox" checked={f.critical} onChange={e=>setF(s=>({...s,critical:e.target.checked,escalate:e.target.checked?s.escalate:""}))}/>{t.criticalBox}</label>
    {f.critical&&<Field lang={lang} label={t.escalateMin} required><input id="ntr-esc" inputMode="numeric" value={f.escalate} maxLength={5} autoComplete="off" onChange={e=>setF(s=>({...s,escalate:e.target.value}))}/></Field>}
    <Field lang={lang} label={t.sourceRef} required hint={t.sourceHint} wide><input id="ntr-source" value={f.source} maxLength={300} autoComplete="off" onChange={e=>setF(s=>({...s,source:e.target.value}))}/></Field>
   </FormSection>
   <div className={styles.actions}><button type="submit" className={styles.primaryAction} disabled={busy||denied.has("propose")}><Plus aria-hidden="true"/>{t.submit}</button></div>
   {denied.has("propose")&&<p className={styles.muted}>{t.noRole}</p>}
  </form></InFrontDialog>}
  {dialog}
 </section>;
}
