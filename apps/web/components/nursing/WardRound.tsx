"use client";
/**
 * Ward round (owner's drawings ward.js and ward2.js, inside nurse-dashboard.html and doctor-dashboard.html): one screen shared by the nurse
 * and the doctor. The markup and ward-round.module.css copy the drawing (owner instruction 2026-12-13): head card, the bed-by-bed table,
 * then per patient the summary card (nurse), the "What are you checking?" card, the form of the chosen check and "Chart today and before".
 *
 * Where each part comes from (no clinical limit or rule is held here):
 *  - the checks of each patient, the admission reason, due times, doctor's orders and "Add a check": the stay's ward-check list
 *    (M10, GET/POST /api/v1/clinical/nursing/encounters/{id}/ward-checks through /api/nursing/proxy);
 *  - wound, drip line, falls and bedsores, "Something else": ward-check entries (POST .../ward-check-entries); the server says if worrying;
 *  - vital signs, pain, oxygen, blood sugar, fluids: the existing M06 observation commands; the hospital's reviewed alert limits and the
 *    platform NEWS2 response say whether a reading is worrying.
 * A refused or failed read is said in words inside the drawn block; it is never shown as "nothing to do".
 */
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {CloudOff,ArrowUpDown,Printer,Search,Activity,ArrowLeft,ArrowRight,Bandage,Bed,Check,CircleHelp,ClipboardPlus,Droplet,Droplets,Footprints,HeartPulse,LineChart,NotebookText,Pencil,Phone,Pill,Plus,RotateCw,Siren,Stethoscope,Syringe,TriangleAlert,Wind,X} from "lucide-react";
import type {AllergyState} from "../dashboards/kit/index";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {csrfHeader} from "../../lib/clinical-bff";
import {nursingCall} from "../../lib/nursing/client";
import {uuidV4} from "../../lib/uuid";
import {facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {facilityDay} from "../../lib/facility-format";
import {useNurseSheet} from "./NursePrintSheet";
import {NurseTransfusion} from "./NurseTransfusion";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {sendBedsideCapture,type BedsideCapture} from "../../lib/observations/bedside-capture";
import {observationSessionBoundary} from "../../lib/clinical-notes-and-diagnoses/observation-handoff";
import {MAX_ALLERGY_READS,SOURCES,allergyUrl,boardUrl,hasRows,parserFor,readPhase,validId as validRecordId,type Allergy,type Read} from "../../lib/dashboards/nurse.mjs";
import {
 ADDABLE,addWardCheck,buildCaptureDraft,checkOf,checksFor,fluidTotals,initialValues,listedChecks,newsFor,nextBed,observationEntries,ordersOf,overdue,
 readWardChecks,reasonError,reasonWords,recordWardCheckEntry,roundBeds,toCheckToday,validateCheck,worryOf,WARD_ROUND_TEXT,
 type AlertRead,type CaptureDraft,type CheckId,type NursingCall,type Plan,type ReadyPlan,type Role,type Values,type Worry,
} from "./ward-round.mjs";
import styles from "./ward-round.module.css";

type Lang="en"|"fr";
type T=Readonly<Record<string,string>>;
/** assignedAt: when the patient took this bed; the drawn "In for" adds "day n" of the stay from it. */
export type WardRoundBed={bedId:string;bed:string;room?:string|null;patientId:string|null;encounterId:string|null;assignedAt?:string|null;lastRoundAt?:string|null;lastNews2?:number|null;allergy:AllergyState};
type Saved={at:string;kind:CheckId;line:string};
type Told="idle"|"busy"|"done"|"refused"|"failed"|"unavailable";
type Shown={lines:string[];alerts:Worry|null};
type Heading="h1"|"h2";

/** The M10 ward-check calls go through the same-origin nursing proxy (CSRF header on POST, no scope sent). */
const call:NursingCall=(method,route,body)=>nursingCall(method,route,body);
/** Icons of the drawing (tabler) as their Lucide equivalents, one stroke width. */
const ICON:Record<CheckId,typeof HeartPulse>={vitals:HeartPulse,pain:Activity,oxygen:Wind,glucose:Droplets,fluids:Droplet,wound:Bandage,drip:Syringe,falls:Footprints,incident:NotebookText,review:Stethoscope};
const REFUSED=[400,401,403,404,409,422];
const read=async(url:string)=>{try{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});return r.status===200?await r.json():null;}catch{return null;}};
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");

/** The allergy line, from the board's own allergy read. A read that failed or was not made is "unverified", never "none". */
export function allergyStateOf(a:Read<Allergy>|undefined):AllergyState{
 if(!a||a.phase!=="ready"||!a.rows?.[0])return {status:"unknown"};
 const x=a.rows[0];
 if(x.state==="HAS_ALLERGIES")return {status:"present",summary:x.substances.slice(0,4).join(", ")||"—"};
 return x.state==="NO_KNOWN_ALLERGIES"?{status:"none"}:{status:"unknown"};
}

