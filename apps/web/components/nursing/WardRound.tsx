"use client";
/**
 * Ward round (drawings ward.js and ward2.js): one screen shared by the nurse and the doctor. Bed list first; "See patient" opens the bedside view
 * with the allergy banner, the checks that fit the admission, and a form per check. Readings are recorded through the existing M06 observation
 * commands; the record service applies the hospital's reviewed limits and raises the alert. Nothing here holds a clinical limit.
 * Wound, drip line, falls and bedsores, incident notes, the per-patient check list and "Add a check" wait for their API (ward-round.mjs MISSING_API):
 * they are drawn, disabled, and say so.
 */
import {useEffect,useMemo,useRef,useState} from "react";
import {Activity,ArrowLeft,ArrowRight,BedDouble,ClipboardPlus,Droplet,Droplets,FileText,FolderOpen,HeartPulse,LineChart,PhoneCall,Pill,Plus,Save,ShieldAlert,Stethoscope,Syringe,TriangleAlert,Wind,X,Bandage,Footprints,NotebookPen} from "lucide-react";
import {Badge,CheckField,CriticalAlert,CriticalAlerts,Field,FormError,PatientBanner,StateMessage,type AllergyState} from "../dashboards/kit/index";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {csrfHeader} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";
import {showTime} from "../../lib/facility-profile";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {sendBedsideCapture,type BedsideCapture} from "../../lib/observations/bedside-capture";
import {observationSessionBoundary} from "../../lib/clinical-notes-and-diagnoses/observation-handoff";
import {NEWS_RESPONSE} from "../../lib/triage-news.mjs";
import {MAX_ALLERGY_READS,SOURCES,allergyUrl,boardUrl,hasRows,parserFor,readPhase,validId as validRecordId,type Allergy,type Read} from "../../lib/dashboards/nurse.mjs";
import {
 ADDABLE,checkOf,checksFor,buildCaptureDraft,fluidTotals,newsFor,nextBed,observationEntries,readWardChecks,reasonError,requestDoctorCall,roundBeds,validateCheck,worryOf,WARD_ROUND_TEXT,
 type AlertRead,type CaptureDraft,type CheckId,type Plan,type Role,type Values,type Worry,
} from "./ward-round.mjs";
import styles from "./ward-round.module.css";

type Lang="en"|"fr";
type T=Readonly<Record<string,string>>;
export type WardRoundBed={bedId:string;bed:string;room?:string|null;patientId:string|null;encounterId:string|null;lastRoundAt?:string|null;allergy:AllergyState};
type Saved={at:string;kind:CheckId;line:string};
type Told="idle"|"busy"|"done"|"refused"|"failed"|"unavailable";

const ICON:Record<CheckId,typeof HeartPulse>={vitals:HeartPulse,pain:Activity,oxygen:Wind,glucose:Droplet,fluids:Droplets,wound:Bandage,drip:Syringe,falls:Footprints,incident:NotebookPen,review:Stethoscope};
const REFUSED=[400,401,403,404,409,422];
const read=async(url:string)=>{try{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});return r.status===200?await r.json():null;}catch{return null;}};

/** The allergy line of the banner, from the board's own allergy read. A read that failed or was not made is "unverified", never "none". */
export function allergyStateOf(a:Read<Allergy>|undefined):AllergyState{
 if(!a||a.phase!=="ready"||!a.rows?.[0])return {status:"unknown"};
 const x=a.rows[0];
 if(x.state==="HAS_ALLERGIES")return {status:"present",summary:x.substances.slice(0,4).join(", ")||"—"};
 return x.state==="NO_KNOWN_ALLERGIES"?{status:"none"}:{status:"unknown"};
}

