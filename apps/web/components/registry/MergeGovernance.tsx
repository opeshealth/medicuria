"use client";
import {heldWords,readHeld,workWords,type Held} from "../../lib/registry/merge-work";
import {StaleBanner,isStale} from "../dashboards/kit/StaleBanner";
import {uuidV4} from "../../lib/uuid";
import {serverMessage,stateLabel,refusedMessage} from "../../lib/clinical/server-message";
import {showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useRef,useState} from "react";
import {bff,evidence,reason} from "../../lib/clinical-bff";
import {ReversalImpact,ReversalItems,type ReversalPreview} from "./MergeReversal";
import styles from "../../app/workforce/referrals/referrals.module.css";
import act from "../shared-pickers/actions.module.css";
import {Check,Eye,RefreshCw,Undo2,X} from "lucide-react";
import ps from "./patient-search.module.css";
import {recordNumber,sexLabel} from "../../lib/registry/patient-search";
import {closedRecord,mergesToUndo} from "../../lib/registry/merge-undo";
import {EVIDENCE_KINDS,MERGE_DECISION_REASONS,describeEvidence,evidenceRef,inList} from "../../lib/registry/governed-codes";
import {useConfirmDialog} from "../dashboards/kit";

/** M01-S06. Reviewers take requests from the server's queue instead of typing identifiers. Each request shows both patients side by side
 * (name, date of birth, sex, record number) and a decision is sent only after a confirmation that names both patients. Unmerge is maker-checker like merge: the service refuses the requester as decider and
 * restores only the identity status recorded for the merge. Evidence and reason codes are entered by the reviewer; none are suggested. */
type Locale="en"|"fr";
type QueueMerge={requestId:string;sourcePatientId:string;targetPatientId:string;evidenceRef:string;requestedAt:string;openWork?:Record<string,number>};
type QueueUnmerge={requestId:string;sourcePatientId:string;targetPatientId:string;restoreStatus:string;evidenceRef:string;requestedAt:string};
type Queue={merges:QueueMerge[];unmerges:QueueUnmerge[]};
type Lineage={merges:{requestId:string;sourcePatientId:string;targetPatientId:string;status:string;requestedAt:string;decidedAt:string|null;decisionReason:string|null}[];
 unmerges:{requestId:string;mergeRequestId:string;sourcePatientId:string;targetPatientId:string;status:string;restoreStatus:string;evidenceRef:string;requestedBy:string;requestedAt:string;decidedAt:string|null;decisionReason:string|null}[]};
