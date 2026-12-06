"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import {bff,evidence,reason} from "../../lib/clinical-bff";
import {ReversalImpact,ReversalItems,type ReversalPreview} from "./MergeReversal";
import styles from "../../app/workforce/referrals/referrals.module.css";
import act from "../shared-pickers/actions.module.css";
import {Check,Eye,RefreshCw,Undo2,X} from "lucide-react";
import ps from "./patient-search.module.css";

/** M01-S06. Reviewers take requests from the server's queue instead of typing identifiers. Unmerge is maker-checker like merge: the service refuses the requester as decider and
 * restores only the identity status recorded for the merge. Evidence and reason codes are entered by the reviewer; none are suggested. */
type Locale="en"|"fr";
type QueueMerge={requestId:string;sourcePatientId:string;targetPatientId:string;evidenceRef:string;requestedAt:string};
type QueueUnmerge={requestId:string;sourcePatientId:string;targetPatientId:string;restoreStatus:string;evidenceRef:string;requestedAt:string};
type Queue={merges:QueueMerge[];unmerges:QueueUnmerge[]};
type Lineage={merges:{requestId:string;targetPatientId:string;status:string;requestedAt:string;decidedAt:string|null;decisionReason:string|null}[];
 unmerges:{requestId:string;mergeRequestId:string;targetPatientId:string;status:string;restoreStatus:string;evidenceRef:string;requestedBy:string;requestedAt:string;decidedAt:string|null;decisionReason:string|null}[]};
const dict={
 en:{queue:"Requests awaiting a decision",refresh:"Refresh",mergeRow:"Merge",unmergeRow:"Unmerge",empty:"No requests awaiting a decision.",denied:"Your role cannot view the decision queue.",unavailable:"Decision queue unavailable.",choose:"Choose",source:"Source",target:"Target",restore:"Restores status",evidence:"Evidence",requested:"Requested",
  decision:"Decision reason code",approve:"Approve",reject:"Reject",pick:"Select a request and enter a decision reason code.",done:"The server accepted the decision.",refused:"Refused: ",
  lineage:"Merge and unmerge lineage",lineageNone:"No merge history for this patient.",lineagePick:"Select a patient to read the lineage.",status:"Status",decided:"Decided",
  unmergeTitle:"Request unmerge",unmergeNote:"Unmerge reverses an approved merge of the selected patient. A different person must approve it. No clinical records are moved by this action.",show:"Show the effect",needPreview:"Show the effect of the reversal first, and read it.",stale:"The records changed since you read the effect. It was read again; check it before you go on.",evidenceLabel:"Evidence reference",needEvidence:"Enter a valid evidence reference.",needMerged:"Select a merged patient first.",request:"Request unmerge"},
 fr:{queue:"Demandes en attente de décision",refresh:"Actualiser",mergeRow:"Fusion",unmergeRow:"Annulation de fusion",empty:"Aucune demande en attente de décision.",denied:"Votre rôle ne permet pas de voir la file de décision.",unavailable:"File de décision indisponible.",choose:"Choisir",source:"Source",target:"Cible",restore:"Statut restauré",evidence:"Preuve",requested:"Demandée",
  decision:"Code du motif de décision",approve:"Approuver",reject:"Rejeter",pick:"Choisissez une demande et saisissez un code de motif.",done:"Le serveur a accepté la décision.",refused:"Refusé : ",
  lineage:"Historique des fusions et annulations",lineageNone:"Aucun historique de fusion pour ce patient.",lineagePick:"Choisissez un patient pour lire l'historique.",status:"Statut",decided:"Décidée",
  unmergeTitle:"Demander l'annulation de la fusion",unmergeNote:"L'annulation inverse une fusion approuvée du patient sélectionné. Une autre personne doit l'approuver. Cette action ne déplace aucun dossier clinique.",show:"Afficher l'effet",needPreview:"Affichez d'abord l'effet de l'annulation et lisez-le.",stale:"Les dossiers ont changé depuis votre lecture. L'effet a été relu ; vérifiez-le avant de continuer.",evidenceLabel:"Référence de la preuve",needEvidence:"Saisissez une référence de preuve valide.",needMerged:"Choisissez d'abord un patient fusionné.",request:"Demander l'annulation"}
} as const;
const when=(v:string|null,lang:Locale)=>v?showTime(v):"—";
const short=(v:string)=>v.slice(0,8);

