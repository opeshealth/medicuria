"use client";
/**
 * M03 triage acuity policy (governed setting, maker/checker; audit finding PA-05). The hospital's own clinical owners propose the priority
 * labels (code, rank, English and French label, optional reassessment interval) and cite the approved policy they come from; a DIFFERENT
 * person activates or rejects the proposal after seeing exactly what it would activate (the service refuses the proposer). While the
 * hospital has confirmed none, the published standard levels are in use (V1670): the panel shows them as not confirmed, and the form opens with them and
 * their source, so that the medical director confirms or changes them in the usual two steps. The panel stays hidden for a role that cannot read the policy history.
 */
import {StaleBanner,isStale} from "../dashboards/kit/StaleBanner";
import {uuidV4} from "../../lib/uuid";
import {useCallback,useEffect,useRef,useState} from "react";
import {Check,ListOrdered,Plus,RefreshCw,Trash2,X} from "lucide-react";
import {Field,FormSection,InFrontDialog,StateMessage,useConfirmDialog} from "../dashboards/kit";
import {HeadAction,PanelHead} from "../ui/PanelHead";
import {stateLabel,refusedMessage} from "../../lib/clinical/server-message";
import {csrfHeader} from "../../lib/clinical-bff";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {StandardValuesNote} from "./StandardValuesNote";
import actions from "../shared-pickers/actions.module.css";
import styles from "./acuity-policy.module.css";

type Lang="en"|"fr";
type Label={code:string;rank:number;labelEn:string;labelFr:string;reassessAfterSeconds:number|null};
type Version={policyId:string;version:number;status:string;sourceRef?:string;proposedBy?:string;labels?:Label[]};
type View={active:{policyId:string;version:number;standard?:boolean;sourceRef?:string;labels:Label[]}|null;versions:Version[]};
type Row={code:string;rank:string;labelEn:string;labelFr:string;minutes:string};
const CODE=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const BASE="/api/clinical/triage/acuity-policy";
const EMPTY_ROW:Row={code:"",rank:"",labelEn:"",labelFr:"",minutes:""};

const T={
 en:{title:"Triage acuity policy",lead:"The priority labels triage uses. One person proposes a version from the hospital's approved policy; another person activates or rejects it, unless your hospital lets one person do both.",
  loading:"Loading the policy…",failed:"The policy could not be read. This does not mean there is none.",retry:"Try again",none:"No policy is active: triage cannot set a priority until one is activated.",
  standard:"Standard values in use",standardLead:"These published levels are used until your hospital confirms a list. Open the form, check or change them, and propose them; once activated they are your hospital’s own. To use no priority until then, switch off “Standard triage priorities until the hospital confirms its own”.",
  active:"In force",version:"Version",code:"Code",rank:"Rank",labelEn:"English label",labelFr:"French label",reassess:"Reassess after",minutes:"min",noInterval:"—",
  pendingTitle:"Waiting for a decision",source:"Policy document",proposedBy:"Proposed by",staffUnknown:"Staff member",note:"Decision note",noteHint:"Required to reject (300 characters at most).",
  activate:"Activate",reject:"Reject",confirmActivate:"Activate version {v}? It replaces the policy in force for every new triage.",confirmReject:"Reject version {v}?",needNote:"Enter a decision note to reject.",
  propose:"Propose a new version",sourceRef:"Hospital policy document reference",sourceHint:"The approved document these labels come from (3 to 300 characters).",
  addLabel:"Add label",remove:"Remove",minutesField:"Reassess after (minutes, optional)",submit:"Propose version",
  invalid:"Check the labels: each needs a code (letters, digits, dot, dash, underscore), a unique whole rank from 1, both labels (80 characters at most) and, if given, 1 to 10080 minutes.",
  done:"The service accepted the change.",refused:"Refused: ",noRole:"Your role cannot do this step.",history:"Earlier versions"},
 fr:{title:"Politique de gravité du triage",lead:"Les niveaux de priorité utilisés au triage. Une personne propose une version tirée de la politique approuvée de l’hôpital ; une autre l’active ou la rejette, sauf si votre hôpital permet à une seule personne de faire les deux.",
  loading:"Chargement de la politique…",failed:"La politique n’a pas pu être lue. Cela ne signifie pas qu’il n’y en a aucune.",retry:"Réessayer",none:"Aucune politique active : le triage ne peut pas fixer de priorité tant qu’une version n’est pas activée.",
  standard:"Valeurs standard utilisées",standardLead:"Ces niveaux publiés sont utilisés jusqu’à ce que votre hôpital confirme une liste. Ouvrez le formulaire, vérifiez-les ou modifiez-les, puis proposez-les ; une fois activés, ce sont ceux de votre hôpital. Pour n’utiliser aucune priorité d’ici là, désactivez « Priorités standard du triage jusqu’à la confirmation de l’hôpital ».",
  active:"En vigueur",version:"Version",code:"Code",rank:"Rang",labelEn:"Libellé anglais",labelFr:"Libellé français",reassess:"Réévaluer après",minutes:"min",noInterval:"—",
  pendingTitle:"En attente d’une décision",source:"Document de politique",proposedBy:"Proposée par",staffUnknown:"Membre du personnel",note:"Note de décision",noteHint:"Requise pour rejeter (300 caractères au plus).",
  activate:"Activer",reject:"Rejeter",confirmActivate:"Activer la version {v} ? Elle remplace la politique en vigueur pour tout nouveau triage.",confirmReject:"Rejeter la version {v} ?",needNote:"Saisissez une note de décision pour rejeter.",
  propose:"Proposer une nouvelle version",sourceRef:"Référence du document de politique de l’hôpital",sourceHint:"Le document approuvé dont proviennent ces niveaux (3 à 300 caractères).",
  addLabel:"Ajouter un niveau",remove:"Retirer",minutesField:"Réévaluer après (minutes, facultatif)",submit:"Proposer la version",
  invalid:"Vérifiez les niveaux : chacun exige un code (lettres, chiffres, point, tiret, soulignement), un rang entier unique à partir de 1, les deux libellés (80 caractères au plus) et, s’il est donné, 1 à 10080 minutes.",
  done:"Le service a accepté la modification.",refused:"Refusé : ",noRole:"Votre rôle ne permet pas cette étape.",history:"Versions précédentes"}
} as const;