const dict={
 en:{openNow:"Work was opened on the record to be closed since you read this request. Read it below, then decide again.",open:"Still open on the record to be closed: {w}. No sample, dose, call or transfer can be recorded on it after the merge. Finish or cancel this work first, or approve and start it again on the record that remains.",queue:"Requests awaiting a decision",refresh:"Refresh",mergeRow:"Merge",unmergeRow:"Unmerge",empty:"No requests awaiting a decision.",denied:"Your role cannot view the decision queue.",unavailable:"Decision queue unavailable.",choose:"Choose",source:"Source",target:"Target",restore:"Restores status",evidence:"Evidence",requested:"Requested",
  decision:"Decision reason code",approve:"Approve",reject:"Reject",pick:"Select a request and enter a decision reason code.",done:"The server accepted the decision.",refused:"Refused: ",
  lineage:"Merge and unmerge lineage",lineageFailed:"The merge history could not be read. This does not mean that there is none.",lineageNone:"No merge history for this patient.",lineagePick:"Select a patient to read the lineage.",status:"Status",decided:"Decided",
  undoWhich:"Merge to undo",noUndo:"This patient has no merge to undo.",
  unmergeTitle:"Request unmerge",unmergeNote:"Unmerge reverses an approved merge of the selected patient. A different person must approve it, unless your hospital lets one person do both. No clinical records are moved by this action.",show:"Show the effect",needPreview:"Show the effect of the reversal first, and read it.",stale:"The records changed since you read the effect. It was read again; check it before you go on.",evidenceLabel:"Evidence reference",needEvidence:"Enter a valid evidence reference.",needMerged:"Select a merged patient first.",request:"Request unmerge",
  compare:"Patients in this request",sourceSide:"Record to be merged (closed)",targetSide:"Record that remains",name:"Name",dob:"Date of birth",sex:"Sex",record:"Record no.",identity:"Identity status",unknownName:"Name not recorded",unreadable:"This record could not be read. Do not decide until both patients are shown.",
  confirmApprove:"Approve merging {a} into {b}? {a}'s record will be closed and its care continues under {b}.",confirmReject:"Reject the request to merge {a} into {b}?",confirmApproveUn:"Approve reversing the merge of {a} from {b}?",confirmRejectUn:"Reject the request to reverse the merge of {a} from {b}?",
  chooseReason:"Choose a reason",evidenceKind:"Kind of document",documentNumber:"Document number",needBoth:"Both patients must be shown before a decision."},
 fr:{openNow:"Du travail a été ouvert sur le dossier à fermer depuis votre lecture. Lisez-le ci-dessous, puis décidez de nouveau.",open:"Encore ouvert sur le dossier à fermer : {w}. Aucun prélèvement, dose, appel ou transfert ne pourra y être enregistré après la fusion. Terminez ou annulez d’abord ce travail, ou approuvez puis recommencez-le sur le dossier conservé.",queue:"Demandes en attente de décision",refresh:"Actualiser",mergeRow:"Fusion",unmergeRow:"Annulation de fusion",empty:"Aucune demande en attente de décision.",denied:"Votre rôle ne permet pas de voir la file de décision.",unavailable:"File de décision indisponible.",choose:"Choisir",source:"Source",target:"Cible",restore:"Statut restauré",evidence:"Preuve",requested:"Demandée",
  decision:"Code du motif de décision",approve:"Approuver",reject:"Rejeter",pick:"Choisissez une demande et saisissez un code de motif.",done:"Le serveur a accepté la décision.",refused:"Refusé : ",
  lineage:"Historique des fusions et annulations",lineageFailed:"L’historique des fusions n’a pas pu être lu. Cela ne signifie pas qu’il n’y en a aucun.",lineageNone:"Aucun historique de fusion pour ce patient.",lineagePick:"Choisissez un patient pour lire l'historique.",status:"Statut",decided:"Décidée",
  undoWhich:"Fusion à annuler",noUndo:"Ce patient n’a pas de fusion à annuler.",
  unmergeTitle:"Demander l'annulation de la fusion",unmergeNote:"L'annulation inverse une fusion approuvée du patient sélectionné. Une autre personne doit l'approuver, sauf si votre hôpital permet à une seule personne de faire les deux. Cette action ne déplace aucun dossier clinique.",show:"Afficher l'effet",needPreview:"Affichez d'abord l'effet de l'annulation et lisez-le.",stale:"Les dossiers ont changé depuis votre lecture. L'effet a été relu ; vérifiez-le avant de continuer.",evidenceLabel:"Référence de la preuve",needEvidence:"Saisissez une référence de preuve valide.",needMerged:"Choisissez d'abord un patient fusionné.",request:"Demander l'annulation",
  compare:"Patients de cette demande",sourceSide:"Dossier à fusionner (fermé)",targetSide:"Dossier conservé",name:"Nom",dob:"Date de naissance",sex:"Sexe",record:"N° de dossier",identity:"Statut d'identité",unknownName:"Nom non enregistré",unreadable:"Ce dossier n'a pas pu être lu. Ne décidez pas tant que les deux patients ne sont pas affichés.",
  confirmApprove:"Approuver la fusion de {a} dans {b} ? Le dossier de {a} sera fermé et ses soins se poursuivent sous {b}.",confirmReject:"Rejeter la demande de fusion de {a} dans {b} ?",confirmApproveUn:"Approuver l'annulation de la fusion de {a} depuis {b} ?",confirmRejectUn:"Rejeter la demande d'annulation de la fusion de {a} depuis {b} ?",
  chooseReason:"Choisir un motif",evidenceKind:"Type de document",documentNumber:"Numéro du document",needBoth:"Les deux patients doivent être affichés avant une décision."}
} as const;
const when=(v:string|null,lang:Locale)=>v?showTime(v):"—";
/** The reason of a decision in words; one that is not on the list stays as it was written. */
const reasonWords=(code:string,lang:Locale)=>{const r=MERGE_DECISION_REASONS.find(x=>x.code===code);return r?r[lang]:code;};
type Person={patientId:string;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears:number|null;administrativeSex?:string|null;identityStatus?:string};
/** Reads each patient named in the queue once (registry read, server-scoped). A failed read stays "failed", never an empty name. */
function usePeople(ids:string[]){
 const [people,setPeople]=useState<Record<string,Person|"failed">>({});
 const key=[...new Set(ids.filter(Boolean))].sort().join(",");
 useEffect(()=>{
  let live=true;
  const want=key?key.split(","):[];
  void (async()=>{
   for(const id of want){
    if(!live)return;
    const r=await bff<Person>("registry","GET","read/"+id);
    if(!live)return;
    setPeople(p=>({...p,[id]:r.ok&&r.data.patientId===id?r.data:"failed"}));
   }
  })();
  return()=>{live=false;};
 },[key]);
 return people;
}

