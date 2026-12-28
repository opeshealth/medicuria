"use client";
/** All reads of the doctor's home and lists: queue, patients, results, beds, follow-ups, through the existing proxies. Reads only. Each read keeps its
 * own state, so one refused or failed list never hides the others or reads as empty. */
import {readOpenAlerts} from "../../../lib/nursing/patient-alerts.mjs";
import {useEffect,useMemo,useRef,useState} from "react";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {cachedGetJson,setRequestCacheScope} from "../../../lib/request-cache.mjs";
import {fetchTwice} from "../../../lib/read-again.mjs";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {LIMITS,SOURCES,homePatients,localDay,navigable,notReviewed,parseAllergies,parseName,parsePlacement,patientsToName,pool,readPhase,sourceUrl,viewSources,
 type Allergy,type Data,type DoctorView,type PatientName,type Phase,type Placement,type Result,type SourceId} from "../../../lib/dashboards/doctor.mjs";

export type Loaded=Phase|"loading"|"off";
/** A patient detail: the value, "denied"/"unavailable" when the read failed, undefined while loading. */
export type Detail<T>=T|"denied"|"unavailable"|undefined;
export type DoctorData={
 phases:Record<SourceId,Loaded>;data:Data;
 names:Record<string,Detail<PatientName>>;namesConnected:boolean;
 placements:Record<string,Placement|null|"unavailable">;allergies:Record<string,Detail<Allergy>>;allergiesConnected:boolean;
 /** True once the name, bed and allergy lookups of the current read have all answered: a detail still missing then falls back, it is not "loading". */
 settled:boolean;
 updatedAt:Date|null;refresh:()=>void;
 /** Names the consultation queue panel read for its own rows (the home adds them from the queue's read; never read twice). */
 queueNames?:Record<string,{name:string|null;loading:boolean}>;
 /** The queue rows as the queue panel read them (acuity included), for the "Acuity of those waiting" chart. */
 queueEntries?:{state:string;emergency?:boolean;priorityCode?:string|null;priorityLabelEn?:string|null;priorityLabelFr?:string|null}[];
};

/** One bounded same-origin GET, asked once more when a slow service gave no answer. Never throws; offline, network and parse failures are status 0. */
export async function getJson(url:string,signal:AbortSignal):Promise<{status:number;body:unknown}>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {status:0,body:null};
 const {status,body}=await fetchTwice(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal});
 return status<200||status>299?{status,body:null}:body===null?{status:0,body:null}:{status,body};
}
/** Patient details shared across panels and quick revisits: names change rarely; a bed may change, so it is kept shorter than the 30-second refresh.
 * Allergy flags are safety data and are never kept: identical reads on the way are only shared. */
const NAME_TTL_MS=30_000,PLACEMENT_TTL_MS=25_000,ALLERGY_TTL_MS=0;
/** Slow lists of the home that only add a line to "Needs attention" (measured 22 December: referrals 3.3 s, triage queue 2.8 s). */
const LATER:readonly SourceId[]=["medication","referrals","triage"],LATER_WAIT_MS=3000;
/** Lists the home draws only as a chart: the day's appointments. The timer reads them once a minute, not every 30 seconds. One that has not answered, or
 * failed, is asked again at the next beat; a refresh by the person, another day or another person always reads them. */
const EACH_MINUTE:readonly SourceId[]=["clinic"],STILL_NEW_MS=45_000;
const failed=(status:number)=>status===401||status===403||status===404?"denied" as const:"unavailable" as const;

/** The instant whose calendar day the day lists (clinic, theatre) read: noon of a chosen YYYY-MM-DD day, or now. */
export function dayInstant(day?:string|null,zone?:string|null):Date{
 if(typeof day==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(day)){const [y,m,d]=day.split("-").map(Number);const at=zone?new Date(Date.UTC(y,m-1,d,12)):new Date(y,m-1,d,12);if(!Number.isNaN(at.getTime()))return at;}
 return new Date();
}

