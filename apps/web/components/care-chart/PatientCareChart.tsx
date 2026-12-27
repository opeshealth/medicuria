"use client";
/**
 * Patient care chart: one page with everything given or done to a patient, newest first and grouped by hospital day.
 * Medicines (administration record), measurements (vital signs and other observations), nursing care and transfusions.
 * Read-only over the existing same-origin BFF routes; scope is derived by the server from the staff session. Every source has
 * its own loading, empty, not-permitted, switched-off and failed state, so one failing source never hides the others.
 * The patient arrives in memory from the previous screen (or from the shared picker): never in the address or browser storage.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {Dw2} from "../drawn/Dw2";
import {inChart} from "../../lib/patients/chart-of.mjs";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {Activity,ClipboardCheck,Droplets,ExternalLink,HeartPulse,ListChecks,Pill,Printer,RefreshCw,Stethoscope,type LucideIcon} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {stateLabel} from "../../lib/clinical/server-message";
import {bff,uuid} from "../../lib/clinical-bff";
import {showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {allReadings} from "../../lib/clinical/vitals-line.mjs";
import {interpretationText} from "../../lib/observations/source-reasons.mjs";
import {
 KINDS,MAX_UNIT_TRACES,PERIODS,byKinds,combineReads,currentEncounter,defaultPeriod,encountersToRead,failureOf,groupByDay,inWindow,kindCounts,
 measurementName,medicationEntries,mergeEntries,nursingEntries,observationEntries,OBSERVATION_CODES,patientUnits,periodWindow,statusTone,tasksNeedingDetail,transfusionEntries
} from "../../lib/care-chart/care-chart.mjs";
import {CARE_CHART_TEXT} from "../../lib/care-chart/care-chart-text.mjs";
import {Field,TabPanel,type Column,type StateProps} from "../dashboards/kit";
import {Badge,DrawnFrame,DrawnHead,Panel,StateMessage,WorklistTable} from "../record-detail/drawn-kit";
import {PatientContextBar,takeHandedPatient} from "../encounters/PatientContext";
import {setEncounterContext,isEncounterNavigation} from "../encounters/encounter-context";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import VitalsTrendChart from "../observations/VitalsTrendChart";
import styles from "./care-chart.module.css";
import {printDocument} from "../print/PrintPreview";
import {usePatientIdentities,type EncounterRow} from "../shared-pickers/pickers";
import {recordNumber} from "../../lib/registry/patient-search";

type Lang="en"|"fr";
type Kind="medication"|"observation"|"nursing"|"transfusion"|"other";
type Period="visit"|"24h"|"72h"|"7d";
type Phase="loading"|"ready"|"login"|"denied"|"off"|"unavailable"|"novisit";
type SourceKey="medication"|"observation"|"nursing"|"transfusion";
type Item={code:string;value:string;unit:string;status:string;interpretation:string|null};
type Entry={key:string;kind:Kind;status:string;title:string;at:string;timeKind:string;amount:string;route:string;site:string;actor:string|null;reason:string;late:boolean;givenLate?:boolean;encounter:string|null;detail?:string;flag?:string;items?:Item[]};
type Value={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;interpretation:string|null;encounter:string};
type Source={phase:Phase;partial:boolean;entries:Entry[]};
type Read={ok:true;body:unknown}|{ok:false;failure:"login"|"denied"|"off"|"unavailable"};
type Visits={phase:"idle"|"loading"|"ready"|"login"|"denied"|"off"|"unavailable";rows:EncounterRow[]};

const READ_TIMEOUT_MS=20000;
const LOADING:Source={phase:"loading",partial:false,entries:[]};
const KIND_ICON:Record<Kind,LucideIcon>={medication:Pill,observation:HeartPulse,nursing:ClipboardCheck,transfusion:Droplets,other:Stethoscope};
/** The screen where each kind of record is kept; it opens with the same patient. */
const SOURCE_SCREEN:Partial<Record<Kind,string>>={medication:"M09-S01",observation:"M06-S04",nursing:"M10-S03",transfusion:"M15-S06"};

