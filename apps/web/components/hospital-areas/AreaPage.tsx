"use client";
import Link from "next/link";
import {ArrowLeft,BedDouble,BriefcaseMedical,ExternalLink,FolderOpen,ListOrdered} from "lucide-react";
import {useCallback,useEffect,useState,type ReactNode} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {call as hrCall} from "../../lib/hr/client";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {areaName,codeFromSlug,kindLabel,onDutyNow,rostersCovering,type Area,type DutyShift} from "../../lib/hospital-areas/areas.mjs";
import {Badge,StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {getJson,refused,useHospitalAreas} from "./data";
import {wardPath} from "../../lib/beds/ward-slug.mjs";
import {KIND_ICONS,TEXT,type Lang,type Text} from "./text";
import styles from "./hospital-areas.module.css";

type Phase<T>={phase:"loading"}|{phase:"denied"}|{phase:"failed"}|{phase:"ready";data:T};
const href=(id:string)=>{try{return screenPath(id);}catch{return null;}};

function Block({title,icon:Icon,link,children}:{title:string;icon:typeof BedDouble;link?:{href:string|null;label:string};children:ReactNode}){
 return <section className={styles.block} aria-label={title}>
  <div className={styles.blockHead}><h2><Icon aria-hidden="true"/>{title}</h2>
   {link?.href&&<Link href={link.href}>{link.label}<ExternalLink aria-hidden="true"/></Link>}</div>
  {children}
 </section>;
}

type QueueEntry={entryId:string;patientId:string;pointId:string;pointNameEn:string;pointNameFr:string;state:string;emergency:boolean;queueNumber?:number|null;waitedMinutes?:number};
/** The live consultation queue of the area's points. The service refuses a point the person may not see. */
function QueueBlock({pointIds,lang,t}:{pointIds:string[];lang:Lang;t:Text}){
 const [result,setResult]=useState<Phase<QueueEntry[]>>({phase:"loading"});
 const load=useCallback(async()=>{
  const reads=await Promise.all(pointIds.map(id=>getJson<{entries?:unknown}>("/api/clinical/triage/consultation/queue?pointId="+id)));
  if(reads.every(r=>!r.ok&&refused(r.status))){setResult({phase:"denied"});return;}
  if(reads.some(r=>!r.ok&&!refused(r.status)&&r.status!==404)||reads.some(r=>r.ok&&!Array.isArray(r.data.entries))){setResult({phase:"failed"});return;}
  setResult({phase:"ready",data:reads.flatMap(r=>r.ok?r.data.entries as QueueEntry[]:[])});
 },[pointIds]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,true,30_000);
 const rows=result.phase==="ready"?result.data:[];
 const who=usePatientIdentities(rows.map(r=>r.patientId));
 const count=(state:string)=>rows.filter(r=>r.state===state).length;
 const stateLabel=(s:string)=>s==="CALLED"?t.called:s==="IN_CONSULTATION"?t.inConsultation:t.waiting;
 return <Block title={t.queue} icon={ListOrdered} link={{href:href("M03-S01"),label:t.openQueue}}>
  {result.phase==="loading"&&<StateMessage kind="loading" lang={lang} message={t.loading}/>}
  {result.phase==="denied"&&<StateMessage kind="denied" lang={lang} message={t.queueDenied}/>}
  {result.phase==="failed"&&<StateMessage kind="unavailable" lang={lang} message={t.queueFailed} onRetry={()=>{setResult({phase:"loading"});void load();}} retryLabel={t.retry}/>}
  {result.phase==="ready"&&<>
   <div className={styles.counts}><Badge tone="info">{t.waiting}: {count("WAITING")}</Badge><Badge tone="info">{t.called}: {count("CALLED")}</Badge>
    <Badge tone="good">{t.inConsultation}: {count("IN_CONSULTATION")}</Badge>{rows.some(r=>r.emergency)&&<Badge tone="urgent">{t.emergency}: {rows.filter(r=>r.emergency).length}</Badge>}</div>
   {rows.length===0?<StateMessage kind="empty" lang={lang} message={t.queueNone}/>:
    // Patients are always a list (owner rule): one row per patient, stacked as labelled rows on a phone.
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t.queue}</caption>
     <thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.point}</th><th scope="col">{t.status}</th></tr></thead>
     <tbody>{rows.map(r=><tr key={r.entryId}>
      <td data-primary="" data-label={t.patient}>{r.queueNumber!=null?r.queueNumber+" · ":""}{patientLabel(who[r.patientId],lang)}</td>
      <td data-label={t.point}>{lang==="fr"?r.pointNameFr:r.pointNameEn}</td>
      <td data-label={t.status}>{r.emergency&&<><Badge tone="urgent">{t.emergency}</Badge> </>}<Badge tone={r.state==="WAITING"?"info":"good"}>{stateLabel(r.state)}</Badge></td>
     </tr>)}</tbody></table></div>}
  </>}
 </Block>;
}

