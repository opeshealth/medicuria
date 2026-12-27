"use client";
/** Delivery settings of M37: the jobs that receive an urgent alert. The list always has at least one job, so an urgent alert has a receiver. */
import {refusedMessage} from "../../lib/clinical/server-message";
import {readJobs,type StaffJob} from "../../lib/identity-and-access/staff-accounts";
import {useCallback,useEffect,useState} from "react";
import {Save} from "lucide-react";
import styles from "../../app/workforce/referrals/referrals.module.css";
import v24 from "./notification-actions.module.css";
import {CheckField,CriticalAlert,CriticalAlerts} from "../dashboards/kit";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import type {NotificationApi} from "./NotificationWorkbench";
type Receivers={jobs:string[];holders:{job:string;count:number}[];revision:number};
const PATH="connectors/M37/settings/urgent-alert-receivers";
/** Names of the two installed jobs, for a viewer who may not read the hospital's list of jobs. */
const KNOWN:Record<string,readonly [string,string]>={JOB_HOSPITAL_DIRECTOR:["Hospital director","Directeur de l’hôpital"],JOB_IT_ADMINISTRATOR:["IT administrator (hospital administrator)","Administrateur informatique (administrateur de l’hôpital)"]};
const dict={
 en:{heading:"Who in management receives urgent alerts",note:"Everybody who holds one of these jobs receives a copy of every urgent clinical alert, on duty or not. The care team keeps its own alert, and the copy names no patient.",
  legend:"Jobs that receive urgent alerts",people:(n:number)=>n===1?"1 person":n+" people",none:"Nobody holds these jobs",noneDetail:"No urgent alert reaches management until one of these jobs is given to a person on Staff accounts.",
  one:"Choose at least one job.",many:"Choose at most 10 jobs.",save:"Save receivers",ok:"The receivers are saved.",refused:"Action refused: "},
 fr:{heading:"Qui, à la direction, reçoit les alertes urgentes",note:"Toute personne qui occupe l’un de ces postes reçoit une copie de chaque alerte clinique urgente, de garde ou non. L’équipe soignante garde sa propre alerte et la copie ne nomme aucun patient.",
  legend:"Postes qui reçoivent les alertes urgentes",people:(n:number)=>n===1?"1 personne":n+" personnes",none:"Personne n’occupe ces postes",noneDetail:"Aucune alerte urgente ne parvient à la direction tant que l’un de ces postes n’est pas attribué dans Comptes du personnel.",
  one:"Choisissez au moins un poste.",many:"Choisissez 10 postes au plus.",save:"Enregistrer les destinataires",ok:"Les destinataires sont enregistrés.",refused:"Action refusée : "}
} as const;
/**
 * M37-S03: the hospital setting m37.urgentAlertJobs (V1323). It shares the revision of the delivery settings row, like CriticalNoteRule.
 * The order of the list is kept: a job added here goes after the ones already chosen.
 */
export function UrgentAlertReceivers({api,lang,revision,onRevision}:{api:NotificationApi;lang:"en"|"fr";revision:number;onRevision:(revision:number)=>void}){
 const t=dict[lang],[data,setData]=useState<Receivers|null>(null),[jobs,setJobs]=useState<string[]>([]),[all,setAll]=useState<StaffJob[]>([]);
 const [failed,setFailed]=useState<ReadFailure|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{const r=await api<Receivers>("GET",PATH);if(r.ok){setData(r.data);setJobs(r.data.jobs);setFailed(null);}else{setData(null);setFailed({status:r.status,code:r.error});}},[api]);
 useEffect(()=>{void load();},[load]);
 // The hospital's own list of jobs. A viewer who may not read it still sees and can remove the jobs already chosen.
 useEffect(()=>{let on=true;void readJobs().then(r=>{if(on&&r.ok)setAll(r.data.jobs);});return()=>{on=false;};},[]);
 if(!data)return failed?<div className={styles.panel}><h2>{t.heading}</h2><UnreadList failure={failed}/></div>:null;
 const name=(code:string)=>{const j=all.find(x=>x.code===code);return j?(lang==="fr"?j.name_fr:j.name_en):KNOWN[code]?.[lang==="fr"?1:0]??code;};
 const codes=[...new Set([...data.jobs,...Object.keys(KNOWN),...all.map(j=>j.code)])];
 const nobody=data.holders.every(h=>h.count===0);
 const save=async()=>{if(busy)return;
  if(!jobs.length||jobs.length>10){setNotice(jobs.length?t.many:t.one);return;}
  setBusy(true);setNotice("");
  try{const r=await api<{revision:number}>("PUT",PATH,{jobs,expectedRevision:revision});setNotice(r.ok?t.ok:refusedMessage(t.refused,r.error,lang));if(r.ok){onRevision(r.data.revision);await load();}}finally{setBusy(false);}};
 return <div className={styles.panel}><h2>{t.heading}</h2><p>{t.note}</p>
  {nobody&&<CriticalAlerts label={t.none}><CriticalAlert title={t.none} detail={t.noneDetail}/></CriticalAlerts>}
  <fieldset className="form-stack"><legend>{t.legend}</legend>{codes.map(code=>{const held=data.holders.find(h=>h.job===code);
   return <CheckField key={code} id={"cfg-urgent-"+code} lang={lang} label={name(code)+(held?" ("+t.people(held.count)+")":"")} checked={jobs.includes(code)}
    onChange={(on:boolean)=>{setNotice("");setJobs(list=>on?[...list,code]:list.filter(x=>x!==code));}}/>;})}</fieldset>
  <div className={styles.actions}><button type="button" className={v24.primary} disabled={busy} onClick={()=>void save()}><Save className="icon-md" aria-hidden="true"/>{t.save}</button></div>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div></div>;
}