export function MergeGovernance({lang,source,selected,onSelect}:{lang:Locale;source:string;selected:string;onSelect:(requestId:string)=>void}){
 useFacilityProfile();
 const t=dict[lang];
 const [queue,setQueue]=useState<Queue|null>(null),[queueNote,setQueueNote]=useState("");
 const [kind,setKind]=useState<"merge"|"unmerge">("merge");
 const [why,setWhy]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [lineage,setLineage]=useState<Lineage|null>(null),[preview,setPreview]=useState<ReversalPreview|null>(null),[turn,setTurn]=useState(0),[proof,setProof]=useState("");
 const loadQueue=useCallback(async()=>{
  const r=await bff<Queue>("registry","GET","merge-queue");
  if(r.ok){setQueue(r.data);setQueueNote("");}else{setQueue(null);setQueueNote(r.status===403||r.status===404?t.denied:t.unavailable);}
 },[t]);
 useEffect(()=>{void loadQueue();},[loadQueue]);
 const loadLineage=useCallback(async()=>{
  if(!source){setLineage(null);return;}
  const r=await bff<Lineage>("registry","GET","lineage/"+source);
  setLineage(r.ok?r.data:null);
 },[source]);
 useEffect(()=>{void loadLineage();},[loadLineage]);
 const shown=kind==="unmerge"&&selected?queue?.unmerges.find(u=>u.requestId===selected)?.sourcePatientId??"":source;
 const loadPreview=async(patient:string,stale=false)=>{
  setPreview(null);
  if(!patient)return;
  const r=await bff<ReversalPreview>("registry","GET","unmerge-preview/"+patient);
  if(r.ok){setPreview(r.data);if(stale)setNotice(t.stale);}else setNotice(t.refused+serverMessage(r.error,lang));
 };
 useEffect(()=>setPreview(null),[source,selected,kind]);
 const impactFor=(patient:string)=>preview&&preview.sourcePatientId===patient?preview.impactDigest:null;
 const send=async(route:string,body:object,after:()=>void,patient="")=>{
  if(busy)return;
  setBusy(true);setNotice("");
  try{
   const r=await bff("registry","POST",route,{body});
   if(r.ok){setNotice(t.done);after();setPreview(null);setTurn(n=>n+1);await loadQueue();await loadLineage();}
   else if(r.error==="stale_impact_preview")await loadPreview(patient,true);
   else setNotice(t.refused+serverMessage(r.error,lang));
  }finally{setBusy(false);}
 };
 const decide=(approve:boolean)=>{
  if(!selected||!reason.test(why)){setNotice(t.pick);return;}
  const impactDigest=kind==="unmerge"&&approve?impactFor(shown):null;
  if(kind==="unmerge"&&approve&&!impactDigest){setNotice(t.needPreview);return;}
  void send((kind==="merge"?"merge-decision/":"unmerge-decision/")+selected,{commandId:crypto.randomUUID(),approve,reasonCode:why,...(impactDigest?{impactDigest}:{})},()=>{onSelect("");setWhy("");},shown);
 };
 const requestUnmerge=()=>{
  if(!source){setNotice(t.needMerged);return;}
  if(!evidence.test(proof)){setNotice(t.needEvidence);return;}
  const impactDigest=impactFor(source);
  if(!impactDigest){setNotice(t.needPreview);return;}
  void send("unmerge-request",{commandId:crypto.randomUUID(),sourcePatientId:source,evidenceRef:proof,impactDigest},()=>setProof(""),source);
 };
 const row=(k:"merge"|"unmerge",id:string,cells:React.ReactNode)=><tr key={id}><td><button className={act.secondary} type="button" aria-pressed={selected===id&&kind===k} onClick={()=>{setKind(k);onSelect(id);}}><Check className={ps.icon} size={20} aria-hidden="true"/>{t.choose}</button></td><td>{k==="merge"?t.mergeRow:t.unmergeRow}</td>{cells}</tr>;
 return <div className={styles.panel}>
  <div className={styles.head}><h2>{t.queue}</h2><button className={act.secondary} type="button" onClick={()=>void loadQueue()}><RefreshCw className={ps.icon} size={20} aria-hidden="true"/>{t.refresh}</button></div>
  {queueNote&&<p role="alert">{queueNote}</p>}
  {queue&&!queue.merges.length&&!queue.unmerges.length&&<p role="status">{t.empty}</p>}
  {queue&&(queue.merges.length>0||queue.unmerges.length>0)&&<div className={styles.tableWrap}><table className={styles.table}>
   <thead><tr><th>{t.choose}</th><th>{t.status}</th><th>{t.source}</th><th>{t.target}</th><th>{t.restore}</th><th>{t.evidence}</th><th>{t.requested}</th></tr></thead>
   <tbody>{queue.merges.map(m=>row("merge",m.requestId,<><td><code>{short(m.sourcePatientId)}</code></td><td><code>{short(m.targetPatientId)}</code></td><td>—</td><td>{m.evidenceRef}</td><td>{when(m.requestedAt,lang)}</td></>))}
    {queue.unmerges.map(m=>row("unmerge",m.requestId,<><td><code>{short(m.sourcePatientId)}</code></td><td><code>{short(m.targetPatientId)}</code></td><td>{stateLabel(m.restoreStatus,lang)}</td><td>{m.evidenceRef}</td><td>{when(m.requestedAt,lang)}</td></>))}</tbody></table></div>}
  {kind==="unmerge"&&shown&&selected&&<div className={styles.actions}><button className={act.secondary} type="button" disabled={busy} onClick={()=>void loadPreview(shown)}><Eye className={ps.icon} size={20} aria-hidden="true"/>{t.show}</button></div>}
  {kind==="unmerge"&&selected&&preview&&<ReversalImpact lang={lang} preview={preview}/>}
  <div className={styles.grid}><label className={styles.field} htmlFor="mg-why">{t.decision}<input id="mg-why" value={why} maxLength={64} autoComplete="off" onChange={e=>setWhy(e.target.value)}/></label></div>
  <div className={styles.actions}><button type="button" disabled={busy||!selected} onClick={()=>decide(true)}><Check className={ps.icon} size={20} aria-hidden="true"/>{t.approve}</button><button className={act.secondary} type="button" disabled={busy||!selected} onClick={()=>decide(false)}><X className={ps.icon} size={20} aria-hidden="true"/>{t.reject}</button></div>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  <h2>{t.lineage}</h2>
  {!source?<p className={styles.muted}>{t.lineagePick}</p>:!lineage||(!lineage.merges.length&&!lineage.unmerges.length)?<p className={styles.muted}>{t.lineageNone}</p>:
   <ul data-merge-lineage={source}>{lineage.merges.map(m=><li key={m.requestId}>{t.mergeRow} → <code>{short(m.targetPatientId)}</code> · {stateLabel(m.status,lang)} · {t.requested} {when(m.requestedAt,lang)} · {t.decided} {when(m.decidedAt,lang)}{m.decisionReason?" · "+m.decisionReason:""}</li>)}
    {lineage.unmerges.map(m=><li key={m.requestId}>{t.unmergeRow} → <code>{short(m.targetPatientId)}</code> · {stateLabel(m.status,lang)} · {t.restore}: {stateLabel(m.restoreStatus,lang)} · {t.requested} {when(m.requestedAt,lang)} · {t.decided} {when(m.decidedAt,lang)}{m.decisionReason?" · "+m.decisionReason:""}</li>)}</ul>}
  <h2>{t.unmergeTitle}</h2><p className={styles.muted}>{t.unmergeNote}</p>
  <div className={styles.actions}><button className={act.secondary} type="button" disabled={busy||!source} onClick={()=>void loadPreview(source)}><Eye className={ps.icon} size={20} aria-hidden="true"/>{t.show}</button></div>
  {!(kind==="unmerge"&&selected)&&preview&&<ReversalImpact lang={lang} preview={preview}/>}
  <div className={styles.grid}><label className={styles.field} htmlFor="mg-proof">{t.evidenceLabel}<input id="mg-proof" value={proof} maxLength={200} spellCheck={false} autoComplete="off" onChange={e=>setProof(e.target.value)}/></label></div>
  <div className={styles.actions}><button type="button" disabled={busy||!source} onClick={requestUnmerge}><Undo2 className={ps.icon} size={20} aria-hidden="true"/>{t.request}</button></div>
  <ReversalItems lang={lang} turn={turn}/>
 </div>;
}