type WardRow={wardId:string;name:string;ward:string;occupied:number;free:number};
type BedRow={wardId:string;bed:string;patientId:string};
/** Patients in a bed of the area's wards, now. The beds service decides who may read a ward. */
function InpatientBlock({wardIds,lang,t}:{wardIds:string[];lang:Lang;t:Text}){
 const [result,setResult]=useState<Phase<{wards:WardRow[];beds:BedRow[]}>>({phase:"loading"});
 const load=useCallback(async()=>{
  const [occupancy,...boards]=await Promise.all([getJson<{wards?:unknown}>("/api/beds/proxy/occupancy"),
   ...wardIds.map(id=>getJson<{beds?:unknown}>("/api/beds/proxy/board/"+id))]);
  if(!occupancy.ok&&refused(occupancy.status)||boards.every(b=>!b.ok&&refused(b.status))){setResult({phase:"denied"});return;}
  if(!occupancy.ok||!Array.isArray(occupancy.data.wards)||boards.some(b=>!b.ok&&!refused(b.status)&&b.status!==404)||boards.some(b=>b.ok&&!Array.isArray(b.data.beds))){setResult({phase:"failed"});return;}
  const wards=(occupancy.data.wards as WardRow[]).filter(w=>wardIds.includes(String(w.wardId).toLowerCase()));
  const beds=boards.flatMap((b,i)=>b.ok?(b.data.beds as {bed?:unknown;patientId?:unknown}[]).filter(x=>typeof x.patientId==="string"&&x.patientId)
   .map(x=>({wardId:wardIds[i],bed:String(x.bed??""),patientId:String(x.patientId)})):[]);
  setResult({phase:"ready",data:{wards,beds}});
 },[wardIds]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,true,60_000);
 const data=result.phase==="ready"?result.data:{wards:[],beds:[]};
 const who=usePatientIdentities(data.beds.map(b=>b.patientId));
 return <Block title={t.inpatients} icon={BedDouble} link={{href:href("M04-S04"),label:t.openBoard}}>
  {result.phase==="loading"&&<StateMessage kind="loading" lang={lang} message={t.loading}/>}
  {result.phase==="denied"&&<StateMessage kind="denied" lang={lang} message={t.bedsDenied}/>}
  {result.phase==="failed"&&<StateMessage kind="unavailable" lang={lang} message={t.bedsFailed} onRetry={()=>{setResult({phase:"loading"});void load();}} retryLabel={t.retry}/>}
  {result.phase==="ready"&&<>
   <div className={styles.counts}>{wardIds.map(id=>{
    const w=data.wards.find(x=>String(x.wardId).toLowerCase()===id);
    const label=w?`${w.name||w.ward}: ${w.occupied} ${t.occupied}, ${w.free} ${t.free}`:t.wardUnknown,to=w?wardPath(w.ward):null;
    // A ward opens its own page with every bed and its state.
    return to?<Link key={id} href={to} className="button-open"><BedDouble aria-hidden="true"/>{label}</Link>:<Badge key={id} tone={w?"info":"warning"}>{label}</Badge>;
   })}</div>
   {data.beds.length===0?<StateMessage kind="empty" lang={lang} message={t.inpatientsNone}/>:
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t.inpatients}</caption>
     <thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.ward}</th><th scope="col">{t.bed}</th><th scope="col">{t.open}</th></tr></thead>
     <tbody>{data.beds.map(b=>{const w=data.wards.find(x=>String(x.wardId).toLowerCase()===b.wardId);const name=patientLabel(who[b.patientId],lang);
      return <tr key={b.wardId+b.bed+b.patientId}>
       <td data-primary="" data-label={t.patient}>{name}</td>
       <td data-label={t.ward}>{w&&wardPath(w.ward)?<Link href={wardPath(w.ward)!}>{w.name||w.ward}</Link>:w?.name||w?.ward||"—"}</td>
       <td data-time="" data-label={t.bed}>{b.bed}</td>
       <td data-action=""><PatientTaskLink screen="M04-S04" patient={b.patientId} className="button-open" aria-label={t.open+": "+name}><FolderOpen aria-hidden="true"/>{t.open}</PatientTaskLink></td>
      </tr>;})}</tbody></table></div>}
  </>}
 </Block>;
}