/** The drawing's head card: icon tile, title and the line under it, actions on the right. */
function Head({as:H,id,title,sub,children,focus}:{as:Heading;id:string;title:string;sub:string;children?:ReactNode;focus?:boolean}){
 const ref=useRef<HTMLHeadingElement|null>(null);
 useEffect(()=>{if(focus)ref.current?.focus();},[focus]);
 return <div className={styles.head}>
  <span className={styles.tile} aria-hidden="true"><Bed/></span>
  <div className={styles.titleBox}><H id={id} ref={ref} tabIndex={focus?-1:undefined} className={styles.title}>{title}</H><div className={styles.sub}>{sub}</div></div>
  {children?<div className={styles.headActions}>{children}</div>:null}
 </div>;
}

/** The stay's check lists, read once per occupied bed (four at a time). */
function usePlans(list:{encounterId:string}[]){
 const [plans,setPlans]=useState<Map<string,Plan>>(new Map());
 const ids=list.map(b=>b.encounterId).join(",");
 useEffect(()=>{
  let live=true;const queue=ids?ids.split(","):[];
  const worker=async()=>{for(let e=queue.shift();e;e=queue.shift()){const p=await readWardChecks(call,e);if(!live)return;const id=e;setPlans(m=>new Map(m).set(id,p));}};
  void Promise.all(Array.from({length:Math.min(4,queue.length)},worker));
  return()=>{live=false;};
 },[ids]);
 const set=useCallback((encounterId:string,p:Plan)=>setPlans(m=>new Map(m).set(encounterId,p)),[]);
 return [plans,set] as const;
}

