"use client";
import {useEffect,useRef,useState} from "react";
import {bff,uuid} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import styles from "./lab-workspace.module.css";

const copy={
 en:{title:"Expected laboratory results",open:"Open my follow-up worklist",hide:"Close worklist",intro:"Track ordered tests until a report arrives. A handoff takes effect when its recipient accepts.",assigned:"Assigned to me",offered:"Offered to me",overdue:"Overdue",retry:"Refresh worklist",waiting:"Loading worklist…",empty:"No items in this view.",unavailable:"The worklist could not be read. Refresh to try again.",denied:"This session does not have access to clinical result follow-up.",signin:"Sign in again to read your worklist.",choose:"Review",patient:"Patient",test:"Test",owner:"Accountable clinician",offer:"Offered to",time:"Due",policy:"Approved policy reference and version",noPolicy:"Policy required",expected:"Expected",late:"Overdue",last:"Last follow-up",plan:"Record approved deadline",deadline:"Due date and time (UTC)",send:"Offer handoff",pick:"Choose a registered clinician",noDirectory:"The facility practitioner directory is unavailable to this session.",noneAvailable:"No other registered clinician is available in this list.",accept:"Accept responsibility",decline:"Decline offer",contact:"Record follow-up",outcome:"Contact outcome",pickOutcome:"Choose the observed outcome",contacted:"Contacted laboratory",missed:"No response",escalated:"Escalated",saved:"Action recorded.",conflict:"This item changed. Review its latest state before taking action.",unknown:"The response was unavailable. Refresh to confirm the recorded state before retrying.",refused:"The action was refused. Refresh and verify the selection and your access.",next:"Next page",prev:"Previous page",pending:"Offer pending",item:"Order item",person:"Receiving clinician"},
 fr:{title:"Résultats de laboratoire attendus",open:"Ouvrir ma liste de suivi",hide:"Fermer la liste",intro:"Suivez les examens prescrits jusqu’au compte rendu. Le transfert prend effet à l’acceptation du destinataire.",assigned:"Sous ma responsabilité",offered:"Proposés à mon attention",overdue:"En retard",retry:"Actualiser la liste",waiting:"Chargement de la liste…",empty:"Aucun élément dans cette vue.",unavailable:"Lecture de la liste impossible. Actualisez pour réessayer.",denied:"Cette session ne permet pas le suivi clinique des résultats.",signin:"Reconnectez-vous pour consulter votre liste.",choose:"Examiner",patient:"Patient",test:"Examen",owner:"Clinicien responsable",offer:"Proposé à",time:"Échéance",policy:"Référence et version de la politique approuvée",noPolicy:"Politique requise",expected:"Attendu",late:"En retard",last:"Dernier suivi",plan:"Enregistrer l’échéance approuvée",deadline:"Date et heure d’échéance (UTC)",send:"Proposer le transfert",pick:"Choisir un clinicien inscrit",noDirectory:"L’annuaire des praticiens de l’établissement est inaccessible à cette session.",noneAvailable:"Aucun autre clinicien inscrit dans cette liste.",accept:"Accepter la responsabilité",decline:"Refuser la proposition",contact:"Enregistrer le suivi",outcome:"Issue du contact",pickOutcome:"Choisir le résultat constaté",contacted:"Laboratoire contacté",missed:"Sans réponse",escalated:"Signalement effectué",saved:"Action enregistrée.",conflict:"Cet élément a changé. Vérifiez son état avant toute action.",unknown:"Réponse indisponible. Actualisez pour vérifier l’état avant de réessayer.",refused:"Action refusée. Actualisez et vérifiez la sélection et vos droits.",next:"Page suivante",prev:"Page précédente",pending:"Proposition en attente",item:"Élément de prescription",person:"Clinicien destinataire"}
} as const;
type Language=keyof typeof copy;
type View="assigned"|"offered"|"overdue";
type Row={itemId:string;orderId:string;patientId:string;testCode:string;ownerId:string;offeredTo:string|null;revision:number;dueAt:string|null;policyRef:string|null;relationship:"OWNER"|"OFFERED";timing:"EXPECTED"|"OVERDUE"|"POLICY_REQUIRED";lastChaseOutcome:string|null;lastChasedAt:string|null};
const outcomes=["CONTACTED_LAB","NO_RESPONSE","ESCALATED"] as const;
function valid(row:Row){
 return row&&[row.itemId,row.orderId,row.patientId,row.ownerId].every(id=>typeof id==="string"&&uuid.test(id))&&
  (row.offeredTo===null||uuid.test(row.offeredTo))&&typeof row.testCode==="string"&&Number.isSafeInteger(row.revision)&&row.revision>=0&&
  ["OWNER","OFFERED"].includes(row.relationship)&&["EXPECTED","OVERDUE","POLICY_REQUIRED"].includes(row.timing)&&
  (row.dueAt===null?row.policyRef===null&&row.timing==="POLICY_REQUIRED":Number.isFinite(Date.parse(row.dueAt))&&typeof row.policyRef==="string"&&row.timing!=="POLICY_REQUIRED");
}
export function ExpectedResultWorklist({lang}:{lang:Language}){
 const [open,setOpen]=useState(false),[writing,setWriting]=useState(false);const t=copy[lang];
 return <section className={styles.panel} aria-labelledby="expected-results-heading"><h2 id="expected-results-heading">{t.title}</h2>
  <button type="button" aria-expanded={open} disabled={writing} onClick={()=>setOpen(!open)}>{open?t.hide:t.open}</button>
  {open&&<Queue lang={lang} onBusy={setWriting}/>}</section>;
}

