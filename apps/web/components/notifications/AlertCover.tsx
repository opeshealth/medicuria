"use client";
/**
 * M37-S03: who answers an urgent clinical alert (V1333). For each alert role the jobs that answer it, how many people hold them, and the first moment of the
 * next 24 hours that the rota published by HR leaves without any of them; then the jobs told when nobody has answered in time. It shares the revision of
 * the delivery settings row, like UrgentAlertReceivers.
 */
import {Fragment,useCallback,useEffect,useState} from "react";
import {Save} from "lucide-react";
import {refusedMessage} from "../../lib/clinical/server-message";
import {readJobs,type StaffJob} from "../../lib/identity-and-access/staff-accounts";
import {ANNOUNCEMENT_GROUPS} from "../../lib/announcement-groups";
import {showTime} from "../../lib/facility-profile";
import styles from "../../app/workforce/referrals/referrals.module.css";
import v24 from "./notification-actions.module.css";
import {CheckField,CriticalAlert,CriticalAlerts} from "../dashboards/kit";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import type {NotificationApi} from "./NotificationWorkbench";
type Cover={roles:{role:string;jobs:string[];holders:number;gapFrom:string|null}[];escalationJobs:string[];escalationHolders:number;rotaRead:boolean;revision:number;
 /** Who receives ordinary messages. Nobody waits on duty for these, so an empty one is no alarm. An older service does not send them. */
 otherRoles?:{role:string;jobs:string[];holders:number}[]};
const PATH="connectors/M37/settings/alert-cover",SECOND="";
const ROLES:Record<string,readonly [string,string]>={DOCTOR:["Doctor on duty","Médecin de garde"],EMERGENCY_NURSE:["Emergency nurse","Infirmier des urgences"],M06_ON_DUTY_TEAM:["Team for critical vital signs","Équipe pour les constantes critiques"],
 PATIENT_PORTAL_DESK:["Messages from patients","Messages des patients"],CRITICAL_LIMIT_REVIEWER:["Review of critical limits","Revue des seuils critiques"],
 IMAGING_PRICE_REVIEWER:["Price requests from imaging","Demandes de prix de l’imagerie"],TRANSPORT_TEAM:["Emergency ambulance requests","Demandes d’ambulance en urgence"],
 STAFF_EMERGENCY_TEAM:["Announcements: Emergency team","Annonces : Équipe des urgences"]};
/** STAFF_ and the code of a group: the announcements of that group. */
const nameOf=(role:string,i:0|1)=>{
 if(ROLES[role])return ROLES[role][i];
 if(!role.startsWith("STAFF_"))return role;
 const code=role.slice(6);
 return ["Announcements: ","Annonces : "][i]+(ANNOUNCEMENT_GROUPS[code]?.[i]??code.replaceAll("_"," ").toLowerCase());
};
const dict={
 en:{heading:"Who answers urgent alerts",note:"An alert reaches the people of these jobs who are on the rota HR has published. When the rota names nobody, everybody who holds the job is told.",
  second:"When nobody answers in time, also tell",people:(n:number)=>n===1?"1 person":n+" people",nobody:"Nobody holds these jobs",nobodyDetail:(r:string)=>r+": no alert reaches anybody until one of these jobs is given to a person on Staff accounts.",
  gap:"Nobody on duty",gapDetail:(r:string,at:string)=>r+": the published rota has nobody from "+at+". Complete the rota.",unread:"The rota HR publishes could not be read, so the next 24 hours are not checked. Everybody who holds the job is told.",
  other:"Who receives other messages",need:"Choose between 1 and 10 jobs for each alert.",save:"Save who answers",ok:"Saved.",refused:"Action refused: "},
 fr:{heading:"Qui répond aux alertes urgentes",note:"Une alerte parvient aux personnes de ces postes qui figurent au planning publié par les RH. Quand le planning ne nomme personne, tous les titulaires du poste sont prévenus.",
  second:"Quand personne ne répond à temps, prévenir aussi",people:(n:number)=>n===1?"1 personne":n+" personnes",nobody:"Personne n’occupe ces postes",nobodyDetail:(r:string)=>r+" : aucune alerte ne parvient à quelqu’un tant que l’un de ces postes n’est pas attribué dans Comptes du personnel.",
  gap:"Personne de garde",gapDetail:(r:string,at:string)=>r+" : le planning publié n’a personne à partir de "+at+". Complétez le planning.",unread:"Le planning publié par les RH n’a pas pu être lu : les prochaines 24 heures ne sont pas vérifiées. Tous les titulaires du poste sont prévenus.",
  other:"Qui reçoit les autres messages",need:"Choisissez entre 1 et 10 postes pour chaque alerte.",save:"Enregistrer qui répond",ok:"Enregistré.",refused:"Action refusée : "}
} as const;
/**
 * Which jobs receive each kind of alert, and which are told when nobody answers. It shares the revision of the delivery settings, so the new revision
 * goes back to the screen.
 */