/** The round for one ward. beds come from the ward board the caller already reads (nurse home) or from WardRoundScreen. head: the list's head card (screen only). */
export function WardRound({lang,role="nurse",wardLabel,beds,nameOf:givenNameOf,initialPatient,onRecorded,head,heading="h2"}:{
 lang:Lang;role?:Role;wardLabel?:string;beds:WardRoundBed[];nameOf?:(id:string|null|undefined)=>string;initialPatient?:string|null;onRecorded?:()=>void;head?:ReactNode;heading?:Heading;
}){
 const t=WARD_ROUND_TEXT[lang] as T;
 const list=useMemo(()=>roundBeds(beds),[beds]);
 const ownNames=usePatientNames(givenNameOf?[]:list.map(b=>b.patientId));
 const nameOf=givenNameOf??ownNames;
 const [plans,setPlan]=usePlans(list);
 const roundSheet=useNurseSheet(lang);
 const [open,setOpen]=useState<string|null>(null);
 const opened=useRef(false);
 useEffect(()=>{if(!opened.current&&initialPatient&&list.some(b=>b.patientId===initialPatient)){opened.current=true;setOpen(initialPatient);}},[initialPatient,list]);
 const bed=list.find(b=>b.patientId===open)??null;
 // Drawn list tools (FINAL-nurse.html ward round): "Search this list" with "{n} of {t}", and every column header sorts.
 const [query,setQuery]=useState("");
 const [sort,setSort]=useState<{key:SortKey;dir:1|-1}>({key:"bed",dir:1});
 // "day n": the calendar day of the stay in this bed, in the hospital's time zone (day 1 is the day the bed was taken).
 const zone=useFacilityProfile().timeZone;
 const dayOf=(at:string|null|undefined):number|null=>{const from=at?facilityDay(at,zone):"",to=facilityToday();if(!from||!to)return null;const n=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;return n>=1?n:null;};
 const shown=useMemo(()=>{
  const q=query.trim().toLocaleLowerCase(),reason=(b:{encounterId:string})=>{const p=plans.get(b.encounterId);return p&&p.phase==="ready"?p.admissionReason??"":"";};
  const due=(b:{encounterId:string})=>{const p=plans.get(b.encounterId);return p&&p.phase==="ready"?toCheckToday(p).length:-1;};
  const key=(b:typeof list[number]):string|number=>sort.key==="patient"?nameOf(b.patientId):sort.key==="inFor"?reason(b):sort.key==="toCheck"?due(b):sort.key==="last"?(b.lastRoundAt??""):b.bed;
  return list.filter(b=>!q||[b.bed,nameOf(b.patientId),reason(b)].some(s=>s.toLocaleLowerCase().includes(q)))
   .sort((x,y)=>{const a=key(x),b=key(y);return (typeof a==="number"&&typeof b==="number"?a-b:String(a).localeCompare(String(b),lang,{numeric:true}))*sort.dir;});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[list,plans,query,sort,lang]);
 const where=(b:{bed:string})=>(wardLabel?wardLabel+" · ":"")+t.bed+" "+b.bed;
 if(bed)return <Bedside key={bed.patientId+":"+bed.encounterId} lang={lang} role={role} t={t} bed={bed} where={where(bed)} nameOf={nameOf} heading={heading}
  plan={plans.get(bed.encounterId)??null} setPlan={p=>setPlan(bed.encounterId,p)}
  next={nextBed(list,bed.patientId)} onBack={()=>setOpen(null)} onNext={id=>{setOpen(id);if(typeof window!=="undefined")window.scrollTo(0,0);}} onRecorded={onRecorded}/>;
 return <section className={styles.root} aria-labelledby={head?"ward-round-title":undefined} aria-label={head?undefined:t.title} data-ward-round="list">
  {head}
  <div className={styles.card}>
   {!list.length?<p className={styles.empty}>{t.noBeds}</p>
   :<>
    <div className={styles.bar}>
     <label className={styles.search}><Search aria-hidden="true"/><input type="search" aria-label={t.searchList} placeholder={t.searchList} value={query} onChange={e=>setQuery(e.target.value)} autoComplete="off"/></label>
     <span className={styles.count} role="status">{fill(t.shownOf,{n:shown.length,t:list.length})}</span>
    </div>
    <table className={cx("list-rows",styles.roundList)} aria-label={t.title}>
    <thead><tr>
     {([["bed",t.wardAndBed],["patient",t.patient],["inFor",t.inFor],["toCheck",t.toCheck],["last",t.lastEntry]] as [SortKey,string][]).map(([k,label])=>
      <th scope="col" key={k} aria-sort={sort.key===k?(sort.dir===1?"ascending":"descending"):undefined}><button type="button" className={styles.sortBtn} onClick={()=>setSort(s=>({key:k,dir:s.key===k?-s.dir as 1|-1:1}))}>{label}<ArrowUpDown aria-hidden="true"/></button></th>)}
     <th scope="col">{t.action}</th>
    </tr></thead>
    <tbody>{shown.map(b=>{const p=plans.get(b.encounterId);return <tr key={b.bedId} data-ward-round-bed={b.bed}>
     <td data-label={t.wardAndBed}><b className={styles.n}>{where(b)}</b></td>
     <td data-label={t.patient}><b className={styles.n}>{nameOf(b.patientId)}</b></td>
     <td data-label={t.inFor}>{!p?"…":p.phase==="ready"?(p.admissionReason?p.admissionReason+(dayOf(b.assignedAt)?" · "+fill(t.dayN,{n:String(dayOf(b.assignedAt))}):""):<span className={styles.g}>{t.notListed}</span>):<span className={styles.g}>{t.planUnread}</span>}</td>
     <td data-label={t.toCheck}>{!p?"…":p.phase!=="ready"?<span className={styles.g}>{t.planUnread}</span>
      :(()=>{const due=toCheckToday(p);return due.length?due.map((c,i)=>{const late=overdue(c.dueAt);return <span key={c.kind}>{i?" ":""}<span className={cx(styles.pill,styles.warn)}>{t["check_"+c.kind]+(c.dueAt?" · "+showTime(c.dueAt)+(late?" "+t.overdue:""):"")}</span></span>;})
       :<span className={cx(styles.pill,styles.ok)}>{t.nothingListed}</span>;})()}</td>
     <td data-label={t.lastEntry}>{b.lastRoundAt?showTime(b.lastRoundAt):t.nothingYet}</td>
     <td data-label={t.action}><button type="button" className={cx(styles.sm,styles.p)} onClick={()=>setOpen(b.patientId)} aria-label={t.seePatient+": "+nameOf(b.patientId)+", "+where(b)}><Bed aria-hidden="true"/>{t.seePatient}</button></td>
    </tr>;})}</tbody>
   </table>
   {!shown.length&&<p className={styles.empty}>{t.noMatch}</p>}
   </>}
  </div>
  {list.length>0&&<>
   {/* Drawn "Print round sheet": printed on the universal letterhead from the round just read (NursePrintSheet). */}
   <div className={styles.printRow}><button type="button" className={cx("button-secondary",styles.printBtn)} onClick={()=>roundSheet.print(t.title)} data-ward-round-print=""><Printer aria-hidden="true"/>{t.printSheet}</button></div>
   {roundSheet.sheet(t.title,<table><thead><tr><th scope="col">{t.wardAndBed}</th><th scope="col">{t.patient}</th><th scope="col">{t.inFor}</th><th scope="col">{t.toCheck}</th><th scope="col">{t.lastEntry}</th></tr></thead>
    <tbody>{list.map(b=>{const p=plans.get(b.encounterId);const due=p&&p.phase==="ready"?toCheckToday(p):null;
     return <tr key={b.bedId}><td>{where(b)}</td><td>{nameOf(b.patientId)}</td>
      <td>{!p?"…":p.phase==="ready"?(p.admissionReason??"—"):<span className={styles.g}>{t.planUnread}</span>}</td>
      <td>{!p?"…":due===null?<span className={styles.g}>{t.planUnread}</span>:due.length?due.map(c=>t["check_"+c.kind]).join(", "):t.nothingListed}</td>
      <td>{b.lastRoundAt?showTime(b.lastRoundAt):t.nothingYet}</td></tr>;})}</tbody></table>)}
   <div className={styles.charts} data-ward-round-charts>
    <section className={styles.chartCard} aria-labelledby="ward-round-checks"><h2 id="ward-round-checks">{t.checksLeft}</h2><small className={styles.small}>{t.byBed}</small>
     <RoundBars rows={list.map(b=>{const p=plans.get(b.encounterId);return [nameOf(b.patientId),p&&p.phase==="ready"?toCheckToday(p).length:null] as [string,number|null];})} unread={t.planUnread}/></section>
    <section className={styles.chartCard} aria-labelledby="ward-round-score"><h2 id="ward-round-score">{t.warningScore}</h2>
     <RoundBars rows={list.map(b=>[nameOf(b.patientId),typeof b.lastNews2==="number"?b.lastNews2:null] as [string,number|null])} unread={t.nothingYet}/></section>
   </div>
  </>}
 </section>;
}

type SortKey="bed"|"patient"|"inFor"|"toCheck"|"last";
/** Drawn .cx-bar2 rows: name, a 10px track with the share of the largest value, the figure. A value that could not be read says so. */
function RoundBars({rows,unread}:{rows:[string,number|null][];unread:string}){
 const m=Math.max(1,...rows.map(r=>r[1]??0));
 return <div>{rows.map(([n,x],k)=><div className={styles.bar2} key={n+k}><span>{n}</span>
  <svg className={styles.bar2Track} aria-hidden="true" focusable="false"><rect className={styles.barFill} data-c={k%9} width={(x===null?0:Math.round(x/m*100))+"%"} height="100%"/></svg>
  <em>{x===null?<span className={styles.g}>{unread}</span>:x}</em></div>)}</div>;
}

function Bedside({lang,role,t,bed,where,nameOf,heading,plan,setPlan,next,onBack,onNext,onRecorded}:{lang:Lang;role:Role;t:T;bed:WardRoundBed&{patientId:string;encounterId:string};where:string;
 nameOf:(id:string|null|undefined)=>string;heading:Heading;plan:Plan|null;setPlan:(p:Plan)=>void;next:(WardRoundBed&{patientId:string})|null;onBack:()=>void;onNext:(id:string)=>void;onRecorded?:()=>void}){
 const pid=bed.patientId,enc=bed.encounterId;
 const [kind,setKind]=useState<CheckId|null>(null);
 const [values,setValues]=useState<Values>({});
 const [errors,setErrors]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false);
 const [formMsg,setFormMsg]=useState<string|null>(null);
 const [status,setStatus]=useState("");
 const [worry,setWorry]=useState<Shown|null>(null);
 const [unread,setUnread]=useState(false);
 const [told,setTold]=useState<Told>("idle");
 const [saved,setSaved]=useState<Saved[]>([]);
 const [adding,setAdding]=useState(false);
 const [showTx,setShowTx]=useState(false);
 const [addKind,setAddKind]=useState("");
 const [addReason,setAddReason]=useState("");
 const [addBusy,setAddBusy]=useState(false);
 const [addMsg,setAddMsg]=useState<string|null>(null);
 const obsDraft=useRef<{key:string;draft:CaptureDraft}|null>(null);
 const entryDraft=useRef<{key:string;commandId:string;recordedAt:string}|null>(null);
 const addDraft=useRef<{key:string;commandId:string}|null>(null);
 const escalateKeys=useRef<Record<string,string>>({});
 const mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{if(plan)return;let live=true;void readWardChecks(call,enc).then(p=>{if(live)setPlan(p);});return()=>{live=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[enc]);
 const ready:ReadyPlan|null=plan?.phase==="ready"?plan:null;
 const shown=checksFor(role,plan);
 const done=new Set(saved.map(s=>s.kind));
 const isDue=(k:CheckId)=>shown.due[k]!==undefined&&!done.has(k);
 const check=kind?checkOf(kind):null;
 const label=(k:string)=>t[k]??k;
 const name=nameOf(pid);

 const choose=(k:CheckId)=>{setKind(k);setValues(initialValues(k));setErrors({});setFormMsg(null);obsDraft.current=null;entryDraft.current=null;};
 const set=(id:string,v:string|boolean)=>{setValues(p=>({...p,[id]:v}));setErrors(e=>{const n={...e};delete n[id];return n;});};
 const summary=(k:CheckId,v:Values)=>{
  if(k==="fluids"){const f=fluidTotals(v);return fill(t.fluidsLine,{i:f.inMl,o:f.outMl});}
  return (checkOf(k)?.fields??[]).filter(f=>f.type==="check"?v[f.id]===true:String(v[f.id]??"").trim()!=="")
   .map(f=>label(k+"_"+f.id).replace(/ \(.*\)$/,"")+": "+(f.type==="check"?t.opt_YES:f.type==="select"?label("opt_"+v[f.id]):String(v[f.id]).trim())).join(" · ");
 };
 const recorded=(k:CheckId,v:Values,at:string)=>{
  setSaved(s=>[{at,kind:k,line:summary(k,v)},...s]);
  setKind(null);setValues({});setErrors({});setFormMsg(null);setStatus(t.saved);
  onRecorded?.();
  if(typeof window!=="undefined")window.scrollTo(0,0);
 };
 const firstError=(e:Record<string,string>)=>{
  const f=check?.fields.find(x=>e[x.id]);if(!f||!kind)return t.required;
  const l=label(kind+"_"+f.id);
  return e[f.id]==="required"||e[f.id]==="oneAmount"?fill(t.fillIn,{f:l}):e[f.id]==="dbpBelowSbp"?t.errDbp:fill(t.looksWrong,{f:l});
 };

 const saveObservation=async(k:CheckId)=>{
  const obs=observationEntries(k,values);
  if(!obs||!obs.entries.length)return;
  if(typeof navigator!=="undefined"&&!navigator.onLine){setFormMsg(t.offline);return;}
  const base=`/api/clinical/longitudinal/${encodeURIComponent(pid)}/${encodeURIComponent(enc)}`;
  const boundary=observationSessionBoundary();
  const current=()=>mounted.current&&observationSessionBoundary()===boundary;
  const key=JSON.stringify([pid,enc,k,values]);
  if(!obsDraft.current||obsDraft.current.key!==key||obsDraft.current.draft.boundary!==boundary){
   const s=await read(base+"/summary");
   if(!current())return;
   if(s?.patientId!==pid||s?.encounterId!==enc||!Number.isSafeInteger(s?.data?.revision)){setFormMsg(t.verifyFailed);return;}
   obsDraft.current={key,draft:buildCaptureDraft({entries:obs.entries,context:obs.context,revision:s.data.revision,source:"MANUAL_ENTRY:WARD_ROUND",boundary,measuredAt:new Date().toISOString(),newId:()=>uuidV4()})};
  }
  const d=obsDraft.current.draft;
  const result=await sendBedsideCapture(d as BedsideCapture,cmd=>fetch(base+"/observation-commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(cmd)}),current);
  if(!current())return;
  if(result!=="complete"){
   const refused=typeof result==="number"&&REFUSED.includes(result);
   if(refused)obsDraft.current=null;
   setFormMsg(refused?t.refused:t.uncertain);return;
  }
  // Whether the hospital's reviewed limits raised an alert for each saved value. A failed read is never "no alert".
  const alerts:AlertRead[]=await Promise.all(d.observations.map(async o=>{
   const r=await read("/api/clinical/observation-governance/alerts?observationId="+o.observationId);
   if(!r||!Array.isArray(r.items))return {observationId:o.observationId,read:"failed" as const,alert:null};
   return {observationId:o.observationId,read:"ok" as const,alert:r.items[0]??null};
  }));
  if(!mounted.current)return;
  const w=worryOf({alerts,news:k==="vitals"?newsFor(values):null});
  const lines=[...(w.critical.length?[t.worryCritical]:[]),...(w.newsResponse==="emergency"||w.newsResponse==="urgent"?[fill(t.worryNews,{n:String(w.newsTotal)})]:[])];
  setWorry(w.worrying?{lines,alerts:w}:null);setTold("idle");setUnread(w.unread);
  obsDraft.current=null;
  recorded(k,values,new Date().toISOString());
 };

 const saveEntry=async(k:CheckId)=>{
  const key=JSON.stringify([enc,k,values]);
  if(!entryDraft.current||entryDraft.current.key!==key)entryDraft.current={key,commandId:uuidV4(),recordedAt:new Date().toISOString()};
  const d=entryDraft.current;
  const r=await recordWardCheckEntry(call,enc,{commandId:d.commandId,kind:k,recordedAt:d.recordedAt,values});
  if(!mounted.current)return;
  if(!r.ok){if(r.definite)entryDraft.current=null;setFormMsg(t["fail_"+r.failure]??t.fail_unavailable);return;}
  entryDraft.current=null;
  setWorry(r.entry.worrying?{lines:r.entry.reasons.map(c=>reasonWords(c,lang)),alerts:null}:null);setTold("idle");setUnread(false);
  recorded(k,values,r.entry.recordedAt);
 };

 const save=async()=>{
  if(!kind||!check||busy||check.record==="notes")return;
  const v=validateCheck(kind,values);
  if(!v.ok){setErrors(v.errors);setFormMsg(firstError(v.errors));return;}
  setBusy(true);setFormMsg(null);setStatus("");
  try{if(check.record==="entry")await saveEntry(kind);else await saveObservation(kind);}
  catch{if(mounted.current)setFormMsg(t.uncertain);}
  finally{if(mounted.current)setBusy(false);}
 };

 const add=async()=>{
  if(addBusy)return;
  if(!ready){setAddMsg(t.addNeedsPlan);return;}
  const k=addKind as CheckId;
  if(!ADDABLE.includes(k)||reasonError(addReason)){setAddMsg(t.addChoose);return;}
  const key=JSON.stringify([enc,k,addReason.trim(),ready.version]);
  if(!addDraft.current||addDraft.current.key!==key)addDraft.current={key,commandId:uuidV4()};
  setAddBusy(true);setAddMsg(null);
  try{
   const r=await addWardCheck(call,enc,{commandId:addDraft.current.commandId,expectedVersion:ready.version,kind:k,reason:addReason});
   if(!mounted.current)return;
   if(r.ok){addDraft.current=null;setPlan(r.plan);setAdding(false);setAddKind("");setAddReason("");setStatus(t.added);choose(k);return;}
   if(r.definite)addDraft.current=null;
   setAddMsg(t["fail_"+r.failure]??t.fail_unavailable);
   if(r.failure==="conflict"||r.failure==="already"){const p=await readWardChecks(call,enc);if(mounted.current)setPlan(p);}
  }finally{if(mounted.current)setAddBusy(false);}
 };

 const tell=async()=>{
  if(!worry||told==="busy")return;
  const pending=worry.alerts?.notEscalated??[];
  if(!pending.length){setTold(worry.alerts?.critical.length?"done":"unavailable");return;}
  setTold("busy");
  let outcome:Told="done";
  for(const a of pending){
   const commandId=(escalateKeys.current[a.alertId]??=uuidV4());
   try{
    const r=await fetch(`/api/clinical/observation-governance/alerts/${encodeURIComponent(a.alertId)}/escalate`,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
     headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({commandId,version:a.version})});
    if(r.status===401||r.status===403){outcome="refused";break;}
    if(!r.ok){outcome="failed";break;}
   }catch{outcome="failed";break;}
  }
  if(mounted.current)setTold(outcome);
 };

 const H=heading;
 const listed=listedChecks(plan);
 const orders=ordersOf(plan);
 const dueNow=[...listed.values()].filter(c=>c.kind!=="incident"&&c.kind!=="review"&&!done.has(c.kind));
 const allergy=bed.allergy;
 const addOptions=ADDABLE.filter(k=>!listed.has(k));
 const addError=addReason?reasonError(addReason):null;

 return <section className={styles.root} aria-labelledby="ward-round-patient" data-ward-round="bedside" data-patient={pid}>
  <Head as={H} id="ward-round-patient" title={name} sub={where+(ready?.admissionReason?" · "+ready.admissionReason:"")} focus>
   <button type="button" className={styles.sm} onClick={onBack}><ArrowLeft aria-hidden="true"/>{t.back}</button>
   {next&&<button type="button" className={cx(styles.sm,styles.p)} onClick={()=>onNext(next.patientId)}><ArrowRight aria-hidden="true"/>{t.nextBed}</button>}
  </Head>

  {role==="nurse"&&ready&&(dueNow.length>0||orders.length>0)&&<div className={styles.card} data-ward-round-summary>
   <div className={styles.pillRow}>{dueNow.map(c=>{const late=overdue(c.dueAt);return <span key={c.kind} className={cx(styles.pill,styles.warn)}>
    {c.dueAt?fill(t.dueAt,{k:label("check_"+c.kind),t:showTime(c.dueAt)}):label("check_"+c.kind)+" · "+t.due}</span>;})}</div>
   {orders.length>0&&<div className={styles.orders}><b>{t.orders}</b>{orders.map((o,i)=><div key={i} className={styles.orderRow}>{o.reason??label("check_"+o.kind)}<small className={styles.small}>{label("check_"+o.kind)}{o.dueAt?" · "+showTime(o.dueAt):""}</small></div>)}</div>}
  </div>}

  <div className={styles.card}>
   <div className={cx(styles.pill,allergy.status==="none"?styles.rou:allergy.status==="present"?styles.urg:styles.warn)}><TriangleAlert aria-hidden="true"/>{t.allergy}: {allergy.status==="present"?allergy.summary:allergy.status==="none"?t.allergyNone:t.allergyUnknown}</div>
   {worry&&<><div className={cx(styles.pill,styles.urg,styles.worry)} role="alert" data-ward-round-worry><Siren aria-hidden="true"/>{t.worrying}: {worry.lines.join(", ")}</div>{" "}
    <button type="button" className={cx(styles.sm,styles.p)} onClick={()=>void tell()} disabled={told==="busy"||told==="done"||told==="unavailable"} aria-describedby="ward-round-tell"><Phone aria-hidden="true"/>{told==="busy"?t.telling:t.tellDoctor}</button>
    <small id="ward-round-tell" role="status" className={styles.small}>{told==="done"?t.told:told==="refused"?t.tellRefused:told==="failed"?t.tellFailed:told==="unavailable"?t.tellUnavailable:""}</small></>}
   {unread&&<small className={styles.small} role="status">{t.alertUnread}</small>}
   <b className={styles.question} id="ward-round-checking">{t.checking}</b>
   <div className={styles.hint}>{!plan?t.loading:ready?(ready.admissionReason?fill(t.planFor,{r:ready.admissionReason}):t.planForStay):t["plan_"+plan.phase]??t.plan_unavailable}</div>
   <div className={styles.kinds} role="group" aria-labelledby="ward-round-checking">
    {shown.ids.map(k=>{const I=ICON[k];const c=checkOf(k)!;const text=label("check_"+k)+(isDue(k)?" · "+t.due:"");
     if(c.record==="notes")return <PatientTaskLink key={k} screen="M05-S02" patient={pid} encounter={enc} className={styles.sm}><I aria-hidden="true"/>{text}</PatientTaskLink>;
     return <button key={k} type="button" className={cx(styles.sm,kind===k&&styles.p)} aria-pressed={kind===k} onClick={()=>choose(k)}><I aria-hidden="true"/>{text}</button>;})}
    <button type="button" className={styles.sm} aria-expanded={adding} onClick={()=>{setAdding(a=>!a);setKind(null);setAddMsg(null);}}><Plus aria-hidden="true"/>{t.addCheck}</button>
    {role==="nurse"&&<PatientTaskLink screen="M09-S01" patient={pid} encounter={enc} className={styles.sm}><Pill aria-hidden="true"/>{t.medicines}</PatientTaskLink>}
    {role==="nurse"&&<button type="button" className={cx(styles.sm,showTx&&styles.p)} aria-expanded={showTx} onClick={()=>setShowTx(v=>!v)} data-nurse-tx-open=""><Droplet aria-hidden="true"/>{lang==="fr"?"Transfusion":"Transfusion"}</button>}
   </div>
   {adding&&<form className={styles.addRow} onSubmit={e=>{e.preventDefault();void add();}} noValidate>
    <div className={styles.addKind}><label htmlFor="w_new" className={styles.label}><ClipboardPlus aria-hidden="true"/>{t.addKind}</label>
     <select id="w_new" className={styles.in} value={addKind} onChange={e=>{setAddKind(e.target.value);setAddMsg(null);}}><option value="">{t.choose}</option>{addOptions.map(k=><option key={k} value={k}>{label("check_"+k)}</option>)}</select></div>
    <div className={styles.addWhy}><label htmlFor="w_why" className={styles.label}><CircleHelp aria-hidden="true"/>{t.addReason} *</label>
     <input id="w_why" className={styles.in} autoComplete="off" maxLength={300} value={addReason} aria-invalid={!!addError||undefined} aria-describedby={addMsg||addError?"w_why_msg":undefined} onChange={e=>{setAddReason(e.target.value);setAddMsg(null);}}/></div>
    <button type="submit" className={cx(styles.sm,styles.p)} disabled={addBusy} aria-busy={addBusy||undefined}><Check aria-hidden="true"/>{t.addSave}</button>
    {(addMsg||addError)&&<small id="w_why_msg" className={cx(styles.small,styles.msg)} role="alert">{addMsg??t[addError!]}</small>}
   </form>}
   <span className={styles.sr} role="status">{status}</span>
  </div>

  {role==="nurse"&&showTx&&<NurseTransfusion patientId={pid} encounterId={enc}/>}

  {check&&kind&&check.record!=="notes"&&<form className={styles.card} aria-labelledby="ward-round-form" noValidate onSubmit={e=>{e.preventDefault();void save();}} data-check={kind}>
   <b id="ward-round-form" className={styles.cardTitle}>{label("check_"+kind)}</b>
   <div className={styles.fields}>
    {check.fields.map(f=>{
     const id="w_"+f.id,l=label(kind+"_"+f.id),bad=!!errors[f.id];
     if(f.type==="check")return <div key={f.id} className={styles.field}><label className={styles.tick}><input type="checkbox" id={id} checked={values[f.id]===true} onChange={e=>set(f.id,e.target.checked)}/>{l}</label></div>;
     const value=String(values[f.id]??"");
     const control=f.type==="select"?<select id={id} className={styles.in} value={value} aria-invalid={bad||undefined} aria-required={f.required||undefined} onChange={e=>set(f.id,e.target.value)}>{f.initial===undefined&&<option value="">{t.choose}</option>}{f.options!.map(o=><option key={o} value={o}>{label("opt_"+o)}</option>)}</select>
      :f.type==="area"?<textarea id={id} className={cx(styles.in,styles.area)} value={value} maxLength={f.maxLength} aria-invalid={bad||undefined} aria-required={f.required||undefined} onChange={e=>set(f.id,e.target.value)}/>
      :<input id={id} className={styles.in} autoComplete="off" inputMode={f.type==="number"?"decimal":undefined} maxLength={f.maxLength} value={value} aria-invalid={bad||undefined} aria-required={f.required||undefined} onChange={e=>set(f.id,e.target.value)}/>;
     return <div key={f.id} className={f.type==="area"?styles.fieldWide:styles.field}><label htmlFor={id} className={styles.label}><Pencil aria-hidden="true"/>{l}{f.required?" *":""}</label>{control}</div>;
    })}
   </div>
   {formMsg&&<small className={cx(styles.small,styles.msg)} role="alert">{formMsg}</small>}
   <div className={styles.formEnd}>
    <button type="button" className={styles.sm} onClick={()=>{setKind(null);setErrors({});setFormMsg(null);obsDraft.current=null;entryDraft.current=null;}} disabled={busy}><X aria-hidden="true"/>{t.cancel}</button>
    <button type="submit" className={cx(styles.sm,styles.p)} disabled={busy} aria-busy={busy||undefined}><Check aria-hidden="true"/>{busy?t.saving:t.save}</button>
   </div>
  </form>}

  <div className={styles.card}>
   <b className={styles.cardTitle} id="ward-round-chart">{t.chart}</b>
   {saved.length?saved.map((s,i)=><div key={i} className={styles.logRow}><div className={styles.logText}><small className={styles.small}>{showTime(s.at)} · {t.you} · {label("check_"+s.kind)}</small><div>{s.line}</div></div></div>)
    :<p className={styles.empty}>{t.nothingSaved}</p>}
   <div className={styles.logRow}><PatientTaskLink screen="M06-S04" patient={pid} encounter={enc} className={styles.sm}><LineChart aria-hidden="true"/>{t.fullChart}</PatientTaskLink></div>
  </div>
 </section>;
}

/**
 * The ward round as its own page (nurse menu "Ward round"; the doctor's inpatient menu): the head card with the ward choice, then WardRound.
 * Reads the same lists as the nursing home: ward occupancy, the chosen ward's board and one allergy summary per occupied bed.
 * Each read is authorised by its service; a refused read says so and a failed one offers "Try again", never an empty ward.
 */
export function WardRoundScreen({lang,role="nurse",initialWard,heading="h1"}:{lang:Lang;role?:Role;initialWard?:string|null;heading?:Heading}){
 const t=WARD_ROUND_TEXT[lang] as T;
 const [tick,setTick]=useState(0);
 const [showOffline,setShowOffline]=useState(false);
 const [wards,setWards]=useState<Read<any>|null>(null);
 const [ward,setWard]=useState<string>("");
 const [board,setBoard]=useState<Read<any>|null>(null);
 const [allergies,setAllergies]=useState<Map<string,Read<Allergy>>>(new Map());
 const get=async(url:string,key:string,signal:AbortSignal):Promise<Read<any>>=>{
  if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
  try{const r=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});let body:unknown=null;try{body=await r.json();}catch{body=null;}return readPhase(r.status,body,parserFor(key));}
  catch{return {phase:"unavailable"};}
 };
 useEffect(()=>{const c=new AbortController();setWards(null);void get(SOURCES.occupancy.url,"occupancy",c.signal).then(r=>{if(c.signal.aborted)return;setWards(r);
  const rows=(hasRows(r)?r.rows??[]:[]) as {wardId:string;occupied:number}[];
  setWard(w=>rows.some(x=>x.wardId===w)?w:(rows.find(x=>x.wardId===initialWard?.toLowerCase())??rows.find(x=>x.occupied>0)??rows[0])?.wardId??"");});return()=>c.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[tick]);
 useEffect(()=>{
  setBoard(null);setAllergies(new Map());
  const url=boardUrl(ward);if(!url)return;
  const c=new AbortController();
  void get(url,"board",c.signal).then(async r=>{
   if(c.signal.aborted)return;setBoard(r);if(!hasRows(r))return;
   const ids=[...new Set(((r.rows??[]) as {patientId:string|null}[]).map(b=>b.patientId).filter((p):p is string=>validRecordId(p)))].slice(0,MAX_ALLERGY_READS);
   const queue=[...ids];
   const worker=async()=>{for(let p=queue.shift();p;p=queue.shift()){const a=await get(allergyUrl(p)!,"allergy",c.signal);if(c.signal.aborted)return;const id=p;setAllergies(m=>new Map(m).set(id,a as Read<Allergy>));}};
   await Promise.all(Array.from({length:Math.min(4,queue.length)},worker));
  });
  return()=>c.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[ward,tick]);
 const stateText=(phase:string|undefined)=>phase==="denied"?t.denied:phase==="login"?t.login:phase==="loading"||phase===undefined?t.loading:t.unavailable;
 const failed=(phase:string|undefined)=>phase!==undefined&&phase!=="loading"&&phase!=="denied"&&phase!=="login"&&phase!=="empty";
 const wardRows=(wards&&hasRows(wards)?wards.rows??[]:[]) as {wardId:string;ward:string;name:string}[];
 const current=wardRows.find(w=>w.wardId===ward);
 const beds:WardRoundBed[]=useMemo(()=>((board&&hasRows(board)?board.rows??[]:[]) as {bedId:string;bed:string;room:string;patientId:string|null;encounterId:string|null;assignedAt?:string|null;lastRoundAt:string|null;lastNews2?:number|null}[])
  .map(b=>({bedId:b.bedId,bed:b.bed,room:b.room||null,patientId:b.patientId,encounterId:b.encounterId,assignedAt:b.assignedAt??null,lastRoundAt:b.lastRoundAt,lastNews2:b.lastNews2,allergy:allergyStateOf(b.patientId?allergies.get(b.patientId):undefined)})),[board,allergies]);
 const picker=wardRows.length?<div className={styles.wardPick}><label htmlFor="ward-round-ward" className={styles.label}><Bed aria-hidden="true"/>{t.ward}</label>
  <select id="ward-round-ward" className={styles.in} value={ward} onChange={e=>setWard(e.target.value)}>{wardRows.map(w=><option key={w.wardId} value={w.wardId}>{w.name||w.ward}</option>)}</select></div>:null;
 // Drawn "Use without connection": no offline queue serves the round (the medication round refuses offline too, and bedside
 // capture keeps its draft only on this screen), so the button honestly says what still works without a connection.
 const offline=<><button type="button" className="button-secondary" aria-expanded={showOffline} aria-controls="ward-round-offline-note" onClick={()=>setShowOffline(v=>!v)} data-ward-round-offline=""><CloudOff aria-hidden="true"/>{t.useOffline}</button>
  {showOffline&&<p id="ward-round-offline-note" className={styles.empty} role="status">{t.offlineLater}</p>}</>;
 const head=<><div className={styles.offlineRow}>{offline}</div><Head as={heading} id="ward-round-title" title={t.title} sub={t.intro}>{picker}</Head></>;
 const state=(phase:string|undefined,message?:string)=><section className={styles.root} aria-labelledby="ward-round-title">{head}<div className={styles.card}>
  <p className={styles.empty} role="status">{message??stateText(phase)}</p>
  {failed(phase)&&<button type="button" className={styles.sm} onClick={()=>setTick(n=>n+1)}><RotateCw aria-hidden="true"/>{t.tryAgain}</button>}</div></section>;
 return <div className={styles.screen} data-ward-round-screen>
  {!wards?state(undefined):!hasRows(wards)?state(wards.phase):!wardRows.length?state("empty",t.noWards)
   :!board?state(undefined):!hasRows(board)?state(board.phase)
   :<WardRound lang={lang} role={role} heading={heading} wardLabel={current?(current.name||current.ward):undefined} beds={beds} head={head}/>}
 </div>;
}

/** The registered ward round screen (M04-S08, /workforce/admissions/ward-round): in the shell language; the page passes the doctor's role for doctors. */
export function WardRoundPage({role="nurse"}:{role?:Role}){
 const [lang]=useShellLanguage();
 return <WardRoundScreen lang={lang} role={role}/>;
}
