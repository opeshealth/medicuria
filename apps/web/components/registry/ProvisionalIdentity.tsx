"use client";
import {clientIntents,requestIntent} from "../../lib/uuid";
import {refusedMessage} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import {bff,evidence,uuid} from "../../lib/clinical-bff";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {PatientPicker} from "../shared-pickers/pickers";
import act from "../shared-pickers/actions.module.css";
import {ChevronDown,ListPlus,RefreshCw,Save} from "lucide-react";
import ps from "./patient-search.module.css";
import {recordNumber} from "../../lib/registry/patient-search";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {StateMessage} from "../dashboards/kit";

/** Why an identity is provisional, and the identities nobody has verified or merged yet. They leave the list through normal verification or a reviewed merge. */
type Locale="en"|"fr";
const REASONS=["NEWBORN","UNIDENTIFIED","UNDOCUMENTED"] as const;
type Row={patientId:string;reason:typeof REASONS[number];motherPatientId:string|null;recordedAt:string;revision:number};
const dict={
 en:{title:"Why is this identity provisional?",note:"Use this for a newborn, an unidentified emergency patient or a patient without documents. Care does not wait for it.",reason:"Reason",choose:"Choose",
  reasons:{NEWBORN:"Newborn",UNIDENTIFIED:"Unidentified emergency patient",UNDOCUMENTED:"No identity document"},mother:"Mother (if registered)",ref:"Note reference (optional, 8 to 200 characters)",save:"Record reason",pick:"Register the patient first; the reason is recorded on the new record.",loading:"Loading the list…",record:"Record no.",
  invalid:"Choose a reason and check the note reference.",saved:"Reason recorded.",refused:"Refused: ",list:"Provisional identities to reconcile",empty:"No provisional identity is waiting.",fail:"The list of provisional identities could not be read.",denied:"Your role cannot view provisional identities.",
  patient:"Patient",since:"Since",refresh:"Try again",more:"Show more",total:(n:number)=>`${n} waiting in total`,how:"Verify the identity, or propose a merge with the known record, in Duplicate identity review.",
  add:"Add emergency patients without a name",addHint:"Adds people registered as an emergency without a name who are not on this list yet.",added:(n:number)=>n===1?"1 person added to the list.":`${n} people added to the list.`,addedMore:"Others are still waiting: press again.",addedNone:"Nobody to add: every emergency patient without a name is on the list.",notAdded:"Nobody was added: "},
 fr:{title:"Pourquoi cette identité est-elle provisoire ?",note:"Pour un nouveau-né, un patient d'urgence non identifié ou un patient sans papiers. Les soins n'attendent pas cette étape.",reason:"Motif",choose:"Choisir",
  reasons:{NEWBORN:"Nouveau-né",UNIDENTIFIED:"Patient d'urgence non identifié",UNDOCUMENTED:"Sans pièce d'identité"},mother:"Mère (si enregistrée)",ref:"Référence de note (facultative, 8 à 200 caractères)",save:"Enregistrer le motif",pick:"Enregistrez d'abord le patient ; le motif est noté sur le nouveau dossier.",loading:"Chargement de la liste…",record:"N° de dossier",
  invalid:"Choisissez un motif et vérifiez la référence de note.",saved:"Motif enregistré.",refused:"Refusé : ",list:"Identités provisoires à rapprocher",empty:"Aucune identité provisoire en attente.",fail:"La liste des identités provisoires n'a pas pu être lue.",denied:"Votre rôle ne permet pas de voir les identités provisoires.",
  patient:"Patient",since:"Depuis",refresh:"Réessayer",more:"Afficher plus",total:(n:number)=>`${n} en attente au total`,how:"Vérifiez l'identité ou proposez une fusion avec le dossier connu dans Examen des doublons d'identité.",
  add:"Ajouter les patients d'urgence sans nom",addHint:"Ajoute les personnes enregistrées en urgence sans nom qui ne sont pas encore dans cette liste.",added:(n:number)=>n===1?"1 personne ajoutée à la liste.":`${n} personnes ajoutées à la liste.`,addedMore:"D'autres attendent encore : appuyez de nouveau.",addedNone:"Personne à ajouter : tous les patients d'urgence sans nom sont dans la liste.",notAdded:"Personne n'a été ajouté : "}
} as const;
/** Patients whose identity is not yet known: why, a link to the mother for a newborn, and the list that waits. */
export function ProvisionalIdentity({lang,patientId}:{lang:Locale;patientId:string}){
 useFacilityProfile();
 const t=dict[lang];
 const [why,setWhy]=useState(""),[mother,setMother]=useState(""),[ref,setRef]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false);
 const [rows,setRows]=useState<Row[]|null>(null),[listNote,setListNote]=useState("");
 // Keyset paging (server: oldest first, 200 per page): total counts every waiting identity; next is the cursor of the following page, if any.
 const [total,setTotal]=useState<number|null>(null),[next,setNext]=useState<string|null>(null),[paging,setPaging]=useState(false);
 const [adding,setAdding]=useState(false),[addNote,setAddNote]=useState("");
 const names=usePatientNames((rows??[]).flatMap(r=>[r.patientId,r.motherPatientId]));
 const load=useCallback(async()=>{
  const r=await bff<{items:Row[];total:number;nextCursor?:string}>("registry","GET","provisional-worklist");
  // A refresh that fails keeps the rows already on screen. A refresh reloads the first page (rows shown by Show more are read again on demand).
  if(r.ok){setRows(r.data.items);setTotal(r.data.total);setNext(r.data.nextCursor??null);setListNote("");}else setListNote(r.status===403?t.denied:t.fail);
 },[t]);
 /** Show more: the page after the last row shown, appended; a row already on screen (refresh race) is not repeated. */
 const more=async()=>{
  if(!next||paging)return;
  setPaging(true);
  try{
   const r=await bff<{items:Row[];total:number;nextCursor?:string}>("registry","GET","provisional-worklist",{query:{after:next}});
   if(r.ok){setRows(prev=>{const have=new Set((prev??[]).map(x=>x.patientId));return [...(prev??[]),...r.data.items.filter(x=>!have.has(x.patientId))];});
    setTotal(r.data.total);setNext(r.data.nextCursor??null);setListNote("");}
   else setListNote(r.status===403?t.denied:t.fail);
  }finally{setPaging(false);}
 };
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,!busy);
 useEffect(()=>{setWhy("");setMother("");setRef("");setNote("");},[patientId]);
 const save=async()=>{
  if(busy)return;
  if(!(REASONS as readonly string[]).includes(why)||(ref&&!evidence.test(ref))){setNote(t.invalid);return;}
  setBusy(true);setNote("");
  try{
   // One commandId per intent (patient + inputs): a retry after a lost answer replays, it never records the reason twice.
   const route="provisional-reason/"+patientId,plain={reason:why,...(why==="NEWBORN"&&uuid.test(mother)?{motherPatientId:mother}:{}),...(ref?{noteRef:ref}:{})};
   const intent=requestIntent("POST","registry/"+route,plain),commandId=clientIntents.id(intent);
   const r=await bff("registry","POST",route,{body:{commandId,...plain},idempotencyKey:commandId});
   clientIntents.settle(intent,r.status);
   if(r.ok){setNote(t.saved);await load();}else setNote(refusedMessage(t.refused,r.error,lang));
  }finally{setBusy(false);}
 };
 /** People who came as an emergency without a name before the intake put them on this list by itself. The service finds them and records each one. */
 const addNameless=async()=>{
  if(adding)return;
  setAdding(true);setAddNote("");
  try{
   const intent=requestIntent("POST","registry/provisional-worklist",{}),commandId=clientIntents.id(intent);
   const r=await bff<{recorded:number;more:boolean}>("registry","POST","provisional-worklist",{body:{commandId},idempotencyKey:commandId});
   clientIntents.settle(intent,r.status);
   if(!r.ok){setAddNote(refusedMessage(t.notAdded,r.error,lang));return;}
   setAddNote(r.data.recorded?t.added(r.data.recorded)+(r.data.more?" "+t.addedMore:""):t.addedNone);
   await load();
  }finally{setAdding(false);}
 };
 return <section aria-labelledby="pv-title"><h3 id="pv-title">{t.title}</h3><p className={styles.muted}>{t.note}</p>
  {!patientId?<p className={styles.muted}>{t.pick}</p>:<><p>{t.record} <span className={ps.mono}>{recordNumber(patientId)}</span></p><div className={styles.grid}>
   <label className={styles.field} htmlFor="pv-reason">{t.reason}<select id="pv-reason" value={why} onChange={e=>setWhy(e.target.value)}><option value="">{t.choose}</option>{REASONS.map(r=><option key={r} value={r}>{t.reasons[r]}</option>)}</select></label>
   {why==="NEWBORN"&&<PatientPicker id="pv-mother" lang={lang} label={t.mother} value={mother} onChange={setMother}/>}
   <label className={styles.field} htmlFor="pv-ref">{t.ref}<input id="pv-ref" value={ref} maxLength={200} autoComplete="off" spellCheck={false} onChange={e=>setRef(e.target.value)}/></label></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void save()}><Save className={ps.icon} size={20} aria-hidden="true"/>{t.save}</button></div></>}
  <p role="status" aria-live="polite">{note}</p>
  <h3>{t.list}</h3>
  {listNote!==t.denied&&<div className={styles.actions}><button className={act.secondary} type="button" disabled={adding} aria-describedby="pv-add-hint" onClick={()=>void addNameless()}><ListPlus className={ps.icon} size={20} aria-hidden="true"/>{t.add}</button></div>}
  {listNote!==t.denied&&<p className={styles.muted} id="pv-add-hint">{t.addHint}</p>}
  <p role="status" aria-live="polite">{addNote}</p>
  {listNote&&<StateMessage kind={listNote===t.denied?"denied":"error"} message={listNote} action={listNote===t.denied?undefined:<button className={act.secondary} type="button" onClick={()=>void load()}><RefreshCw className={ps.icon} size={20} aria-hidden="true"/>{t.refresh}</button>}/>}
  {!rows&&!listNote&&<StateMessage kind="loading" message={t.loading}/>}
  {rows&&(!rows.length?<StateMessage kind="empty" message={t.empty}/>:<><p className={styles.muted}>{t.how}</p>{total!==null&&<p className={styles.muted} aria-live="polite">{t.total(total)}</p>}<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.record}</th><th scope="col">{t.reason}</th><th scope="col">{t.mother}</th><th scope="col">{t.since}</th></tr></thead>
   <tbody>{rows.map(r=><tr key={r.patientId}><td>{names(r.patientId)}</td><td className={ps.mono}>{recordNumber(r.patientId)}</td><td>{t.reasons[r.reason]}</td><td>{r.motherPatientId?names(r.motherPatientId):"—"}</td><td>{showTime(r.recordedAt)}</td></tr>)}</tbody></table></div>
   {next&&<div className={styles.actions}><button className={act.secondary} type="button" disabled={paging} onClick={()=>void more()}><ChevronDown className={ps.icon} size={20} aria-hidden="true"/>{t.more}</button></div>}</>)}
 </section>;
}