/**
 * Reads every panel the session may open, then enriches the rows with names (M01), beds (M04) and allergy flags (M07).
 * Restarts when the user, facility, module statuses or a refresh change; an aborted read never writes state.
 * `view` limits the reads to what the page draws: the home and "Notes to sign" show no bed or allergy flag, so none is read for them, and the
 * home reads only the names of the results it shows (the queue panel names its own rows).
 * `day` (YYYY-MM-DD, from the home's date control) moves the day lists to that day; every other list is "now".
 */
export function useDoctorData(state:ShellState,day?:string|null,view:DoctorView="lists",/** Resolves when the page's first list (the home's queue) has answered: the lists of LATER start then. */first?:Promise<void>):DoctorData{
 // The shared reads belong to this user, facility and session. Set before the panels inside this page start theirs; in the browser only.
 const scope=[state.scopeKey,state.user,state.facility].join("|");
 if(typeof window!=="undefined")setRequestCacheScope(scope);
 const sources=useMemo(()=>viewSources(state.statuses,view),[state.statuses,view]);
 const key=[state.scopeKey,state.user,state.facility,...sources.map(s=>s.id)].join("|");
 const offPhases=()=>Object.fromEntries(SOURCES.map(s=>[s.id,sources.includes(s)?"loading":"off"])) as Record<SourceId,Loaded>;
 const [phases,setPhases]=useState<Record<SourceId,Loaded>>(offPhases);
 const [data,setData]=useState<Data>({});
 const [names,setNames]=useState<Record<string,Detail<PatientName>>>({});
 const [placements,setPlacements]=useState<Record<string,Placement|null|"unavailable">>({});
 const [allergies,setAllergies]=useState<Record<string,Detail<Allergy>>>({});
 const [updatedAt,setUpdatedAt]=useState<Date|null>(null);
 const [settled,setSettled]=useState(false);
 const [tick,setTick]=useState(0);
 const namesConnected=navigable(state.statuses.M01),allergiesConnected=navigable(state.statuses.M07);
 const shown=useRef("");
 /** True when the person pressed Refresh: patient details are then read again instead of coming from memory. */
 const forced=useRef(false);
 /** True when the timer asked for this read; and when each slow list last answered. */
 const timed=useRef(false),answeredAt=useRef<Partial<Record<SourceId,number>>>({}),answeredFor=useRef("");
 useAutoRefresh(()=>{timed.current=true;setTick(n=>n+1);});
 const zone=useFacilityProfile().timeZone??null;
 // The lists are read again when the hospital's zone arrives only if its day is not the one already read.
 const dayFrom=localDay(dayInstant(day,zone),zone).from;
 useEffect(()=>{
  const controller=new AbortController(),signal=controller.signal,now=dayInstant(day,zone),fresh=forced.current,byTimer=timed.current&&!fresh;
  forced.current=false;timed.current=false;
  if(!byTimer||answeredFor.current!==key+"|"+dayFrom)answeredAt.current={};
  answeredFor.current=key+"|"+dayFrom;
  setRequestCacheScope(scope);
  // A refresh of the same session keeps what is on screen until each new answer arrives; a new session starts empty.
  if(shown.current!==key){shown.current=key;setPhases(offPhases());setData({});setNames({});setPlacements({});setAllergies({});setSettled(false);}
  // Names are read once per refresh. On the home the names behind a critical or ready result are asked for as soon as that list arrives: they used
  // to wait for the slowest of all lists, and a critical result stood there without its patient.
  const asked=new Set<string>();
  const readNames=(ids:string[])=>pool(ids.filter(id=>!asked.has(id)&&!!asked.add(id)),LIMITS.concurrency,async id=>{
   const r=await cachedGetJson("/api/registry/proxy/read/"+id,{signal,ttlMs:NAME_TTL_MS,fresh});
   const v=r.status===200?parseName(r.body)??"unavailable":failed(r.status);
   if(!signal.aborted)setNames(n=>({...n,[id]:v}));
  });
  const early:Promise<unknown>[]=[];
  // The home: the queue and the critical results are asked for first. The three slow lists behind single lines of "Needs attention" follow, so they
  // never hold a connection or a database reader the queue is waiting for; they start by themselves after LATER_WAIT_MS at the latest.
  const turn=view==="home"&&first?Promise.race([first,new Promise<void>(go=>setTimeout(go,LATER_WAIT_MS))]):null;
  void (async()=>{
   // What this doctor already reviewed leaves My work as it leaves the Results inbox. A failed read hides nothing: every result then stays.
   const reviews=sources.some(s=>s.id==="labResults")?getJson("/api/beds/proxy/result-reviews",signal):null;
   const results=await Promise.all(sources.map(async source=>{
    if(view==="home"&&EACH_MINUTE.includes(source.id)&&Date.now()-(answeredAt.current[source.id]??0)<STILL_NEW_MS)return [source.id,null] as const;
    if(turn&&LATER.includes(source.id)){await turn;if(signal.aborted)return [source.id,null] as const;}
    const {status,body}=await getJson(sourceUrl(source,now,zone),signal);
    let rows=status>=200&&status<300?source.parse(body):null;
    if(rows&&reviews&&source.id==="labResults")rows=notReviewed(rows as Result[],(await reviews).body);
    // The alerts come oldest first, 50 at a time: a new critical one may stand on a later page. Not all read: the first ones stay, and the list is said to be unread.
    let whole=true;
    if(rows&&source.id==="alerts"&&(body as {nextCursor?:unknown}).nextCursor){const items=await readOpenAlerts((u,i)=>fetch(u,{...i,signal}));if(items)rows=source.parse({items});else whole=false;}
    const phase=readPhase(status,whole?rows:null);
    if(!signal.aborted&&rows&&whole)answeredAt.current[source.id]=Date.now();
    if(!signal.aborted){setPhases(p=>({...p,[source.id]:phase}));if(rows!==null)setData(d=>({...d,[source.id]:rows}));}
    if(!signal.aborted&&rows&&view==="home"&&namesConnected&&(source.id==="labCritical"||source.id==="imagingResults"||source.id==="imagingCritical"||source.id==="labResults"))
     early.push(readNames(patientsToName(homePatients({[source.id]:rows} as Data))));
    return [source.id,rows] as const;
   }));
   if(signal.aborted)return;
   setUpdatedAt(new Date());
   const got=Object.fromEntries(results.filter(([,rows])=>rows)) as Data;
   // The visits assigned to this clinician come first, so their beds, names and allergies are read even in a large census.
   const seenVisit=new Set<string>();
   const active=[...(got.assigned??[]),...(got.encounters??[])].filter(e=>(e.stage==="ACTIVE"||e.stage==="DISCHARGE_PLANNED")&&!seenVisit.has(e.encounterId)&&!!seenVisit.add(e.encounterId)).slice(0,LIMITS.patients);
   const jobs:Promise<unknown>[]=[...early];
   // Beds: one placement read per active encounter in care scope. 404 = no active bed; any other failure is unknown, never "no bed".
   jobs.push(pool(active,LIMITS.concurrency,async e=>{
    const r=await cachedGetJson("/api/beds/proxy/placement/"+e.encounterId,{signal,ttlMs:PLACEMENT_TTL_MS,fresh});
    if(!signal.aborted)setPlacements(p=>({...p,[e.encounterId]:r.status===200?parsePlacement(r.body):r.status===404?null:"unavailable"}));
   }));
   if(allergiesConnected){
    const ids=[...new Set(active.map(e=>e.patientId))];
    jobs.push(pool(ids,LIMITS.concurrency,async id=>{
     const r=await cachedGetJson("/api/allergies/proxy/summary/"+id,{signal,ttlMs:ALLERGY_TTL_MS,fresh});
     const v=r.status===200?parseAllergies(r.body)??"unavailable":failed(r.status);
     if(!signal.aborted)setAllergies(a=>({...a,[id]:v}));
    }));
   }
   if(namesConnected){
    const ids=patientsToName(view==="home"?homePatients(got):[active,got.labCritical,got.imagingResults,got.imagingCritical,got.triage,got.theatre,got.clinic,got.notes,got.labResults,got.medication,got.reassessment,got.referrals]);
    jobs.push(readNames(ids));
   }
   await Promise.all(jobs);
   if(!signal.aborted)setSettled(true);
  })();
  return ()=>controller.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,tick,dayFrom]);
 return {phases,data,names,namesConnected,placements,allergies,allergiesConnected,settled,updatedAt,refresh:()=>{forced.current=true;setTick(n=>n+1);}};
}