function Queue({lang,onBusy}:{lang:Language;onBusy:(busy:boolean)=>void}){
 const t=copy[lang],directory=useStaffNames();
 const [view,setView]=useState<View>("assigned"),[pages,setPages]=useState<string[]>([""]),[read,setRead]=useState(0);
 const [items,setItems]=useState<Row[]|null>(null),[readError,setReadError]=useState<"unavailable"|"denied"|"signin"|null>(null);
 const [selected,setSelected]=useState(""),[notice,setNotice]=useState<"saved"|"conflict"|"unknown"|"refused"|null>(null),[saving,setSaving]=useState(false);
 const [due,setDue]=useState(""),[policy,setPolicy]=useState(""),[recipient,setRecipient]=useState(""),[outcome,setOutcome]=useState("");
 const pending=useRef(false),last=useRef<{key:string;id:string}|null>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
 const after=pages[pages.length-1], route="expected-results/"+view+(after?"/after/"+after:"");
 useEffect(()=>{
  let active=true;setItems(null);setReadError(null);
  void bff<{items:Row[]}>("lab","GET",route).then(r=>{
   if(!active)return;
   if(!r.ok){setReadError(r.status===401?"signin":r.status===403?"denied":"unavailable");return;}
   const rows=r.data?.items;
   if(!Array.isArray(rows)||rows.length>100||!rows.every(valid)||new Set(rows.map(row=>row.itemId)).size!==rows.length){setReadError("unavailable");return;}
   setItems(rows);
  });
  return ()=>{active=false;};
 },[route,read]);
 const patientName=usePatientNames(items?.map(i=>i.patientId)??[]);
 const row=items?.find(i=>i.itemId===selected),people=directory.people.filter(p=>p.practitionerId!==row?.ownerId);
 const labelOutcome=(value:string|null)=>value==="CONTACTED_LAB"?t.contacted:value==="NO_RESPONSE"?t.missed:value==="ESCALATED"?t.escalated:"—";
 function select(id:string){setSelected(id);setNotice(null);setDue("");setPolicy("");setRecipient("");setOutcome("");}
 function refresh(){setItems(null);setReadError(null);setRead(n=>n+1);}
 function navigate(next:View,trail:string[]){setView(next);setPages(trail);select("");refresh();}
 async function send(action:string,fields:Record<string,string>={}){
  if(!row||pending.current)return;
  const key=JSON.stringify([row.itemId,row.revision,action,fields]);
  if(last.current?.key!==key)last.current={key,id:crypto.randomUUID()};
  const commandId=last.current.id;
  pending.current=true;onBusy(true);setSaving(true);setNotice(null);
  try{
   const r=await bff("lab","POST","expected-results/"+row.itemId+"/"+action,{body:{commandId,revision:row.revision,...fields}});
   if(!alive.current)return;
   if(r.ok){last.current=null;setNotice("saved");setRecipient("");setOutcome("");setDue("");setPolicy("");}
   else setNotice(r.status===409?"conflict":r.status===0||r.status>=500?"unknown":"refused");
   refresh();
  }finally{pending.current=false;if(alive.current){onBusy(false);setSaving(false);}}
 }
 const parsedDue=due?Date.parse(due+"Z"):NaN;
 return <div><p>{t.intro}</p><fieldset disabled={saving} aria-busy={saving}>
  <div className={styles.links}>{(["assigned","offered","overdue"] as const).map(v=><button type="button" key={v} aria-pressed={view===v} onClick={()=>navigate(v,[""])}>{t[v]}</button>)}
   <button type="button" onClick={refresh}>{t.retry}</button></div>
  <p role="status" aria-live="polite">{notice?t[notice]:""}</p>
  {readError?<p role="alert">{t[readError]}</p>:items===null?<p role="status">{t.waiting}</p>:items.length===0?<p>{t.empty}</p>:
   <div className={styles.tableWrap}><table className={styles.table}><caption>{t[view]}</caption>
    <thead><tr>{[t.patient,t.test,t.time,t.owner,t.choose].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{items.map(item=><tr key={item.itemId}><td>{patientName(item.patientId)}</td><td>{item.testCode} · {item.itemId.slice(0,8)}</td>
     <td>{item.dueAt?showTime(item.dueAt):t.noPolicy}{item.timing==="OVERDUE"?" · "+t.late:""}</td><td>{staffName(directory,item.ownerId,lang)}</td>
     <td><button type="button" aria-pressed={selected===item.itemId} onClick={()=>select(item.itemId)}>{t.choose}</button></td></tr>)}</tbody></table></div>}
  {pages.length>1&&<button type="button" onClick={()=>navigate(view,pages.slice(0,-1))}>{t.prev}</button>}
  {items?.length===100&&<button type="button" onClick={()=>navigate(view,[...pages,items[items.length-1].itemId])}>{t.next}</button>}
  {row&&<section key={row.itemId} aria-label={t.item}><h3>{row.testCode} · {patientName(row.patientId)}</h3>
   <p>{t.item} · {row.itemId} · {t.owner} · {staffName(directory,row.ownerId,lang)}</p>
   {row.offeredTo&&<p>{t.pending} · {staffName(directory,row.offeredTo,lang)}</p>}
   {row.policyRef&&<p>{t.policy} · {row.policyRef}</p>}
   {row.lastChasedAt&&<p>{t.last} · {labelOutcome(row.lastChaseOutcome)} · {showTime(row.lastChasedAt)}</p>}
   {row.relationship==="OFFERED"?<div className={styles.links}>
    <button type="button" onClick={()=>void send("accept")}>{t.accept}</button><button type="button" onClick={()=>void send("decline")}>{t.decline}</button></div>:<>
    {!row.dueAt&&<form onSubmit={e=>{e.preventDefault();if(Number.isFinite(parsedDue)&&policy.trim())void send("plan",{dueAt:new Date(parsedDue).toISOString(),policyRef:policy.trim()});}}>
     <label>{t.deadline}<input required type="datetime-local" value={due} onChange={e=>setDue(e.target.value)}/></label>
     <label>{t.policy}<input required maxLength={160} pattern={String.raw`[A-Za-z0-9][A-Za-z0-9:\/_.\-]{5,159}`} value={policy} onChange={e=>setPolicy(e.target.value)}/></label>
     <button type="submit" disabled={!Number.isFinite(parsedDue)||!policy.trim()}>{t.plan}</button></form>}
    <form onSubmit={e=>{e.preventDefault();if(people.some(p=>p.practitionerId===recipient))void send("offer",{recipientId:recipient});}}>
     <label>{t.person}<select aria-label={t.person} required value={recipient} disabled={directory.state!=="ok"||!people.length} onChange={e=>setRecipient(e.target.value)}>
      <option value="">{t.pick}</option>{people.map(p=><option key={p.practitionerId} value={p.practitionerId}>{p.displayName} · {p.practitionerId.slice(0,8)}</option>)}</select></label>
     {directory.state==="unavailable"&&<p>{t.noDirectory}</p>}{directory.state==="ok"&&!people.length&&<p>{t.noneAvailable}</p>}
     <button type="submit" disabled={!people.some(p=>p.practitionerId===recipient)}>{t.send}</button></form>
    <form onSubmit={e=>{e.preventDefault();if(outcomes.some(v=>v===outcome))void send("chase",{outcome});}}>
     <label>{t.outcome}<select aria-label={t.outcome} required value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="">{t.pickOutcome}</option>
      {outcomes.map(o=><option key={o} value={o}>{labelOutcome(o)}</option>)}</select></label><button type="submit" disabled={!outcome}>{t.contact}</button></form>
   </>}</section>}
 </fieldset></div>;
}