type Res<T>={ok:true;data:T;status:number}|{ok:false;error:string;status:number};
/** One call to the triage service. Offline and refusals come back as a result, never as an exception. */
async function call<T>(method:"GET"|"POST",url:string,body?:unknown):Promise<Res<T>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,error:"offline",status:0};
 try{
  const res=await fetch(url,{method,cache:"no-store",credentials:"same-origin",redirect:"error",
   headers:method==="POST"?{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()}:{Accept:"application/json"},
   body:method==="POST"?JSON.stringify(body??{}):undefined});
  let value:unknown;try{value=await res.json();}catch{return {ok:false,error:"invalid_response",status:503};}
  if(res.ok)return {ok:true,data:value as T,status:res.status};
  const o=(value&&typeof value==="object"?value:{}) as {error?:unknown;code?:unknown};
  return {ok:false,status:res.status,error:typeof o.error==="string"?o.error:typeof o.code==="string"?o.code:"request_failed"};
 }catch{return {ok:false,error:"triage_unavailable",status:0};}
}
const text=(v:string,max:number)=>v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
/** Proposal body from the editor rows, or null when a row is not valid. Exported for tests. */
export function proposalLabels(rows:Row[]):Label[]|null{
 if(rows.length<1||rows.length>32)return null;
 const out:Label[]=[];const ranks=new Set<number>(),codes=new Set<string>();
 for(const r of rows){
  const rank=/^\d{1,4}$/.test(r.rank.trim())?Number(r.rank):NaN;
  const mins=r.minutes.trim()===""?null:/^\d{1,5}$/.test(r.minutes.trim())?Number(r.minutes):NaN;
  if(!CODE.test(r.code.trim())||!Number.isInteger(rank)||rank<1||ranks.has(rank)||codes.has(r.code.trim())||!text(r.labelEn,80)||!text(r.labelFr,80))return null;
  if(mins!==null&&(!Number.isInteger(mins)||mins<1||mins>10080))return null;
  ranks.add(rank);codes.add(r.code.trim());
  out.push({code:r.code.trim(),rank,labelEn:r.labelEn.trim(),labelFr:r.labelFr.trim(),reassessAfterSeconds:mins===null?null:mins*60});
 }
 return out.sort((a,b)=>a.rank-b.rank);
}