/** The round for one ward. beds come from the ward board the caller already reads (nurse home) or from WardRoundScreen. */
export function WardRound({lang,role="nurse",wardLabel,beds,nameOf:givenNameOf,initialPatient,onRecorded}:{
 lang:Lang;role?:Role;wardLabel?:string;beds:WardRoundBed[];nameOf?:(id:string|null|undefined)=>string;initialPatient?:string|null;onRecorded?:()=>void;
}){
 const t=WARD_ROUND_TEXT[lang] as T;
 const list=useMemo(()=>roundBeds(beds),[beds]);
 const ownNames=usePatientNames(givenNameOf?[]:list.map(b=>b.patientId));
 const nameOf=givenNameOf??ownNames;
 const [open,setOpen]=useState<string|null>(null);
 const opened=useRef(false);
 useEffect(()=>{if(!opened.current&&initialPatient&&list.some(b=>b.patientId===initialPatient)){opened.current=true;setOpen(initialPatient);}},[initialPatient,list]);
 const bed=list.find(b=>b.patientId===open)??null;
 if(bed)return <Bedside key={bed.patientId+":"+bed.encounterId} lang={lang} role={role} t={t} bed={bed} wardLabel={wardLabel} nameOf={nameOf}
  next={nextBed(list,bed.patientId)} onBack={()=>setOpen(null)} onNext={id=>setOpen(id)} onRecorded={onRecorded}/>;
 return <section className={styles.root} aria-labelledby="ward-round-title" data-ward-round="list">
  <div className={styles.head}><div>
   <h2 id="ward-round-title"><BedDouble aria-hidden="true"/>{t.title}{wardLabel?" · "+wardLabel:""}</h2>
   <p className={styles.muted}>{t.intro}</p>
  </div></div>
  {!list.length?<StateMessage kind="empty" message={t.noBeds} lang={lang}/>
  :<div className="list-rows-wrap"><table className="list-rows" aria-label={t.title}>
   <thead><tr><th scope="col">{t.bed}</th><th scope="col">{t.patient}</th><th scope="col">{t.allergies}</th><th scope="col">{t.inFor}</th><th scope="col">{t.toCheck}</th><th scope="col">{t.lastRound}</th><th scope="col">{t.action}</th></tr></thead>
   <tbody>{list.map(b=><tr key={b.bedId} data-ward-round-bed={b.bed}>
    <td data-label={t.bed}><strong>{b.bed}</strong>{b.room?<span className={styles.muted}> · {b.room}</span>:null}</td>
    <td data-primary="" data-label={t.patient}>{nameOf(b.patientId)}</td>
    <td data-label={t.allergies}>{b.allergy.status==="present"?<Badge tone="urgent" icon={ShieldAlert}>{t.allergyHas}: {b.allergy.summary}</Badge>
     :b.allergy.status==="none"?<Badge tone="info">{t.allergyNone}</Badge>:<Badge tone="warning">{t.allergyUnknown}</Badge>}</td>
    <td data-label={t.inFor}><span className={styles.muted}>{t.notAvailable}</span></td>
    <td data-label={t.toCheck}><span className={styles.muted}>{t.notAvailable}</span></td>
    <td data-label={t.lastRound} data-time="">{b.lastRoundAt?showTime(b.lastRoundAt):<span className={styles.muted}>{t.nothingYet}</span>}</td>
    <td data-label={t.action}><button type="button" className="button-open" onClick={()=>setOpen(b.patientId)} aria-label={t.seePatient+": "+nameOf(b.patientId)+", "+t.bed+" "+b.bed}><FolderOpen aria-hidden="true"/>{t.seePatient}</button></td>
   </tr>)}</tbody>
  </table></div>}
 </section>;
}