/**
 * Merging two records of one person, and undoing it: request, effect, decision. The effect is shown first, and the decision is tied to exactly that
 * effect.
 */
export function MergeGovernance({lang,source,selected,onSelect}:{lang:Locale;source:string;selected:string;onSelect:(requestId:string)=>void}){
 useFacilityProfile();
 const t=dict[lang];
 const [queue,setQueue]=useState<Queue|null>(null),[queueNote,setQueueNote]=useState("");
 const [kind,setKind]=useState<"merge"|"unmerge">("merge");
 const [why,setWhy]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [lineage,setLineage]=useState<Lineage|null>(null),[lineageFailed,setLineageFailed]=useState(false),[preview,setPreview]=useState<ReversalPreview|null>(null),[turn,setTurn]=useState(0),[proofKind,setProofKind]=useState(""),[proofNo,setProofNo]=useState("");
 const {ask,dialog}=useConfirmDialog(lang);
 /** One command id per decision intent (request, approve/reject, reason): a retry after a lost answer replays it; a new id only after success or a changed input. */
 const intents=useRef<Record<string,string>>({});
 const intentId=(k:string)=>(intents.current[k]??=uuidV4());
 const loadQueue=useCallback(async()=>{
  const r=await bff<Queue>("registry","GET","merge-queue");
  if(r.ok){setQueue(r.data);setQueueNote("");}else{setQueue(null);setQueueNote(r.status===403||r.status===404?t.denied:t.unavailable);}
 },[t]);
 useEffect(()=>{void loadQueue();},[loadQueue]);
 const lineageEpoch=useRef(0);
 const loadLineage=useCallback(async()=>{
  const epoch=++lineageEpoch.current;
  setLineageFailed(false);
  if(!source){setLineage(null);return;}
  const r=await bff<Lineage>("registry","GET","lineage/"+source);
  if(epoch===lineageEpoch.current){setLineage(r.ok?r.data:null);setLineageFailed(!r.ok);}
 },[source]);
 useEffect(()=>{setLineage(null);void loadLineage();},[loadLineage]);
 // The search shows the record that was kept; a merge is undone by the record it closed.
 const [undoId,setUndoId]=useState(""),undoable=mergesToUndo(source,lineage),closed=closedRecord(undoable,undoId);
 const people=usePeople([...(queue?.merges??[]).flatMap(m=>[m.sourcePatientId,m.targetPatientId]),...(queue?.unmerges??[]).flatMap(m=>[m.sourcePatientId,m.targetPatientId]),
  ...[...(lineage?.merges??[]),...(lineage?.unmerges??[])].flatMap(m=>[m.sourcePatientId,m.targetPatientId])]);
 const person=(id:string)=>{const p=people[id];return p&&p!=="failed"?p:null;};
 const nameOf=(id:string)=>{const p=person(id);return (p?.legalName??t.unknownName)+" ("+t.record+" "+recordNumber(id)+")";};
 const shown=kind==="unmerge"&&selected?queue?.unmerges.find(u=>u.requestId===selected)?.sourcePatientId??"":source;
 const previewEpoch=useRef(0);
 const [stale,setStale]=useState(false);
 const loadPreview=async(patient:string,stale=false)=>{
  const epoch=++previewEpoch.current;setPreview(null);
  if(!patient)return;
  const r=await bff<ReversalPreview>("registry","GET","unmerge-preview/"+patient);
  if(epoch!==previewEpoch.current)return;
  if(r.ok&&r.data.sourcePatientId!==patient){setNotice(t.refused+serverMessage("invalid_response",lang));return;}
  if(r.ok){setPreview(r.data);if(stale)setNotice(t.stale);}else setNotice(refusedMessage(t.refused,r.error,lang));
 };
 useEffect(()=>{previewEpoch.current++;setPreview(null);},[source,closed,selected,kind]);
 const impactFor=(patient:string)=>preview&&preview.sourcePatientId===patient?preview.impactDigest:null;
 const send=async(route:string,body:object,after:()=>void,patient="",intent="")=>{
  if(busy)return;
  setBusy(true);setNotice("");setStale(false);
  try{
   const r=await bff("registry","POST",route,{body});
   if(r.ok)delete intents.current[intent];
   if(r.ok){setNotice(t.done);after();setPreview(null);setTurn(n=>n+1);await loadQueue();await loadLineage();}
   else if(r.error==="open_work"){await loadQueue();setNotice(t.openNow);}
   else if(r.error==="stale_impact_preview")await loadPreview(patient,true);
   // SY-14: someone else decided or changed this request first. The refusal is definite: reload the queue and show the shared banner.
   else if(isStale(r.status,r.error)){delete intents.current[intent];setPreview(null);await loadQueue();await loadLineage();setStale(true);}
   else setNotice(refusedMessage(t.refused,r.error,lang));
  }finally{setBusy(false);}
 };
 const pair=kind==="merge"?queue?.merges.find(m=>m.requestId===selected):queue?.unmerges.find(m=>m.requestId===selected);
 /** What billing, appointments, insurance and pharmacy hold under the record this merge closes. */
 const closing=kind==="merge"?pair?.sourcePatientId??"":"";
 const [held,setHeld]=useState<{of:string;read:Held}|null>(null);
 useEffect(()=>{if(!closing)return;let live=true;void readHeld(closing).then(read=>{if(live)setHeld({of:closing,read});});return ()=>{live=false;};},[closing,turn]);
 const heldText=closing&&held?.of===closing?heldWords(held.read,lang):"";
 const decide=async(approve:boolean)=>{
  if(!selected||!pair||!inList(MERGE_DECISION_REASONS,why)||!reason.test(why)){setNotice(t.pick);return;}
  if(!person(pair.sourcePatientId)||!person(pair.targetPatientId)){setNotice(t.needBoth);return;}
  const impactDigest=kind==="unmerge"&&approve?impactFor(shown):null;
  if(kind==="unmerge"&&approve&&!impactDigest){setNotice(t.needPreview);return;}
  const text=(kind==="merge"?(approve?t.confirmApprove:t.confirmReject):(approve?t.confirmApproveUn:t.confirmRejectUn)).split("{a}").join(nameOf(pair.sourcePatientId)).split("{b}").join(nameOf(pair.targetPatientId));
  const work=kind==="merge"&&approve?workWords(queue?.merges.find(m=>m.requestId===selected)?.openWork,lang):"";
  if(!await ask({title:approve?t.approve:t.reject,message:[text,work&&t.open.replace("{w}",work),kind==="merge"&&approve&&heldText].filter(Boolean).join(" "),confirmLabel:approve?t.approve:t.reject,tone:approve?"primary":"danger"}))return;
  const intent=[kind,selected,approve,why,impactDigest??""].join("|");
  void send((kind==="merge"?"merge-decision/":"unmerge-decision/")+selected,{commandId:intentId(intent),approve,reasonCode:why,...(work?{openWorkSeen:true}:{}),...(impactDigest?{impactDigest}:{})},()=>{onSelect("");setWhy("");},shown,intent);
 };
 const requestUnmerge=()=>{
  if(!closed){setNotice(t.needMerged);return;}
  const proof=evidenceRef(proofKind,proofNo);
  if(!proof||!evidence.test(proof)){setNotice(t.needEvidence);return;}
  const impactDigest=impactFor(closed);
  if(!impactDigest){setNotice(t.needPreview);return;}
  const intent=["unmerge-request",closed,proof,impactDigest].join("|");
  void send("unmerge-request",{commandId:intentId(intent),sourcePatientId:closed,evidenceRef:proof,impactDigest},()=>{setProofKind("");setProofNo("");},closed,intent);
 };
 const side=(title:string,id:string)=>{const p=people[id];return <div className={styles.panel} data-merge-side={title}>
  <h3>{title}</h3>{p==="failed"?<p role="alert">{t.unreadable}</p>:!p?<p className={styles.muted}>…</p>:
  <dl className={ps.facts}><div><dt>{t.name}</dt><dd><strong>{p.legalName??t.unknownName}</strong></dd></div><div><dt>{t.dob}</dt><dd>{p.dateOfBirth?showDate(p.dateOfBirth,lang,"UTC"):(p.estimatedAgeYears!=null?"~"+p.estimatedAgeYears:"—")}</dd></div>
   <div><dt>{t.sex}</dt><dd>{sexLabel(p.administrativeSex,lang)}</dd></div><div><dt>{t.record}</dt><dd className={ps.mono}>{recordNumber(id)}</dd></div>
   {p.identityStatus&&<div><dt>{t.identity}</dt><dd>{stateLabel(p.identityStatus,lang)}</dd></div>}</dl>}</div>;};
 const row=(k:"merge"|"unmerge",id:string,cells:React.ReactNode)=><tr key={id}><td><button className={act.secondary} type="button" aria-pressed={selected===id&&kind===k} onClick={()=>{setKind(k);onSelect(id);}}><Check className={ps.icon} size={20} aria-hidden="true"/>{t.choose}</button></td><td>{k==="merge"?t.mergeRow:t.unmergeRow}</td>{cells}</tr>;
 return <div className={styles.panel}>
  <div className={styles.head}><h2>{t.queue}</h2><button className={act.secondary} type="button" onClick={()=>void loadQueue()}><RefreshCw className={ps.icon} size={20} aria-hidden="true"/>{t.refresh}</button></div>
  {queueNote&&<p role="alert">{queueNote}</p>}
  {queue&&!queue.merges.length&&!queue.unmerges.length&&<p role="status">{t.empty}</p>}
  {queue&&(queue.merges.length>0||queue.unmerges.length>0)&&<div className={styles.tableWrap}><table className={styles.table}>
   <thead><tr><th>{t.choose}</th><th>{t.status}</th><th>{t.source}</th><th>{t.target}</th><th>{t.restore}</th><th>{t.evidence}</th><th>{t.requested}</th></tr></thead>
   <tbody>{queue.merges.map(m=>row("merge",m.requestId,<><td>{nameOf(m.sourcePatientId)}</td><td>{nameOf(m.targetPatientId)}</td><td>—</td><td>{describeEvidence(m.evidenceRef,lang)}</td><td>{when(m.requestedAt,lang)}</td></>))}
    {queue.unmerges.map(m=>row("unmerge",m.requestId,<><td>{nameOf(m.sourcePatientId)}</td><td>{nameOf(m.targetPatientId)}</td><td>{stateLabel(m.restoreStatus,lang)}</td><td>{describeEvidence(m.evidenceRef,lang)}</td><td>{when(m.requestedAt,lang)}</td></>))}</tbody></table></div>}
  {pair&&<section aria-label={t.compare}><h3>{t.compare}</h3><div className={styles.grid}>{side(t.sourceSide,pair.sourcePatientId)}{side(t.targetSide,pair.targetPatientId)}</div>
   {kind==="merge"&&workWords((pair as QueueMerge).openWork,lang)&&<p className={styles.notice} role="alert" data-merge-open-work>{t.open.replace("{w}",workWords((pair as QueueMerge).openWork,lang))}</p>}
   {closing&&<p className={styles.notice} role="status" data-merge-held>{heldText||"…"}</p>}</section>}
  {kind==="unmerge"&&shown&&selected&&<div className={styles.actions}><button className={act.secondary} type="button" disabled={busy} onClick={()=>void loadPreview(shown)}><Eye className={ps.icon} size={20} aria-hidden="true"/>{t.show}</button></div>}
  {kind==="unmerge"&&selected&&preview&&<ReversalImpact lang={lang} preview={preview}/>}
  <div className={styles.grid}><label className={styles.field} htmlFor="mg-why">{t.decision}<select id="mg-why" value={why} onChange={e=>setWhy(e.target.value)}><option value="">{t.chooseReason}</option>{MERGE_DECISION_REASONS.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.fr:c.en}</option>)}</select></label></div>
  <div className={styles.actions}><button type="button" disabled={busy||!selected} onClick={()=>void decide(true)}><Check className={ps.icon} size={20} aria-hidden="true"/>{t.approve}</button><button className={act.secondary} type="button" disabled={busy||!selected} onClick={()=>void decide(false)}><X className={ps.icon} size={20} aria-hidden="true"/>{t.reject}</button></div>
  <StaleBanner lang={lang} show={stale}/>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  <h2>{t.lineage}</h2>
  {!source?<p className={styles.muted}>{t.lineagePick}</p>:lineageFailed?<p role="alert" data-merge-lineage-failed>{t.lineageFailed} <button className={act.secondary} type="button" onClick={()=>void loadLineage()}><RefreshCw className={ps.icon} size={20} aria-hidden="true"/>{t.refresh}</button></p>:!lineage?<p className={styles.muted}>…</p>:(!lineage.merges.length&&!lineage.unmerges.length)?<p className={styles.muted}>{t.lineageNone}</p>:
   <ul data-merge-lineage={source}>{lineage.merges.map(m=><li key={m.requestId}>{t.mergeRow}: {nameOf(m.sourcePatientId)} → {nameOf(m.targetPatientId)} · {stateLabel(m.status,lang)} · {t.requested} {when(m.requestedAt,lang)} · {t.decided} {when(m.decidedAt,lang)}{m.decisionReason?" · "+reasonWords(m.decisionReason,lang):""}</li>)}
    {lineage.unmerges.map(m=><li key={m.requestId}>{t.unmergeRow}: {nameOf(m.sourcePatientId)} → {nameOf(m.targetPatientId)} · {stateLabel(m.status,lang)} · {t.restore}: {stateLabel(m.restoreStatus,lang)} · {t.requested} {when(m.requestedAt,lang)} · {t.decided} {when(m.decidedAt,lang)}{m.decisionReason?" · "+reasonWords(m.decisionReason,lang):""}</li>)}</ul>}
  <h2>{t.unmergeTitle}</h2><p className={styles.muted}>{t.unmergeNote}</p>
  {source&&lineage&&(undoable.length===0?<p className={styles.muted}>{t.noUndo}</p>:<label className={styles.field} htmlFor="mg-undo">{t.undoWhich}<select id="mg-undo" value={undoable.find(m=>m.sourcePatientId===closed)?.requestId??""} onChange={e=>setUndoId(e.target.value)}>
   {undoable.length>1&&<option value="">—</option>}{undoable.map(m=><option key={m.requestId} value={m.requestId}>{nameOf(m.sourcePatientId)+" → "+nameOf(m.targetPatientId)}</option>)}</select></label>)}
  <div className={styles.actions}><button className={act.secondary} type="button" disabled={busy||!closed} onClick={()=>void loadPreview(closed)}><Eye className={ps.icon} size={20} aria-hidden="true"/>{t.show}</button></div>
  {!(kind==="unmerge"&&selected)&&preview&&<ReversalImpact lang={lang} preview={preview}/>}
  <div className={styles.grid}><label className={styles.field} htmlFor="mg-proof-kind">{t.evidenceKind}<select id="mg-proof-kind" value={proofKind} onChange={e=>setProofKind(e.target.value)}><option value="">{t.chooseReason}</option>{EVIDENCE_KINDS.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.fr:c.en}</option>)}</select></label>
   <label className={styles.field} htmlFor="mg-proof">{t.documentNumber}<input id="mg-proof" value={proofNo} maxLength={160} spellCheck={false} autoComplete="off" onChange={e=>setProofNo(e.target.value)}/></label></div>
  <div className={styles.actions}><button type="button" disabled={busy||!closed} onClick={requestUnmerge}><Undo2 className={ps.icon} size={20} aria-hidden="true"/>{t.request}</button></div>
  <ReversalItems lang={lang} turn={turn}/>
  {dialog}
 </div>;
}