export function AlertCover({api,lang,revision,onRevision}:{api:NotificationApi;lang:"en"|"fr";revision:number;onRevision:(revision:number)=>void}){
 const t=dict[lang],i=lang==="fr"?1:0,[data,setData]=useState<Cover|null>(null),[chosen,setChosen]=useState<Record<string,string[]>>({}),[all,setAll]=useState<StaffJob[]>([]);
 const [failed,setFailed]=useState<ReadFailure|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{const r=await api<Cover>("GET",PATH);
  if(r.ok){setData(r.data);setChosen({...Object.fromEntries(r.data.roles.map(x=>[x.role,x.jobs])),...Object.fromEntries((r.data.otherRoles??[]).map(x=>[x.role,x.jobs])),[SECOND]:r.data.escalationJobs});setFailed(null);}else{setData(null);setFailed({status:r.status,code:r.error});}},[api]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{let on=true;void readJobs().then(r=>{if(on&&r.ok)setAll(r.data.jobs);});return()=>{on=false;};},[]);
 if(!data)return failed?<div className={styles.panel}><h2>{t.heading}</h2><UnreadList failure={failed}/></div>:null;
 const jobName=(code:string)=>{const j=all.find(x=>x.code===code);return j?(lang==="fr"?j.name_fr:j.name_en):code;},roleName=(role:string)=>nameOf(role,i);
 const groups=[...data.roles.map(r=>({key:r.role,title:roleName(r.role),holders:r.holders})),{key:SECOND,title:t.second,holders:data.escalationHolders}];
 const others=(data.otherRoles??[]).map(r=>({key:r.role,title:roleName(r.role),holders:r.holders}));
 /** Other messages are sent only when their jobs changed: the service keeps what is left out, and a group without jobs stops nobody from saving. */
 const untouched=new Set((data.otherRoles??[]).filter(r=>[...r.jobs].sort().join()===[...(chosen[r.role]??[])].sort().join()).map(r=>r.role));
 const save=async()=>{if(busy)return;
  const sent=Object.fromEntries(Object.entries(chosen).filter(([role])=>!untouched.has(role)));
  if(Object.values(sent).some(l=>!l.length||l.length>10)){setNotice(t.need);return;}
  const {[SECOND]:escalationJobs,...roles}=sent;setBusy(true);setNotice("");
  try{const r=await api<{revision:number}>("PUT",PATH,{roles,escalationJobs,expectedRevision:revision});setNotice(r.ok?t.ok:refusedMessage(t.refused,r.error,lang));if(r.ok){onRevision(r.data.revision);await load();}}finally{setBusy(false);}};
 const empty=groups.filter(g=>g.holders===0),gaps=data.roles.filter(r=>r.gapFrom&&r.holders>0);
 return <div className={styles.panel}><h2>{t.heading}</h2><p>{t.note}</p>
  {(empty.length>0||gaps.length>0)&&<CriticalAlerts label={t.heading}>
   {empty.map(g=><CriticalAlert key={"e"+g.key} title={t.nobody} detail={t.nobodyDetail(g.title)}/>)}
   {gaps.map(r=><CriticalAlert key={"g"+r.role} title={t.gap} detail={t.gapDetail(roleName(r.role),showTime(r.gapFrom!))}/>)}</CriticalAlerts>}
  {!data.rotaRead&&<p className={styles.notice} role="status">{t.unread}</p>}
  {[...groups,...others].map((g,n)=>{const jobs=chosen[g.key]??[];return <Fragment key={g.key}>{n===groups.length&&<h3>{t.other}</h3>}<fieldset className="form-stack"><legend>{g.title+" ("+t.people(g.holders)+")"}</legend>
   {[...new Set([...jobs,...all.map(j=>j.code)])].map(code=><CheckField key={code} id={"cfg-cover-"+(g.key||"second")+"-"+code} lang={lang} label={jobName(code)} checked={jobs.includes(code)}
    onChange={(on:boolean)=>{setNotice("");setChosen(c=>({...c,[g.key]:on?[...jobs,code]:jobs.filter(x=>x!==code)}));}}/>)}</fieldset></Fragment>;})}
  <div className={styles.actions}><button type="button" className={v24.primary} disabled={busy} onClick={()=>void save()}><Save className="icon-md" aria-hidden="true"/>{t.save}</button></div>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div></div>;
}
