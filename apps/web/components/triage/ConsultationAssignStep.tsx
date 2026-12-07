"use client";
import {useCallback,useEffect,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import {BedDouble,CircleAlert,CircleCheck,FileText,MessagesSquare,RefreshCw,Send} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {csrfHeader} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {isEncounterNavigation} from "../encounters/encounter-context";
import styles from "./TriageAssessmentWorkspace.module.css";

/**
 * M03-S03 last step: send a signed assessment to a consultation point. The list is the facility queue views AWAITING_ASSIGNMENT and
 * AWAITING_PRIORITY (a missing priority never holds a patient back), less the cases already live in a point's queue. Only the priority already recorded on the case is passed on; this form never lets anyone choose one.
 */
type Row={patientId:string;caseId:string;stage:string;arrivedAt:string;emergency?:boolean;priorityCode?:string|null};
type Point={pointId:string;nameEn:string;nameFr:string;active:boolean;staff:{staffId:string;role:string;displayName:string}[]};
const TEXT={
 en:{title:"Send to a consultation point",hint:"Signed assessments not yet sent to a consultation point. The patient joins that point's doctor queue once vital signs and payment allow; an emergency joins at once.",patient:"Patient waiting",point:"Consultation point",none:"Select",send:"Send to consultation point",
  empty:"No signed assessment is waiting for a consultation point.",noPoint:"No active consultation point. Ask the administrator to create one.",failed:"The list of patients or consultation points could not be loaded. This does not mean nobody is waiting.",
  emergency:"Emergency",arrived:"arrived",doctors:"Doctors",noDoctor:"No doctor is assigned to this point yet. Ask the administrator to assign one.",unranked:"No priority is recorded yet. The patient is not held back for that.",
  needPatient:"Select the patient to send.",needPoint:"Select a consultation point.",
  retry:"Try again",truncated:"The list is long; not every case is shown.",done:"Patient added to the consultation queue.",held:"Not in the queue yet: vital signs or payment are still missing. The patient joins automatically once both are done.",already:"The patient was already in that queue; it has been updated.",refused:"The patient was not added. Check the updated list and try again.",
  toHandover:"Open handover",toChart:"Open consultation chart",toBeds:"Open bed board"},
 fr:{title:"Orienter vers un point de consultation",hint:"Évaluations signées pas encore orientées. Le patient rejoint la file du médecin de ce point dès que les signes vitaux et le paiement le permettent ; une urgence la rejoint aussitôt.",patient:"Patient en attente",point:"Point de consultation",none:"Sélectionner",send:"Envoyer au point de consultation",
  empty:"Aucune évaluation signée n'attend un point de consultation.",noPoint:"Aucun point de consultation actif. Demandez à l'administrateur d'en créer un.",failed:"La liste des patients ou des points de consultation n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",
  emergency:"Urgence",arrived:"arrivé",doctors:"Médecins",noDoctor:"Aucun médecin n'est affecté à ce point. Demandez à l'administrateur d'en affecter un.",unranked:"Aucune priorité n'est encore enregistrée. Le patient n'est pas retenu pour autant.",
  needPatient:"Sélectionnez le patient à orienter.",needPoint:"Sélectionnez un point de consultation.",
  retry:"Réessayer",truncated:"La liste est longue ; tous les dossiers ne sont pas affichés.",done:"Patient ajouté à la file de consultation.",held:"Pas encore dans la file : les signes vitaux ou le paiement manquent. Le patient la rejoindra automatiquement.",already:"Le patient était déjà dans cette file ; elle a été mise à jour.",refused:"Le patient n'a pas été ajouté. Vérifiez la liste mise à jour et réessayez.",
  toHandover:"Ouvrir la transmission",toChart:"Ouvrir le dossier consultation",toBeds:"Ouvrir le tableau des lits"}
} as const;
const get=(url:string)=>fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
const BASE="/api/clinical/triage/consultation";

export function ConsultationAssignStep({lang,refreshKey}:{lang:"en"|"fr";refreshKey:number}){
 const t=TEXT[lang];
 const [rows,setRows]=useState<Row[]>([]),[points,setPoints]=useState<Point[]>([]),[state,setState]=useState<"loading"|"ready"|"failed"|"hidden">("loading"),[truncated,setTruncated]=useState(false);
 const [caseId,setCaseId]=useState(""),[pointId,setPointId]=useState(""),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useState<""|"done"|"already"|"held"|"refused">("");
 const [lastSent,setLastSent]=useState<{patientId:string;caseId:string}|null>(null);
 const sending=useRef(false);
 const [missing,setMissing]=useState(false);

 const load=useCallback(async()=>{
  try{
   const [q,u,p]=await Promise.all([get("/api/clinical/triage/facility-queue?view=AWAITING_ASSIGNMENT"),get("/api/clinical/triage/facility-queue?view=AWAITING_PRIORITY"),get(BASE+"/points")]);
   // A role without access to either read is not offered this step.
   if([q.status,u.status,p.status].some(s=>s===401||s===403||s===404)){setState("hidden");return;}
   const v=q.status===200?await q.json() as {items?:Row[];truncated?:boolean}:null;
   const x=u.status===200?await u.json() as {items?:Row[];truncated?:boolean}:null;
   const w=p.status===200?await p.json() as {points?:Point[]}:null;
   if(!v||!Array.isArray(v.items)||!x||!Array.isArray(x.items)||!w||!Array.isArray(w.points)){setState("failed");return;}
   const active=w.points.filter(y=>y.active);
   // Cases already waiting at a point are left out. If a point's queue cannot be read its cases stay listed; sending again never duplicates.
   const queued=new Set<string>();
   await Promise.all(active.map(async y=>{try{const r=await get(BASE+"/queue?pointId="+y.pointId);if(r.status!==200)return;for(const e of (await r.json() as {entries?:{triageCaseId?:string|null}[]}).entries??[])if(e.triageCaseId)queued.add(e.triageCaseId);}catch{/* stays listed */}}));
   setRows([...v.items,...x.items].filter(r=>!queued.has(r.caseId)));setTruncated(v.truncated===true||x.truncated===true);setPoints(active);setState("ready");
  }catch{setState("failed");}
 },[]);
 useEffect(()=>{void load();},[load,refreshKey]);
 useAutoRefresh(load,state!=="hidden");
 const who=usePatientIdentities(rows.map(r=>r.patientId));
 const row=rows.find(r=>r.caseId===caseId)??null;
 const point=points.find(p=>p.pointId===pointId)??null;
 const doctors=point?.staff.filter(s=>s.role==="DOCTOR").map(s=>s.displayName)??[];

 async function submit(e:React.FormEvent){
  e.preventDefault();
  if(sending.current)return;
  if(!row||!point){setMissing(true);return;}
  setMissing(false);
  sending.current=true;setBusy(true);setNotice("");
  try{
   const r=await fetch(BASE+"/queue",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",
    body:JSON.stringify({patientId:row.patientId,pointId:point.pointId,source:"TRIAGE",triageCaseId:row.caseId,emergency:row.emergency===true,...(row.priorityCode?{priorityCode:row.priorityCode}:{})})});
   if(r.status===200||r.status===201||r.status===202){
    setLastSent({patientId:row.patientId,caseId:row.caseId});
    setNotice(r.status===202?"held":r.status===201?"done":"already");
    setCaseId("");setPointId("");
   }
   else setNotice("refused");
   await load();
  }catch{setNotice("refused");}
  finally{sending.current=false;setBusy(false);}
 }

 const handoffClick=(patientId:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(patientId);};

 if(state==="hidden"||state==="loading")return null;
 return <form className={styles.card} onSubmit={e=>void submit(e)} noValidate aria-label={t.title}>
  <h2><Send aria-hidden="true"/>{t.title}</h2><p className={styles.hint}>{t.hint}</p>
  {state==="failed"?<StateMessage kind="error" message={t.failed} action={<button type="button" className={styles.secondary} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>:
   rows.length===0?<StateMessage kind="empty" message={t.empty}/>:
   points.length===0?<StateMessage kind="unavailable" message={t.noPoint}/>:
   <><div className={styles.grid}>
     <div className={styles.field}><label htmlFor="m03-s03-waiting">{t.patient}</label>
      <select id="m03-s03-waiting" value={caseId} aria-invalid={missing&&!row?true:undefined} onChange={e=>{setCaseId(e.target.value);setNotice("");}}><option value="">{t.none}</option>
       {rows.map(r=><option key={r.caseId} value={r.caseId}>{(r.emergency?t.emergency+" · ":"")+patientLabel(who[r.patientId],lang)+" · "+t.arrived+" "+showTime(r.arrivedAt)}</option>)}</select>
      {missing&&!row&&<span className={styles.error} role="alert">{t.needPatient}</span>}</div>
     <div className={styles.field}><label htmlFor="m03-s03-point">{t.point}</label>
      <select id="m03-s03-point" value={pointId} aria-invalid={missing&&!point?true:undefined} onChange={e=>{setPointId(e.target.value);setNotice("");}}><option value="">{t.none}</option>
       {points.map(p=><option key={p.pointId} value={p.pointId}>{lang==="fr"?p.nameFr:p.nameEn}</option>)}</select>
      {point&&doctors.length>0&&<span className={styles.hint}>{t.doctors}: {doctors.join(", ")}</span>}
      {missing&&!point&&<span className={styles.error} role="alert">{t.needPoint}</span>}</div>
    </div>
    {point&&doctors.length===0&&<p className={styles.note} role="note"><CircleAlert aria-hidden="true"/>{t.noDoctor}</p>}
    {row&&!row.priorityCode&&<p className={styles.hint} role="note">{t.unranked}</p>}
    {truncated&&<p className={styles.hint} role="note">{t.truncated}</p>}
    <div className={styles.actions}><button type="submit" className={styles.secondary} disabled={busy}><Send aria-hidden="true"/>{t.send}</button></div></>}
  <div aria-live="polite">{notice&&<p className={notice==="refused"?styles.alert:styles.ok} role={notice==="refused"?"alert":"status"}>{notice==="refused"?<CircleAlert aria-hidden="true"/>:<CircleCheck aria-hidden="true"/>}{t[notice]}</p>}</div>
  {lastSent&&notice&&notice!=="refused"&&(
   <nav className={styles.handoffBar} aria-label={t.title}>
    <Link className={styles.handoffLink} href={`${screenPath("M03-S05")}?${new URLSearchParams({patient:lastSent.patientId,case:lastSent.caseId}).toString()}`} onClick={handoffClick(lastSent.patientId)}><MessagesSquare aria-hidden="true"/>{t.toHandover}</Link>
    <Link className={styles.handoffLink} href={`${screenPath("M05-S01")}?${new URLSearchParams({patientId:lastSent.patientId}).toString()}`} onClick={handoffClick(lastSent.patientId)}><FileText aria-hidden="true"/>{t.toChart}</Link>
    <Link className={styles.handoffLink} href={`${screenPath("M04-S04")}?${new URLSearchParams({patientId:lastSent.patientId}).toString()}`} onClick={handoffClick(lastSent.patientId)}><BedDouble aria-hidden="true"/>{t.toBeds}</Link>
   </nav>
  )}
 </form>;
}
export default ConsultationAssignStep;