/** Who is on shift now in the area's HR departments, from published rosters only. The HR service decides who may read a roster. */
function DutyBlock({departmentIds,lang,t}:{departmentIds:string[];lang:Lang;t:Text}){
 const [result,setResult]=useState<Phase<DutyShift[]>>({phase:"loading"});
 const directory=useStaffDirectory();
 useFacilityProfile();
 const load=useCallback(async()=>{
  const now=Date.now();
  const lists=await Promise.all(departmentIds.map(d=>hrCall<{items?:unknown}>("GET","rosters",{query:{departmentId:d,status:"PUBLISHED",size:25}})));
  if(lists.every(l=>!l.ok&&(l.kind==="forbidden"||l.kind==="unauthorized"))){setResult({phase:"denied"});return;}
  if(lists.some(l=>!l.ok||!Array.isArray(l.data.items))){setResult({phase:"failed"});return;}
  const ids=lists.flatMap(l=>l.ok?rostersCovering(l.data.items as {id?:unknown}[],now).slice(0,3):[]);
  const rosters=await Promise.all(ids.map(id=>hrCall<{status?:unknown;shifts?:unknown}>("GET","rosters/"+id)));
  if(rosters.some(r=>!r.ok)){setResult({phase:"failed"});return;}
  setResult({phase:"ready",data:onDutyNow(rosters.flatMap(r=>r.ok?[r.data]:[]),now)});
 },[departmentIds]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,true,300_000);
 return <Block title={t.duty} icon={BriefcaseMedical} link={{href:href("M24-S03"),label:t.openRoster}}>
  {result.phase==="loading"&&<StateMessage kind="loading" lang={lang} message={t.loading}/>}
  {result.phase==="denied"&&<StateMessage kind="denied" lang={lang} message={t.dutyDenied}/>}
  {result.phase==="failed"&&<StateMessage kind="unavailable" lang={lang} message={t.dutyFailed} onRetry={()=>{setResult({phase:"loading"});void load();}} retryLabel={t.retry}/>}
  {result.phase==="ready"&&(result.data.length===0?<StateMessage kind="empty" lang={lang} message={t.dutyNone}/>:
   <ul className={styles.rows}>{result.data.map(s=>{const p=directory.find(s.staffId);
    return <li key={s.staffId}><div><strong>{p?.displayName||s.familyName||s.staffNumber}</strong>{p?.role&&<><br/><span>{p.role}</span></>}</div>
     <span>{s.templateCode&&s.templateCode+" · "}{t.until} {showTime(s.endsAt)}</span></li>;})}</ul>)}
 </Block>;
}

/** One hospital area: the patients and staff of what the administrator linked to it, read live from the owning services. */
export function AreaPage({slug}:{slug:string}){
 const [lang]=useShellLanguage();
 const l:Lang=lang==="fr"?"fr":"en",t=TEXT[l];
 const {state,reload}=useHospitalAreas();
 const code=codeFromSlug(slug);
 const area:Area|undefined=state.phase==="ready"&&code?state.areas.find(a=>a.code===code):undefined;
 const back=<Link href="/workforce/hospital-areas" className="button-secondary"><ArrowLeft aria-hidden="true"/>{t.back}</Link>;
 if(state.phase!=="ready"||!area)return <div className={styles.page}>
  <header className={styles.head}><div><h1>{t.title}</h1></div><div className={styles.toolbar}>{back}</div></header>
  {state.phase==="loading"&&<StateMessage kind="loading" lang={l} message={t.loading}/>}
  {state.phase==="failed"&&<StateMessage kind="unavailable" lang={l} message={t.failed} onRetry={reload} retryLabel={t.retry}/>}
  {state.phase==="ready"&&<StateMessage kind="empty" lang={l} message={t.notFound}/>}
 </div>;
 const Icon=KIND_ICONS[area.kind];
 const theatre=area.kind==="THEATRE"?href("M14-S01"):null;
 const nothing=!area.pointIds.length&&!area.wardIds.length&&!area.departmentIds.length;
 return <div className={styles.page}>
  <header className={styles.head}>
   <div><h1><Icon aria-hidden="true"/>{areaName(area,l)}</h1><p className={styles.lead}>{kindLabel(area.kind,l)}</p></div>
   <div className={styles.toolbar}>{theatre&&<Link href={theatre} className="button-secondary"><ExternalLink aria-hidden="true"/>{t.theatre}</Link>}{back}</div>
  </header>
  {nothing?<StateMessage kind="empty" lang={l} message={t.nothingLinked}/>:<div className={styles.sections}>
   {area.departmentIds.length>0&&<DutyBlock departmentIds={area.departmentIds} lang={l} t={t}/>}
   {area.pointIds.length>0&&<QueueBlock pointIds={area.pointIds} lang={l} t={t}/>}
   {area.wardIds.length>0&&<InpatientBlock wardIds={area.wardIds} lang={l} t={t}/>}
  </div>}
 </div>;
}