function Bedside({lang,role,t,bed,wardLabel,nameOf,next,onBack,onNext,onRecorded}:{lang:Lang;role:Role;t:T;bed:WardRoundBed&{patientId:string;encounterId:string};wardLabel?:string;
 nameOf:(id:string|null|undefined)=>string;next:(WardRoundBed&{patientId:string})|null;onBack:()=>void;onNext:(id:string)=>void;onRecorded?:()=>void}){
 const pid=bed.patientId,enc=bed.encounterId;
 const [plan,setPlan]=useState<Plan|null>(null);
 const [kind,setKind]=useState<CheckId|null>(null);
 const [values,setValues]=useState<Values>({});
 const [errors,setErrors]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState<{kind:"ok"|"err";text:string}|null>(null);
 const [worry,setWorry]=useState<Worry|null>(null);
 const [unread,setUnread]=useState(false);
 const [noAlert,setNoAlert]=useState(false);
 const [told,setTold]=useState<Told>("idle");
 const [saved,setSaved]=useState<Saved[]>([]);
 const [adding,setAdding]=useState(false);
 const [addKind,setAddKind]=useState("");
 const [addReason,setAddReason]=useState("");
 const draft=useRef<{key:string;draft:CaptureDraft}|null>(null);
 const escalateKeys=useRef<Record<string,string>>({});
 const mounted=useRef(false);
 const headRef=useRef<HTMLHeadingElement|null>(null);
 useEffect(()=>{mounted.current=true;headRef.current?.focus();return()=>{mounted.current=false;};},[]);
 useEffect(()=>{let live=true;void readWardChecks(enc).then(p=>{if(live)setPlan(p);});return()=>{live=false;};},[enc]);
 const shown=checksFor(role,plan);
 const check=kind?checkOf(kind):null;
 const missing=check?.record==="missing";
 const news=kind==="vitals"?newsFor(values):null;
 const label=(k:string)=>t[k]??k;

 const choose=(k:CheckId)=>{setKind(k);setValues({});setErrors({});setMessage(null);draft.current=null;};
 const set=(id:string,v:string|boolean)=>{setValues(p=>({...p,[id]:v}));setErrors(e=>{const n={...e};delete n[id];return n;});};
 const errorText=(code?:string)=>code?({required:t.required,number:t.errNumber,range:t.errRange,dbpBelowSbp:t.errDbp,oneAmount:t.errOneAmount,flowNeeded:t.errFlow} as Record<string,string>)[code]??t.required:null;

 const summary=(k:CheckId,v:Values)=>{
  if(k==="fluids"){const f=fluidTotals(v);return t.fluidsLine.replace("{i}",String(f.inMl)).replace("{o}",String(f.outMl)).replace("{b}",String(f.balance));}
  return (checkOf(k)?.fields??[]).filter(f=>f.type==="check"?v[f.id]===true:String(v[f.id]??"").trim()!=="")
   .map(f=>label(k+"_"+f.id).replace(/ \(.*\)$/,"")+": "+(f.type==="check"?t.opt_YES:f.type==="select"?label("opt_"+v[f.id]):String(v[f.id]).trim()+(f.unit&&!/\(/.test(label(k+"_"+f.id))?" "+f.unit:""))).join(" · ");
 };

 const save=async()=>{
  if(!kind||!check||check.record!=="observation"||busy)return;
  const v=validateCheck(kind,values);
  if(!v.ok){setErrors(v.errors);setMessage({kind:"err",text:t.required});return;}
  const obs=observationEntries(kind,values);
  if(!obs||!obs.entries.length)return;
  if(typeof navigator!=="undefined"&&!navigator.onLine){setMessage({kind:"err",text:t.offline});return;}
  const base=`/api/clinical/longitudinal/${encodeURIComponent(pid)}/${encodeURIComponent(enc)}`;
  const boundary=observationSessionBoundary();
  const current=()=>mounted.current&&observationSessionBoundary()===boundary;
  const key=JSON.stringify([pid,enc,kind,values]);
  setBusy(true);setMessage(null);
  try{
   if(!draft.current||draft.current.key!==key||draft.current.draft.boundary!==boundary){
    const s=await read(base+"/summary");
    if(!current())return;
    if(s?.patientId!==pid||s?.encounterId!==enc||!Number.isSafeInteger(s?.data?.revision)){setMessage({kind:"err",text:t.verifyFailed});return;}
    draft.current={key,draft:buildCaptureDraft({entries:obs.entries,context:obs.context,revision:s.data.revision,source:"MANUAL_ENTRY:WARD_ROUND",boundary,measuredAt:new Date().toISOString(),newId:()=>uuidV4()})};
   }
   const d=draft.current.draft;
   const result=await sendBedsideCapture(d as BedsideCapture,cmd=>fetch(base+"/observation-commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(cmd)}),current);
   if(!current())return;
   if(result!=="complete"){
    const refused=typeof result==="number"&&REFUSED.includes(result);
    if(refused)draft.current=null;
    setMessage({kind:"err",text:refused?t.refused:t.uncertain});return;
   }
   // Whether the hospital's reviewed limits raised an alert for each saved value. A failed read is never "no alert".
   const alerts:AlertRead[]=await Promise.all(d.observations.map(async o=>{
    const r=await read("/api/clinical/observation-governance/alerts?observationId="+o.observationId);
    if(!r||!Array.isArray(r.items))return {observationId:o.observationId,read:"failed" as const,alert:null};
    return {observationId:o.observationId,read:"ok" as const,alert:r.items[0]??null};
   }));
   if(!mounted.current)return;
   const w=worryOf({alerts,news:kind==="vitals"?newsFor(values):null});
   setWorry(w.worrying?w:null);setTold("idle");setUnread(w.unread);setNoAlert(!w.worrying&&!w.unread);
   setSaved(s=>[{at:new Date().toISOString(),kind,line:summary(kind,values)},...s]);
   draft.current=null;setKind(null);setValues({});setErrors({});
   setMessage({kind:"ok",text:t.saved});
   onRecorded?.();
  }catch{if(mounted.current)setMessage({kind:"err",text:t.uncertain});}
  finally{if(mounted.current)setBusy(false);}
 };

 const tell=async()=>{
  if(!worry||told==="busy")return;
  if(!worry.notEscalated.length){
   if(worry.critical.length){setTold("done");return;}
   await requestDoctorCall(enc,{reason:worry.newsResponse==="emergency"?"NEWS2_EMERGENCY":"NEWS2_URGENT",observationIds:[],commandId:uuidV4()});
   setTold("unavailable");return;
  }
  setTold("busy");
  let outcome:Told="done";
  for(const a of worry.notEscalated){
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

 const worryLines=worry?[...(worry.critical.length?[t.worryCritical]:[]),...(worry.newsResponse==="emergency"||worry.newsResponse==="urgent"?[t.worryNews.replace("{n}",String(worry.newsTotal))+": "+NEWS_RESPONSE[worry.newsResponse][lang]]:[])]:[];
 const onlyNews=!!worry&&!worry.critical.length;
 const addError=addReason?reasonError(addReason):null;

 return <section className={styles.root} aria-labelledby="ward-round-patient" data-ward-round="bedside" data-patient={pid}>
  <div className={styles.head}>
   <div>
    <h2 id="ward-round-patient" ref={headRef} tabIndex={-1}><BedDouble aria-hidden="true"/>{nameOf(pid)}</h2>
    <p className={styles.muted}>{t.bed} {bed.bed}{bed.room?" · "+bed.room:""}{wardLabel?" · "+wardLabel:""}</p>
   </div>
   <div className={styles.headActions}>
    <button type="button" className="button-secondary" onClick={onBack}><ArrowLeft aria-hidden="true"/>{t.back}</button>
    {next&&<button type="button" className="button-secondary" onClick={()=>onNext(next.patientId)}><ArrowRight aria-hidden="true"/>{t.nextBed}</button>}
   </div>
  </div>

  <PatientBanner name={nameOf(pid)} location={`${t.bed} ${bed.bed}${bed.room?" · "+bed.room:""}`} allergy={bed.allergy} lang={lang}/>

  {worry&&<div className={styles.worry} data-ward-round-worry>
   <CriticalAlerts label={t.worrying}>
    <CriticalAlert id="ward-round-worry" title={t.worrying} detail={worryLines.join(" · ")} href={screenPath("M06-S02")} actionLabel={t.seeReadings}/>
   </CriticalAlerts>
   <div className={styles.tellRow}>
    <button type="button" className="button-danger" onClick={()=>void tell()} disabled={told==="busy"||told==="done"||told==="unavailable"} aria-describedby="ward-round-tell"><PhoneCall aria-hidden="true"/>{told==="busy"?t.telling:t.tellDoctor}</button>
    <p id="ward-round-tell" role="status" className={styles.muted}>{told==="done"?t.told:told==="refused"?t.tellRefused:told==="failed"?t.tellFailed:told==="unavailable"||onlyNews?t.tellUnavailable:""}</p>
   </div>
  </div>}
  {unread&&<p className={styles.note} role="status"><TriangleAlert aria-hidden="true"/>{t.alertUnread}</p>}
  {noAlert&&!worry&&<p className={styles.note} role="status"><ShieldAlert aria-hidden="true"/>{t.noLimit}</p>}
  {message&&<p className={styles.note} role={message.kind==="err"?"alert":"status"} data-kind={message.kind}>{message.text}</p>}

  <section className={styles.panel} aria-labelledby="ward-round-checking">
   <h3 id="ward-round-checking">{t.checking}</h3>
   <p className={styles.muted}>{shown.planKnown?t.planFor:t.planUnknown}</p>
   <div className={styles.kinds} role="group" aria-label={t.checking}>
    {shown.ids.map(k=>{const I=ICON[k];const c=checkOf(k)!;
     if(c.record==="notes")return <PatientTaskLink key={k} screen="M05-S02" patient={pid} encounter={enc} className="button-secondary"><I aria-hidden="true"/>{t.reviewOpen}</PatientTaskLink>;
     return <button key={k} type="button" className={styles.kind} aria-pressed={kind===k} data-missing={c.record==="missing"||undefined} onClick={()=>choose(k)}>
      <I aria-hidden="true"/>{label("check_"+k)}{shown.due[k]!==undefined?" · "+t.due:""}{c.record==="missing"&&<span className={styles.tag}>{t.notAvailable}</span>}
     </button>;})}
    <button type="button" className={styles.kind} aria-pressed={adding} aria-expanded={adding} onClick={()=>setAdding(a=>!a)}><Plus aria-hidden="true"/>{t.addCheck}</button>
    {role==="nurse"&&<PatientTaskLink screen="M09-S01" patient={pid} encounter={enc} className="button-secondary"><Pill aria-hidden="true"/>{t.medicines}</PatientTaskLink>}
   </div>
   {adding&&<form className={styles.add} onSubmit={e=>e.preventDefault()} aria-labelledby="ward-round-add">
    <h4 id="ward-round-add"><ClipboardPlus aria-hidden="true"/>{t.addTitle}</h4>
    <p className={styles.note} role="status">{t.addUnavailable}</p>
    <fieldset disabled className={styles.fields}>
     <Field label={t.addKind} lang={lang} required><select value={addKind} onChange={e=>setAddKind(e.target.value)}><option value="">{t.choose}</option>{ADDABLE.map(k=><option key={k} value={k}>{label("check_"+k)}</option>)}</select></Field>
     <Field label={t.addReason} lang={lang} required wide error={addError?t[addError]:null}><input value={addReason} maxLength={300} onChange={e=>setAddReason(e.target.value)}/></Field>
    </fieldset>
    <div className="form-actions"><button type="submit" className="button-primary" disabled><Plus aria-hidden="true"/>{t.addSave}</button></div>
   </form>}
  </section>

  {check&&kind&&<form className={styles.panel} aria-labelledby="ward-round-form" noValidate onSubmit={e=>{e.preventDefault();void save();}} data-check={kind}>
   <h3 id="ward-round-form">{(()=>{const I=ICON[kind];return <I aria-hidden="true"/>;})()}{label("check_"+kind)}</h3>
   {missing&&<p className={styles.note} role="status">{t.missingForm}</p>}
   <fieldset className={styles.fields} disabled={missing||busy}>
    {check.fields.map(f=>{
     const l=label(kind+"_"+f.id),err=errorText(errors[f.id]);
     if(f.type==="check")return <CheckField key={f.id} label={l} lang={lang} checked={values[f.id]===true} onChange={v=>set(f.id,v)}/>;
     const value=String(values[f.id]??"");
     const control=f.type==="select"?<select value={value} onChange={e=>set(f.id,e.target.value)}><option value="">{t.choose}</option>{f.options!.map(o=><option key={o} value={o}>{label("opt_"+o)}</option>)}</select>
      :f.type==="area"?<textarea value={value} maxLength={f.maxLength} rows={4} onChange={e=>set(f.id,e.target.value)}/>
      :f.type==="number"?<input type="text" inputMode="decimal" autoComplete="off" value={value} onChange={e=>set(f.id,e.target.value)}/>
      :<input type="text" autoComplete="off" maxLength={f.maxLength} value={value} onChange={e=>set(f.id,e.target.value)}/>;
     return <Field key={f.id} label={l} lang={lang} required={!!f.required} optional={!f.required} error={err} wide={f.type==="area"}>{control}</Field>;
    })}
   </fieldset>
   {kind==="vitals"&&<p className={styles.news} role="status" data-news={news?.response??"incomplete"}>
    {news?<><Badge tone={news.response==="emergency"||news.response==="urgent"?"urgent":news.response==="ward"?"warning":"good"}>{t.news} {news.total}</Badge> {NEWS_RESPONSE[news.response][lang]}</>:<Badge tone="info">{t.newsIncomplete}</Badge>}
   </p>}
   <FormError message={message?.kind==="err"?message.text:null}/>
   <div className="form-actions">
    <button type="submit" className="button-primary" disabled={missing||busy} aria-busy={busy||undefined}><Save aria-hidden="true"/>{busy?t.saving:t.save}</button>
    <button type="button" className="button-secondary" onClick={()=>{setKind(null);setErrors({});draft.current=null;}} disabled={busy}><X aria-hidden="true"/>{t.cancel}</button>
   </div>
  </form>}

  <section className={styles.panel} aria-labelledby="ward-round-saved">
   <div className={styles.head}>
    <h3 id="ward-round-saved"><FileText aria-hidden="true"/>{t.thisVisit}</h3>
    <PatientTaskLink screen="M06-S04" patient={pid} encounter={enc} className="button-secondary"><LineChart aria-hidden="true"/>{t.fullChart}</PatientTaskLink>
   </div>
   {!saved.length?<p className={styles.muted}>{t.nothingSaved}</p>
   :<ul className={styles.saved}>{saved.map((s,i)=><li key={i}><span className={styles.muted}>{showTime(s.at)} · {label("check_"+s.kind)}</span><span>{s.line}</span></li>)}</ul>}
  </section>
 </section>;
}

/**
 * The ward round as its own page (nurse menu "Ward round"; the doctor opens it from Inpatients): the ward choice, then WardRound.
 * Reads the same lists as the nursing home: ward occupancy, the chosen ward's board and one allergy summary per occupied bed.
 * Each read is authorised by its service; a refused read says so and a failed one offers "Try again", never an empty ward.
 */
export function WardRoundScreen({lang,role="nurse",initialWard}:{lang:Lang;role?:Role;initialWard?:string|null}){
 const t=WARD_ROUND_TEXT[lang] as T;
 const [tick,setTick]=useState(0);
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
 const state=(phase:string|undefined)=>phase==="denied"?{kind:"denied" as const,message:t.denied}:phase==="login"?{kind:"login" as const,message:t.login}
  :phase==="loading"||phase===undefined?{kind:"loading" as const,message:t.loading}:{kind:"unavailable" as const,message:t.unavailable,onRetry:()=>setTick(n=>n+1),lang};
 const wardRows=(wards&&hasRows(wards)?wards.rows??[]:[]) as {wardId:string;ward:string;name:string}[];
 const current=wardRows.find(w=>w.wardId===ward);
 const beds:WardRoundBed[]=useMemo(()=>((board&&hasRows(board)?board.rows??[]:[]) as {bedId:string;bed:string;room:string;patientId:string|null;encounterId:string|null;lastRoundAt:string|null}[])
  .map(b=>({bedId:b.bedId,bed:b.bed,room:b.room||null,patientId:b.patientId,encounterId:b.encounterId,lastRoundAt:b.lastRoundAt,allergy:allergyStateOf(b.patientId?allergies.get(b.patientId):undefined)})),[board,allergies]);
 return <div className={styles.screen} data-ward-round-screen>
  {!wards?<StateMessage {...state(undefined)}/>:!hasRows(wards)?<StateMessage {...state(wards.phase)}/>:!wardRows.length?<StateMessage kind="empty" message={t.noWards}/>:<>
   <div className={styles.wardPick}><label htmlFor="ward-round-ward">{t.ward}</label>
    <select id="ward-round-ward" value={ward} onChange={e=>setWard(e.target.value)}>{wardRows.map(w=><option key={w.wardId} value={w.wardId}>{w.name||w.ward}</option>)}</select></div>
   {!board?<StateMessage {...state(undefined)}/>:!hasRows(board)?<StateMessage {...state(board.phase)}/>
    :<WardRound lang={lang} role={role} wardLabel={current?(current.name||current.ward):undefined} beds={beds}/>}
  </>}
 </div>;
}

/** The registered ward round screen (M04-S08, /workforce/admissions/ward-round): in the shell language; the page passes the doctor's role for doctors. */
export function WardRoundPage({role="nurse"}:{role?:Role}){
 const [lang]=useShellLanguage();
 return <WardRoundScreen lang={lang} role={role}/>;
}