/** The rows of the form for levels that exist already. */
const rowsOf=(labels:Label[]):Row[]=>labels.map(l=>({code:l.code,rank:String(l.rank),labelEn:l.labelEn,labelFr:l.labelFr,minutes:l.reassessAfterSeconds===null?"":String(Math.round(l.reassessAfterSeconds/60))}));
/** The hospital's triage levels with their waiting times: propose, activate or reject. People without the right do not see it. */
export function AcuityPolicyGovernance({lang}:{lang:Lang}){
 const t=T[lang];
 const [view,setView]=useState<View|null>(null),[state,setState]=useState<"loading"|"ready"|"hidden"|"failed">("loading");
 const [rows,setRows]=useState<Row[]>([{...EMPTY_ROW}]),[source,setSource]=useState(""),[note,setNote]=useState("");
 const [stale,setStale]=useState(false);
 /** The form that proposes the levels: open in front of the list, from the button of the panel head. */
 const [proposing,setProposing]=useState(false);
 const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[denied,setDenied]=useState<Set<string>>(()=>new Set());
 const staff=useStaffDirectory();
 const {ask,dialog}=useConfirmDialog(lang);
 /** One command id per proposal content, kept until the service accepts it, so a retry after a lost answer is a replay. */
 const pending=useRef<Record<string,string>>({});
 const load=useCallback(async()=>{
  const r=await call<View>("GET",BASE);
  if(r.ok&&r.data&&Array.isArray(r.data.versions)){setView(r.data);setState("ready");}
  else if(!r.ok&&[401,403,404].includes(r.status))setState("hidden");// 404: the web's answer to a job without the right
  else setState("failed");
 },[]);
 useEffect(()=>{void load();},[load]);
 if(state==="hidden")return null;
 const send=async(kind:string,url:string,body:unknown,after?:()=>void)=>{
  if(busy)return;setBusy(true);setNotice("");setStale(false);
  try{
   const r=await call<unknown>("POST",url,body);
   if(r.ok){setNotice(t.done);after?.();await load();}
   // SY-14: another reviewer decided or replaced this version first: reload and say so.
   else if(isStale(r.status,r.error)){await load();setStale(true);}
   else{if(r.status===403)setDenied(d=>new Set(d).add(kind));setNotice(refusedMessage(t.refused,r.error,lang));}
  }finally{setBusy(false);}
 };
 const standard=view?.active?.standard===true?view.active:null;
 /** With the standard levels in use the form opens with them, unless somebody has begun to write other ones. */
 const openForm=()=>{
  setNotice("");setStale(false);
  if(standard&&!source&&rows.length===1&&Object.values(rows[0]).every(v=>!v)){setRows(rowsOf(standard.labels));setSource(standard.sourceRef??"");}
  setProposing(true);
 };
 const propose=()=>{
  const labels=proposalLabels(rows);
  if(!labels||!text(source,300)||source.trim().length<3){setNotice(t.invalid);return;}
  const body={sourceRef:source.trim(),labels:labels.map(l=>({code:l.code,rank:l.rank,labelEn:l.labelEn,labelFr:l.labelFr,...(l.reassessAfterSeconds!==null?{reassessAfterSeconds:l.reassessAfterSeconds}:{})}))};
  const key=JSON.stringify(body);
  const commandId=(pending.current[key]??=uuidV4());
  void send("propose",BASE,{commandId,...body},()=>{delete pending.current[key];setRows([{...EMPTY_ROW}]);setSource("");setProposing(false);});
 };
 const decide=async(v:Version,activate:boolean)=>{
  if(!activate&&!note.trim()){setNotice(t.needNote);return;}
  if(!await ask({title:activate?t.activate:t.reject,message:(activate?t.confirmActivate:t.confirmReject).replace("{v}",String(v.version)),confirmLabel:activate?t.activate:t.reject,tone:activate?"primary":"danger"}))return;
  void send("review",BASE+"/"+v.policyId+"/"+(activate?"activate":"reject"),note.trim()?{note:note.trim()}:{},()=>setNote(""));
 };
 const interval=(s:number|null)=>s===null?t.noInterval:Math.round(s/60)+" "+t.minutes;
 const table=(labels:Label[],caption:string)=><div className={styles.tableWrap}><table className={styles.table}><caption>{caption}</caption>
  <thead><tr><th scope="col">{t.rank}</th><th scope="col">{t.code}</th><th scope="col">{t.labelEn}</th><th scope="col">{t.labelFr}</th><th scope="col">{t.reassess}</th></tr></thead>
  <tbody>{labels.map(l=><tr key={l.code}><td>{l.rank}</td><td>{l.code}</td><td>{l.labelEn}</td><td>{l.labelFr}</td><td>{interval(l.reassessAfterSeconds)}</td></tr>)}</tbody></table></div>;
 const proposals=(view?.versions??[]).filter(v=>v.status==="PROPOSED");
 const earlier=(view?.versions??[]).filter(v=>v.status!=="PROPOSED"&&v.policyId!==view?.active?.policyId);
 const edit=(i:number,patch:Partial<Row>)=>setRows(rs=>rs.map((r,n)=>n===i?{...r,...patch}:r));
 return <section className={styles.panel} aria-labelledby="acuity-policy-title">
  <PanelHead actions={state==="ready"&&view&&!denied.has("propose")?<HeadAction primary hook="acuity-propose" label={t.propose} icon={Plus} onClick={openForm}/>:undefined}>
   <h2 id="acuity-policy-title"><ListOrdered aria-hidden="true"/>{t.title}</h2><p className={styles.muted}>{t.lead}</p>
  </PanelHead>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="failed"&&<StateMessage kind="unavailable" message={t.failed} action={<button type="button" className={actions.secondary} onClick={()=>{setState("loading");void load();}}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>}
  {state==="ready"&&view&&<>
   <StandardValuesNote show={standard!==null} lang={lang}/>
   {view.active?table(view.active.labels,standard?t.standard:t.active+" · "+t.version+" "+view.active.version):<StateMessage kind="empty" message={t.none}/>}
   {standard&&<><p className={styles.muted}>{t.source}: {standard.sourceRef??"—"}</p><p className={styles.muted}>{t.standardLead}</p></>}
   {proposals.map(v=><div key={v.policyId} className={styles.proposal}>
    <h3>{t.pendingTitle} · {t.version} {v.version}</h3>
    <p className={styles.muted}>{t.source}: {v.sourceRef??"—"} · {t.proposedBy}: {staff.find(v.proposedBy)?.displayName??t.staffUnknown}</p>
    {table(v.labels??[],t.version+" "+v.version)}
    <div className={styles.actions}>
     <button type="button" className="button-primary" disabled={busy||denied.has("review")} onClick={()=>void decide(v,true)}><Check aria-hidden="true"/>{t.activate}</button>
     <button type="button" className={actions.secondary} disabled={busy||denied.has("review")} onClick={()=>void decide(v,false)}><X aria-hidden="true"/>{t.reject}</button>
    </div>
    {denied.has("review")&&<p className={styles.muted}>{t.noRole}</p>}
   </div>)}
   {proposals.length>0&&<Field lang={lang} label={t.note} hint={t.noteHint}><input id="acuity-note" value={note} maxLength={300} autoComplete="off" onChange={e=>setNote(e.target.value)}/></Field>}
   {earlier.length>0&&<details className={styles.history}><summary>{t.history}</summary><ul>{earlier.map(v=><li key={v.policyId}>{t.version} {v.version} · {stateLabel(v.status,lang)}</li>)}</ul></details>}
   <InFrontDialog open={proposing} onClose={()=>setProposing(false)} title={t.propose} icon={Plus} lang={lang} busy={busy} size="wide">
   {proposing&&<><StaleBanner lang={lang} show={stale}/>{notice&&<p className={styles.notice} role="alert">{notice}</p>}</>}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();propose();}}>
    <FormSection legend={t.propose}>
     <Field lang={lang} label={t.sourceRef} required hint={t.sourceHint} wide><input id="acuity-source" value={source} maxLength={300} autoComplete="off" onChange={e=>setSource(e.target.value)}/></Field>
     {rows.map((r,i)=><fieldset key={i} className={styles.row}><legend>{t.code} {i+1}</legend>
      <Field lang={lang} label={t.code} required><input value={r.code} maxLength={64} spellCheck={false} autoComplete="off" onChange={e=>edit(i,{code:e.target.value})}/></Field>
      <Field lang={lang} label={t.rank} required><input value={r.rank} inputMode="numeric" maxLength={4} autoComplete="off" onChange={e=>edit(i,{rank:e.target.value})}/></Field>
      <Field lang={lang} label={t.labelEn} required><input value={r.labelEn} maxLength={80} autoComplete="off" onChange={e=>edit(i,{labelEn:e.target.value})}/></Field>
      <Field lang={lang} label={t.labelFr} required><input lang="fr" value={r.labelFr} maxLength={80} autoComplete="off" onChange={e=>edit(i,{labelFr:e.target.value})}/></Field>
      <Field lang={lang} label={t.minutesField}><input value={r.minutes} inputMode="numeric" maxLength={5} autoComplete="off" onChange={e=>edit(i,{minutes:e.target.value})}/></Field>
      <div className={styles.actions}><button type="button" className={actions.secondary} disabled={rows.length<=1} onClick={()=>setRows(rs=>rs.filter((_,n)=>n!==i))}><Trash2 aria-hidden="true"/>{t.remove}</button></div>
     </fieldset>)}
     <div className={styles.actions}><button type="button" className={actions.secondary} disabled={rows.length>=32} onClick={()=>setRows(rs=>[...rs,{...EMPTY_ROW}])}><Plus aria-hidden="true"/>{t.addLabel}</button></div>
    </FormSection>
    <div className={styles.actions}><button type="submit" className="button-primary" disabled={busy||denied.has("propose")}><Plus aria-hidden="true"/>{t.submit}</button></div>
    {denied.has("propose")&&<p className={styles.muted}>{t.noRole}</p>}
   </form></InFrontDialog>
  </>}
  <StaleBanner lang={lang} show={stale&&!proposing}/>
  <div aria-live="polite">{!proposing&&notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {dialog}
 </section>;
}
export default AcuityPolicyGovernance;