/** One GET through a BFF route. A read that does not answer in time is reported as failed, so nothing stays on "loading". */
async function getJson(url:string,signal:AbortSignal):Promise<Read>{
 const limit=new AbortController(),timer=setTimeout(()=>limit.abort(),READ_TIMEOUT_MS),stop=()=>limit.abort();
 signal.addEventListener("abort",stop,{once:true});
 try{
  const r=await fetch(url,{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:limit.signal});
  let body:unknown=null;try{body=await r.json();}catch{body=null;}
  if(r.status!==200){const b=body as {code?:unknown;error?:unknown}|null;return {ok:false,failure:failureOf(r.status,typeof b?.code==="string"?b.code:typeof b?.error==="string"?b.error:"")};}
  return body===null?{ok:false,failure:"unavailable"}:{ok:true,body};
 }catch{return {ok:false,failure:"unavailable"};}
 finally{clearTimeout(timer);signal.removeEventListener("abort",stop);}
}
const failed=(r:Read):Source=>({phase:r.ok?"unavailable":r.failure,partial:false,entries:[]});

function sourceHref(kind:Kind):string|null{const id=SOURCE_SCREEN[kind];if(!id)return null;try{return screenPath(id);}catch{return null;}}

export default function PatientCareChart(){
 const profile=useFacilityProfile();
 const [lang]=useShellLanguage();
 const t=CARE_CHART_TEXT[lang as Lang];
 const staff=useStaffNames();
 const [patient,setPatient]=useState(""),[seeded,setSeeded]=useState(false),[handedVisit,setHandedVisit]=useState("");
 const [visits,setVisits]=useState<Visits>({phase:"idle",rows:[]});
 const [period,setPeriod]=useState<Period|null>(null),[kind,setKind]=useState<Kind|"all">("all"),[reload,setReload]=useState(0);
 const [now,setNow]=useState(()=>Date.now());
 const [med,setMed]=useState<Source>(LOADING),[blood,setBlood]=useState<Source>(LOADING),[obs,setObs]=useState<Source>(LOADING),[care,setCare]=useState<Source>(LOADING);
 const identities=usePatientIdentities(uuid.test(patient)?[patient]:[]);
 const [values,setValues]=useState<Value[]>([]),[trendCode,setTrendCode]=useState("");

 useEffect(()=>{
  const handed=takeHandedPatient();
  if(handed){setPatient(handed.patient);setHandedVisit(handed.encounter);}
  setSeeded(true);
 },[]);

 // The visits of the patient: the open one is shown first and decides the default period.
 const visitRows=visits.rows;
 const current=useMemo(()=>{
  const handed=visitRows.find(r=>r.encounterId===handedVisit);
  return handed&&(handed.stage==="ACTIVE"||handed.stage==="DISCHARGE_PLANNED")?handed:currentEncounter(visitRows.filter(r=>r.patientId===patient.toLowerCase()));
 },[visitRows,handedVisit,patient]);
 // The visits of a record merged into this one are read under that record's id; the current visit is always one of this record.
 const ownerOf=useCallback((e:string)=>visitRows.find(r=>r.encounterId===e)?.patientId??patient.toLowerCase(),[visitRows,patient]);
 const chosenPeriod:Period=period??defaultPeriod(current);
 const span=useMemo(()=>periodWindow(chosenPeriod,now,current),[chosenPeriod,now,current]);
 const encounters=useMemo(()=>encountersToRead(visitRows,chosenPeriod,span,current),[visitRows,chosenPeriod,span,current]);

 // Patient-wide sources: visits, medicines, transfusions.
 useEffect(()=>{
  if(!uuid.test(patient))return;
  const abort=new AbortController(),{signal}=abort,p=patient.toLowerCase();
  setNow(Date.now());setVisits({phase:"loading",rows:[]});setMed(LOADING);setBlood(LOADING);
  void bff<{items?:EncounterRow[]}>("beds","GET","encounter-worklist-chart/"+p).then(r=>{
   if(signal.aborted)return;
   const items=r.ok?r.data?.items:null;
   if(!r.ok){setVisits({phase:failureOf(r.status,r.error),rows:[]});return;}
   setVisits(Array.isArray(items)&&items.every(x=>x&&inChart(x,p)&&uuid.test(x.encounterId)&&typeof x.stage==="string")?{phase:"ready",rows:items}:{phase:"unavailable",rows:[]});
  });
  void (async()=>{
   const r=await getJson("/api/dose-administration/proxy/mar/"+p,signal);
   if(signal.aborted)return;
   const rows=r.ok?medicationEntries(r.body,p):null;
   setMed(rows?{phase:"ready",partial:false,entries:rows as Entry[]}:failed(r));
  })();
  void (async()=>{
   const [given,issued]=await Promise.all([getJson("/api/blood-bank/proxy/units?state=ADMINISTERED&limit=200&patientRef="+p,signal),getJson("/api/blood-bank/proxy/units?state=ISSUED&limit=200&patientRef="+p,signal)]);
   if(signal.aborted)return;
   if(!given.ok||!Array.isArray(given.body)){setBlood(failed(given));return;}
   const units=[...given.body,...(issued.ok&&Array.isArray(issued.body)?issued.body:[])];
   const mine=patientUnits(units,p).slice(0,MAX_UNIT_TRACES);
   const traces:Record<string,unknown[]>={};
   const reads=await Promise.allSettled(mine.map(async u=>{const tr=await getJson("/api/blood-bank/proxy/trace/"+u.unitId,signal);if(tr.ok&&Array.isArray(tr.body))traces[u.unitId]=tr.body;return tr.ok;}));
   if(signal.aborted)return;
   // The blood bank gives 200 units at most: a full answer may leave some out, and the list says it is not complete.
   const partial=!issued.ok||[given,issued].some(x=>x.ok&&Array.isArray(x.body)&&x.body.length>=200)||reads.some(x=>x.status!=="fulfilled"||!x.value);
   setBlood({phase:"ready",partial,entries:transfusionEntries(units,traces,p) as Entry[]});
  })();
  return()=>abort.abort();
 },[patient,reload]);

 // Visit sources: measurements and nursing tasks of each visit in the period.
 const encounterKey=encounters.join(",");
 useEffect(()=>{
  if(!uuid.test(patient))return;
  if(visits.phase!=="ready"){
   const phase:Phase=visits.phase==="idle"||visits.phase==="loading"?"loading":visits.phase;
   setObs({phase,partial:false,entries:[]});setCare({phase,partial:false,entries:[]});setValues([]);return;
  }
  if(!encounters.length){setObs({phase:"novisit",partial:false,entries:[]});setCare({phase:"novisit",partial:false,entries:[]});setValues([]);return;}
  const abort=new AbortController(),{signal}=abort,p=patient.toLowerCase();
  setObs(LOADING);setCare(LOADING);setValues([]);
  void (async()=>{
   const outcomes:Read[]=[],found:Value[]=[];
   await Promise.allSettled(encounters.flatMap(e=>OBSERVATION_CODES.map(async c=>{
    let last:Read={ok:false,failure:"unavailable"};
    const rows=await allReadings("/api/clinical/longitudinal/"+ownerOf(e)+"/"+e,c.code,async a=>{
     const r=await getJson(a,signal);last=r;
     const answer=r.ok?r.body as {patientId?:unknown;encounterId?:unknown}:null;
     return answer&&answer.patientId===ownerOf(e)&&answer.encounterId===e?answer:null;
    }) as unknown[]|null;
    outcomes.push(rows||!last.ok?last:{ok:false,failure:"unavailable"});
    if(rows)found.push(...observationEntries(rows,e).values as Value[]);
   })));
   if(signal.aborted)return;
   // Values of one moment are read code by code; they are joined again into one entry per visit and time.
   const entries=encounters.flatMap(e=>observationEntries(found.filter(v=>v.encounter===e),e).entries as Entry[]);
   const state=combineReads(outcomes.map(o=>o.ok?{ok:true}:{ok:false,failure:o.failure}));
   setValues(found);
   setObs({phase:state.phase as Phase,partial:state.partial,entries});
  })();
  void (async()=>{
   const outcomes:Read[]=[],tasks:unknown[]=[];
   await Promise.allSettled(encounters.map(async e=>{
    let after="";
    for(let page=0;page<5;page++){
     const r=await getJson("/api/nursing/proxy/encounters/"+e+"/tasks?limit=100"+(after?"&after="+after:""),signal);
     const body=r.ok?r.body as {tasks?:unknown;nextAfter?:unknown}:null;
     if(!body||!Array.isArray(body.tasks)){outcomes.push(r.ok?{ok:false,failure:"unavailable"}:r);return;}
     tasks.push(...body.tasks);outcomes.push(r);
     if(typeof body.nextAfter!=="string"||!uuid.test(body.nextAfter))return;
     after=body.nextAfter;
    }
   }));
   if(signal.aborted)return;
   const details:Record<string,unknown>={};
   const owners=[...new Set([p,...encounters.map(ownerOf)])];
   const typed=tasks as Parameters<typeof tasksNeedingDetail>[0];
   await Promise.allSettled(owners.flatMap(o=>tasksNeedingDetail(typed,o)).map(async id=>{const r=await getJson("/api/nursing/proxy/tasks/"+id,signal);if(r.ok)details[id]=r.body;}));
   if(signal.aborted)return;
   const state=combineReads(outcomes.map(o=>o.ok?{ok:true}:{ok:false,failure:o.failure}));
   setCare({phase:state.phase as Phase,partial:state.partial,entries:owners.flatMap(o=>nursingEntries(typed,details as Parameters<typeof nursingEntries>[1],o) as Entry[])});
  })();
  return()=>abort.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[patient,visits.phase,encounterKey,reload]);

 const sources:Record<SourceKey,Source>={medication:med,observation:obs,nursing:care,transfusion:blood};
 const all=useMemo(()=>inWindow(mergeEntries([med.entries,obs.entries,care.entries,blood.entries]),span) as Entry[],[med.entries,obs.entries,care.entries,blood.entries,span]);
 const counts=kindCounts(all) as Record<Kind,number>;
 const shown=byKinds(all,new Set(kind==="all"?[]:[kind])) as Entry[];
 const days=groupByDay(shown,profile.timeZone??undefined) as {day:string;entries:Entry[]}[];
 const loading=Object.values(sources).some(s=>s.phase==="loading");
 const windowValues=useMemo(()=>inWindow(values.map(v=>({...v,at:v.measuredAt})),span) as (Value&{at:string})[],[values,span]);
 const codesPresent=OBSERVATION_CODES.filter(c=>windowValues.some(v=>v.code===c.code));
 const trend=codesPresent.some(c=>c.code===trendCode)?trendCode:codesPresent[0]?.code??"";

 const changePatient=useCallback((next:{patient:string;encounter:string})=>{
  setPatient(next.patient);setHandedVisit(next.encounter);setPeriod(null);setKind("all");setTrendCode("");setValues([]);
  setVisits({phase:"idle",rows:[]});setMed(LOADING);setBlood(LOADING);setObs(LOADING);setCare(LOADING);
 },[]);
 const handOff=(event:React.MouseEvent<HTMLAnchorElement>,encounter:string|null)=>{
  if(!isEncounterNavigation(event))return;
  setPatientHandoff(patient);
  // Never the visit of a merged record with this patient: the next screen may write.
  const visit=(encounter&&ownerOf(encounter)===patient.toLowerCase()?encounter:current?.encounterId)??"";
  if(uuid.test(visit))setEncounterContext({patient,encounter:visit});
 };
 const who=(actor:string|null)=>actor?staffName(staff,actor,lang as Lang):t.nobody;
 const when=(at:string)=>{const parts=showTime(at).split(" ");return parts.slice(1).join(" ")||parts[0];};

 const sourceLine=(key:SourceKey)=>{
  const s=sources[key];
  const message=s.phase==="ready"?(s.partial?t.phase.partial:t.phase.ready+" "+s.entries.length+" "+t.dayEntries):t.phase[s.phase];
  const tone=s.phase==="ready"?(s.partial?"warning":"good"):s.phase==="loading"||s.phase==="novisit"||s.phase==="off"?undefined:"urgent";
  const Icon=KIND_ICON[key];
  return <li key={key} data-source={key} data-source-phase={s.phase}>
   <span className={styles.sourceName}><Icon className="icon-md" aria-hidden="true"/>{t.sources[key]}</span>
   <Badge tone={tone}>{message}</Badge>
   {(s.phase==="unavailable"||s.partial)&&<button type="button" className="nt-b" onClick={()=>setReload(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button>}
  </li>;
 };

 const entryView=(e:Entry)=>{
  const Icon=KIND_ICON[e.kind],href=sourceHref(e.kind);
  const timeWord=e.timeKind==="scheduled"?t.scheduled:e.timeKind==="due"?t.due:"";
  return <li key={e.key} className={styles.entry} data-kind={e.kind} data-status={e.status}>
   <p className={styles.entryTime}><time dateTime={e.at}>{timeWord?timeWord+" ":""}{when(e.at)}</time></p>
   <div className={styles.entryBody}>
    <p className={styles.entryTitle}><Icon className="icon-md" aria-hidden="true"/><span>{t.kinds[e.kind]}</span>{e.title&&<strong>{e.title}</strong>}</p>
    {e.items&&<ul className={styles.values}>{e.items.map(i=><li key={i.code}>{measurementName(i.code,lang)}: <strong>{i.value} {i.unit}</strong>{i.status!=="VERIFIED"&&<> ({stateLabel(i.status,lang)})</>}{i.interpretation&&i.interpretation!=="NOT_EVALUATED"&&i.interpretation!=="UNAVAILABLE"&&<> · {interpretationText(i.interpretation,lang)}</>}</li>)}</ul>}
    <dl className={styles.facts}>
     {e.amount&&<><dt>{t.amount}</dt><dd>{e.amount}</dd></>}
     {e.route&&<><dt>{t.route}</dt><dd>{e.route}</dd></>}
     {e.site&&<><dt>{t.site}</dt><dd>{e.site}</dd></>}
     {e.detail&&<><dt>{t.what}</dt><dd>{e.detail}</dd></>}
     {e.kind!=="observation"&&<><dt>{t.who}</dt><dd>{who(e.actor)}</dd></>}
     {e.reason&&<><dt>{t.reason}</dt><dd>{stateLabel(e.reason,lang)}</dd></>}
    </dl>
   </div>
   <div className={styles.entryStatus}>
    <Badge tone={statusTone(e.status)}>{t.status[e.status as keyof typeof t.status]??stateLabel(e.status,lang)}</Badge>
    {e.late&&<Badge tone="info">{t.lateEntry}</Badge>}
    {e.givenLate&&<Badge tone="warning">{t.givenLate}</Badge>}
    {e.flag==="reaction"&&<Badge tone="urgent">{t.reaction}</Badge>}
    {href&&<Link href={href} className={styles.sourceLink} onClick={event=>handOff(event,e.encounter)}><ExternalLink className="icon-md" aria-hidden="true"/>{t.openSource}</Link>}
   </div>
  </li>;
 };

 const valueColumns:Column<Value&{at:string}>[]=[
  {key:"at",label:t.measuredAt,render:v=><time dateTime={v.measuredAt}>{showTime(v.measuredAt)}</time>},
  {key:"what",label:t.measurement,render:v=>measurementName(v.code,lang)},
  {key:"value",label:t.value,render:v=>v.value+" "+v.unit},
  {key:"status",label:t.state,render:v=><Badge tone={v.status==="VERIFIED"?"good":undefined}>{stateLabel(v.status,lang)}</Badge>}
 ];
 const sortedValues=[...windowValues].sort((a,b)=>Date.parse(b.measuredAt)-Date.parse(a.measuredAt));
 const obsState:StateProps|undefined=obs.phase==="loading"?{kind:"loading",message:t.loading}:obs.phase==="login"?{kind:"login",message:t.phase.login}
  :obs.phase==="denied"?{kind:"denied",message:t.phase.denied}:obs.phase==="unavailable"||obs.phase==="off"?{kind:"unavailable",message:t.phase[obs.phase],onRetry:()=>setReload(n=>n+1),lang:lang as Lang}
  :obs.phase==="novisit"?{kind:"empty",message:t.phase.novisit}:sortedValues.length?undefined:{kind:"empty",message:t.vitalsEmpty};
 const visitIsAdmission=!!current&&(current.stage==="ACTIVE"||current.stage==="DISCHARGE_PLANNED");
 const kindTabs=[{key:"all" as const,label:t.allKinds,count:all.length},...(KINDS as readonly Kind[]).filter(k=>k!=="other").map(k=>({key:k as Kind,label:t.kinds[k as Kind],count:counts[k as Kind]}))];

 /** The chosen period on paper: what was given and done day by day, then the measurements. A source that was not read in full is said first. */
 const print=()=>{
  const names=t.kinds,named=identities[patient],what=(e:Entry)=>[names[e.kind],e.title].filter(Boolean).join(" · ");
  const detail=(e:Entry)=>[...(e.items??[]).map(i=>measurementName(i.code,lang)+": "+i.value+" "+i.unit+(i.status!=="VERIFIED"?" ("+stateLabel(i.status,lang)+")":"")+(i.interpretation&&i.interpretation!=="NOT_EVALUATED"&&i.interpretation!=="UNAVAILABLE"?" · "+interpretationText(i.interpretation,lang):"")),
   e.amount,e.route&&t.route+": "+e.route,e.site&&t.site+": "+e.site,e.detail,e.reason&&t.reason+": "+stateLabel(e.reason,lang)].filter(Boolean).join("; ");
  const state=(e:Entry)=>[t.status[e.status as keyof typeof t.status]??stateLabel(e.status,lang),e.late&&t.lateEntry,e.givenLate&&t.givenLate,e.flag==="reaction"&&t.reaction].filter(Boolean).join(" · ");
  const time=(e:Entry)=>(e.timeKind==="scheduled"?t.scheduled+" ":e.timeKind==="due"?t.due+" ":"")+when(e.at);
  let before=0;const groups=days.map(d=>{const g={before,label:showTime(d.entries[0].at).split(" ")[0]};before+=d.entries.length;return g;});
  const trendRows=windowValues.filter(v=>v.code===trend).sort((a,b)=>Date.parse(a.measuredAt)-Date.parse(b.measuredAt)),numbers=trendRows.map(v=>Number(v.value)),unit=trendRows[0]?.unit;
  printDocument({kind:"report",title:t.title,period:t.periods[chosenPeriod as Period],filters:kind==="all"?undefined:[t.kindFilter+": "+names[kind]],
   subject:[["Patient",named?.name??"—"],[lang==="fr"?"N° de dossier":"Hospital number",recordNumber(patient)],...(named?.dob?[[lang==="fr"?"Date de naissance":"Date of birth",showDate(named.dob,lang as Lang,"UTC")] as [string,string]]:[])],
   warnings:(Object.keys(sources) as SourceKey[]).filter(k=>sources[k].phase!=="ready"||sources[k].partial).map(k=>t.sources[k]+": "+(sources[k].phase==="ready"?t.phase.partial:t.phase[sources[k].phase])),
   sections:[
    {type:"table",title:t.timeline,columns:[{label:lang==="fr"?"Heure":"Time",width:12,nowrap:true},{label:t.what,width:27},{label:lang==="fr"?"Détails":"Details",width:31},{label:t.who,width:16},{label:t.state,width:14}],
     rows:days.flatMap(d=>d.entries).map(e=>[time(e),what(e),detail(e),e.kind==="observation"?"":who(e.actor),{text:state(e),alert:e.flag==="reaction"}]),groups,empty:all.length?t.timelineNoMatch:t.timelineEmpty},
    ...(numbers.length>1&&numbers.every(Number.isFinite)?[{type:"chart" as const,kind:"line" as const,title:measurementName(trend,lang)+(unit?" ("+unit+")":""),points:trendRows.map((v,i)=>({label:showTime(v.measuredAt).replace(/^(\S+?)[/-]\d{4}/,"$1"),value:numbers[i]}))}]:[]),
    {type:"table",title:t.vitals,columns:[t.measuredAt,t.measurement,t.value,t.state],rows:sortedValues.map(v=>[showTime(v.measuredAt),measurementName(v.code,lang),v.value+" "+v.unit,stateLabel(v.status,lang)]),empty:obsState?.message??t.vitalsEmpty}],
   record:{kind:"CARE_CHART",ref:patient}},lang as Lang);
 };
 return <DrawnFrame wrap={Dw2} variant="nt"><section className={styles.root} lang={lang} data-care-chart>
  <DrawnHead icon={ClipboardCheck} title={t.title} lead={t.intro} actions={uuid.test(patient)?<>
    <button type="button" className="nt-b" disabled={loading} onClick={()=>setReload(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
    <button type="button" className="nt-b" aria-haspopup="dialog" onClick={print}><Printer aria-hidden="true"/>{t.print}</button></>:undefined}/>
  {seeded&&<PatientContextBar idPrefix="cc" lang={lang as Lang} patient={patient} encounter={current?.encounterId??""} visitRequired={false} onChange={changePatient}/>}
  {uuid.test(patient)&&<>
   <div className={styles.controls}>
    <Field label={t.period} lang={lang as Lang}><select value={chosenPeriod} onChange={event=>{setNow(Date.now());setPeriod(event.target.value as Period);}}>
     {(PERIODS as readonly Period[]).filter(p=>p!=="visit"||current).map(p=><option key={p} value={p}>{t.periods[p as Period]}</option>)}
    </select></Field>
    <p className={styles.visitLine} role="status">
     {visits.phase==="ready"&&current&&<><Activity className="icon-md" aria-hidden="true"/>{t.visitNow}: <Badge tone={visitIsAdmission?"info":undefined}>{visitIsAdmission?t.admitted:stateLabel(current.stage,lang)}</Badge>{current.startedAt&&<> {t.startedAt} {showTime(current.startedAt)}</>}</>}
     {visits.phase==="ready"&&!current&&t.noVisit}
     {(visits.phase==="unavailable"||visits.phase==="off")&&t.visitsUnavailable}
     {(visits.phase==="denied"||visits.phase==="login")&&t.visitsDenied}
    </p>
   </div>
   <Panel title={t.sourcesTitle} icon={ListChecks}>
    <ul className={styles.sources} aria-live="polite">
     {(["medication","observation","nursing","transfusion"] as SourceKey[]).map(sourceLine)}
     <li data-source="other" data-source-phase="notsourced"><span className={styles.sourceName}><Stethoscope className="icon-md" aria-hidden="true"/>{t.sources.other}</span><Badge>{t.phase.notsourced}</Badge></li>
    </ul>
   </Panel>
   <Panel title={t.timeline} icon={ClipboardCheck}>
    <div className="nt-tabs" role="group" aria-label={t.kindFilter}>{kindTabs.map(k=><button key={k.key} id={"cc-kind-tab-"+k.key} type="button" className={"nt-chip"+(kind===k.key?" on":"")} aria-pressed={kind===k.key} onClick={()=>setKind(k.key)}>{k.label} <b>{k.count}</b></button>)}</div>
    <TabPanel idPrefix="cc-kind" tabKey={kind} active>
     {loading&&!all.length?<StateMessage kind="loading" message={t.loading}/>
      :!shown.length?<StateMessage kind="empty" message={all.length?t.timelineNoMatch:t.timelineEmpty}/>
      :days.map(d=><section key={d.day} className={styles.day} aria-labelledby={"cc-day-"+d.day}>
       <h3 id={"cc-day-"+d.day}>{showTime(d.entries[0].at).split(" ")[0]} <span className={styles.dayCount}>({d.entries.length} {t.dayEntries})</span></h3>
       <ol className={styles.entries}>{d.entries.map(entryView)}</ol>
      </section>)}
    </TabPanel>
   </Panel>
   <Panel title={t.vitals} icon={HeartPulse}>
    {!obsState&&codesPresent.length>0&&<div><Field label={t.trendFor} lang={lang as Lang}><select value={trend} onChange={event=>setTrendCode(event.target.value)}>
     {codesPresent.map(c=><option key={c.code} value={c.code}>{measurementName(c.code,lang)}</option>)}
    </select></Field></div>}
    {!obsState&&trend&&<VitalsTrendChart rows={windowValues.filter(v=>v.code===trend)} locale={lang as Lang}/>}
    <WorklistTable caption={t.vitals} columns={valueColumns} rows={sortedValues} rowKey={v=>v.id} clinical state={obsState}/>
   </Panel>
  </>}
 </section></DrawnFrame>;
}
