"use client";
/**
 * Everything the doctor's own report states (My reports, 2-doctor.html), read from the services that keep it. Nothing is decided here: each
 * list says whether it was read, and whether it is the whole list, so the sheet can say so instead of passing a part off as the whole.
 *  - Of the chosen period: own totals (M10 my-work-totals), own prescriptions, laboratory and imaging orders (order search, kept to those the
 *    doctor ordered), own blood requests, own referrals, own documents (drafts included), own incidents.
 *  - Of the moment of printing: the queue, the results to review, the doctor's tasks, stays, follow-ups and handovers.
 */
import {readTwice} from "../../../../lib/read-again.mjs";
import {stillReading} from "../../../../lib/dashboards/report-reading.mjs";
import {useEffect,useMemo,useState} from "react";
import {SOURCES,parsePlacement,resultsToReview,type Placement,type Result} from "../../../../lib/dashboards/doctor.mjs";
import {QUEUE_API} from "../../../../lib/consultation/queue-client";
import type {Range} from "../../../statistics/periods";
import {MY_WORK_TOTALS_API,myWorkTotalsUrl,parseMyWorkTotals,periodBounds,type MyWorkTotals} from "../../../../lib/dashboards/my-work-totals";
import {facilityDay} from "../../../../lib/facility-format";
import {facilityToday} from "../../../../lib/facility-profile";
import {listIncidents,type IncidentRow} from "../../../../lib/nursing/incidents";
import {ownDocumentsUrl,parseOwnDocuments,type OwnDocument} from "../../../../lib/clinical-documents/own-documents";
import {useCurrentStaff} from "../../../app-shell/CurrentStaff";
import {parseBloodRequests} from "../OrdersPage";
import {useJsonRead,type ReadPhase} from "../DrawnMore";
import {parseFollowUps,parseWaitlist,type FollowUp,type Wait} from "./DoctorFollowUps";
import {activeDiagnoses} from "./DoctorInpatients";
import {useAllPages,type Row} from "./read-all";
import {useHomeRules} from "../../../../lib/consultation/home-rules";
import {useModuleOn} from "../../../../lib/app-shell/viewer-access";

export type Period="today"|"week"|"month";
export type ByWhen="AT_ONCE"|"TODAY"|"END_OF_SHIFT"|"HOSPITAL_POLICY";
/** The hospital settings of the report (V1177), sent with the totals; the drawn values until they are read. */
export type ReportRules={reviewTargetMinutes:number;criticalResultBy:ByWhen;overdueTaskBy:ByWhen;unsignedDocumentBy:ByWhen;openConsultationBy:ByWhen;incidentBy:ByWhen};
const DRAWN:ReportRules={reviewTargetMinutes:60,criticalResultBy:"AT_ONCE",overdueTaskBy:"TODAY",unsignedDocumentBy:"END_OF_SHIFT",openConsultationBy:"END_OF_SHIFT",incidentBy:"HOSPITAL_POLICY"};
type Totals=MyWorkTotals&{reviewedOnTime:number|null;rules:ReportRules;names:Record<string,string>};
const obj=(v:unknown):Row=>v&&typeof v==="object"&&!Array.isArray(v)?v as Row:{};
const s=(v:unknown)=>typeof v==="string"?v.trim():"";
export function parseTotals(body:unknown):Totals|null{
 const base=parseMyWorkTotals(body);if(!base)return null;
 const b=obj(body),n=obj(b.totals).resultsReviewedOnTime,r=obj(b.reportRules),by=(k:keyof ReportRules)=>(["AT_ONCE","TODAY","END_OF_SHIFT","HOSPITAL_POLICY"].includes(s(r[k]))?s(r[k]):DRAWN[k]) as ByWhen;
 return {...base,reviewedOnTime:typeof n==="number"&&n>=0?n:null,
  // the name the diagnosis was recorded with, by its code
  names:Object.fromEntries((Array.isArray(b.topDiagnoses)?b.topDiagnoses.map(obj):[]).filter(x=>s(x.display)).map(x=>[s(x.codeSystem)+s(x.code),s(x.display)])),
  rules:{reviewTargetMinutes:typeof r.reviewTargetMinutes==="number"?r.reviewTargetMinutes:DRAWN.reviewTargetMinutes,criticalResultBy:by("criticalResultBy"),overdueTaskBy:by("overdueTaskBy"),
   unsignedDocumentBy:by("unsignedDocumentBy"),openConsultationBy:by("openConsultationBy"),incidentBy:by("incidentBy")}};
}

/** The same totals for the period before: yesterday, or the same days of last week or last month. */
export function usePeriodBefore(range:Range|null,zone:string|null):MyWorkTotals|null{
 const b=range&&zone?{from:periodBounds("today",range.from,zone).from,to:periodBounds("today",range.to,zone).to,zone}:null;
 return useJsonRead<MyWorkTotals>(b?MY_WORK_TOTALS_API+"?"+new URLSearchParams(b).toString():null,parseMyWorkTotals).data;
}

export type QueueRow={patientId:string;encounterId:string|null;state:string;startedBy:string;startedAt:string|null;queuedAt:string|null;reason:string;priorityEn:string;priorityFr:string;priorityCode:string;emergency:boolean};
function parseQueueRows(body:unknown):QueueRow[]|null{
 const l=obj(body).entries;if(!Array.isArray(l))return null;
 return l.map(obj).filter(x=>s(x.patientId)).map(x=>({patientId:s(x.patientId).toLowerCase(),encounterId:s(x.encounterId).toLowerCase()||null,state:s(x.state),startedBy:s(x.startedBy).toLowerCase(),startedAt:s(x.startedAt)||null,
  queuedAt:s(x.queuedAt)||null,reason:s(x.reasonForVisit),priorityEn:s(x.priorityLabelEn),priorityFr:s(x.priorityLabelFr),priorityCode:s(x.priorityCode).toUpperCase(),emergency:x.emergency===true}));
}
export type Order={id:string;patientId:string;what:string;at:string;status:string};
type OrderPage={rows:(Order&{by:string})[];truncated:boolean;refused:boolean};
function parseOrders(body:unknown):OrderPage|null{
 const b=obj(body);if(!Array.isArray(b.items))return null;
 return {truncated:b.truncated===true,refused:Array.isArray(b.unavailable)&&b.unavailable.length>0,
  rows:b.items.map(obj).map(x=>({id:s(x.orderId),patientId:s(x.patientId).toLowerCase(),what:s(x.display)||s(x.code),at:s(x.orderedAt),status:s(x.status),by:s(x.orderedBy).toLowerCase()}))};
}
export type Stay={encounterId:string;patientId:string;startedAt:string|null};
function parseStays(body:unknown):Stay[]|null{
 const l=obj(body).items;if(!Array.isArray(l))return null;
 return l.map(obj).filter(x=>s(x.encounterId)&&(x.stage==="ACTIVE"||x.stage==="DISCHARGE_PLANNED")).map(x=>({encounterId:s(x.encounterId).toLowerCase(),patientId:s(x.patientId).toLowerCase(),startedAt:s(x.startedAt)||null}));
}
const source=(id:string)=>{const x=SOURCES.find(y=>y.id===id);if(!x)throw new Error("Unknown doctor read "+id);return x;};
const CRIT=source("labCritical"),LAB=source("labResults"),IMG=source("imagingResults"),IMG_CRIT=source("imagingCritical");
const pCrit=(b:unknown)=>CRIT.parse(b) as Result[]|null,pLab=(b:unknown)=>LAB.parse(b) as Result[]|null,pImg=(b:unknown)=>IMG.parse(b) as Result[]|null,pImgCrit=(b:unknown)=>IMG_CRIT.parse(b) as Result[]|null;
const pCount=(b:unknown)=>{const v=obj(b).referralsCreated;return typeof v==="number"&&v>=0?v:null;};

/** One GET per key, four at a time; a refusal or a failure is "unread", never "none". */
function usePerKey<T>(keys:readonly string[],url:(k:string)=>string,parse:(b:unknown)=>T|null,none:T):Record<string,T|"unread">{
 const [found,setFound]=useState<Record<string,T|"unread">>({});
 const key=[...new Set(keys)].sort().join(",");
 useEffect(()=>{
  if(!key)return;const c=new AbortController(),queue=key.split(",");
  const work=async()=>{for(let k=queue.shift();k&&!c.signal.aborted;k=queue.shift()){
   const id=k;let v:T|"unread"="unread";
   try{const r=await readTwice(()=>fetch(url(id),{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.any([c.signal,AbortSignal.timeout(10000)])}).catch(()=>new Response(null,{status:504})),{stopped:()=>c.signal.aborted});
    if(r.status===404)v=none;else if(r.ok)v=parse(await r.json())??"unread";}catch{/* unread */}
   if(!c.signal.aborted)setFound(p=>({...p,[id]:v}));
  }};
  for(let i=0;i<4;i++)void work();
  return()=>c.abort();
  // url and parse are fixed functions of this file
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key]);
 return found;
}
const placementUrl=(e:string)=>"/api/beds/proxy/placement/"+e,diagnosisUrl=(e:string)=>"/api/diagnoses/proxy/lineage/"+e;
const NO_PLACE:Placement={ward:null,bed:null,assignedAt:null};

/** Every document the doctor wrote in the period, page after page. */
function useOwnDocuments(from:string|null,to:string|null):{phase:ReadPhase;rows:OwnDocument[];complete:boolean}{
 const [state,setState]=useState<{phase:ReadPhase;rows:OwnDocument[];complete:boolean}>({phase:"reading",rows:[],complete:false});
 useEffect(()=>{
  // No period without the hospital time zone: nothing is being read, and the page must not say that it is.
  if(!from||!to){setState({phase:"off",rows:[],complete:false});return;}
  const c=new AbortController();setState(p=>({...p,phase:"reading"}));
  void (async()=>{
   const rows:OwnDocument[]=[];let complete=false;
   try{for(let page=0;page<20&&!complete;page++){
    const r=await readTwice(()=>fetch(ownDocumentsUrl({from,to,page,size:100}),{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.any([c.signal,AbortSignal.timeout(10000)])}).catch(()=>new Response(null,{status:504})),{stopped:()=>c.signal.aborted});
    if(c.signal.aborted)return;
    const b=r.ok?parseOwnDocuments(await r.json()):null;
    if(!b){setState({phase:r.status===401?"login":r.status===403||r.status===404?"denied":"failed",rows:[],complete:false});return;}
    rows.push(...b.items);complete=rows.length>=b.total||!b.items.length;
   }
   if(!c.signal.aborted)setState({phase:"ready",rows,complete});}catch{if(!c.signal.aborted)setState({phase:"failed",rows:[],complete:false});}
  })();
  return()=>c.abort();
 },[from,to]);
 return state;
}
function useOwnIncidents():{phase:ReadPhase;rows:IncidentRow[]}{
 const [state,setState]=useState<{phase:ReadPhase;rows:IncidentRow[]}>({phase:"reading",rows:[]});
 useEffect(()=>{let live=true;void listIncidents("mine").then(r=>{if(live)setState(r.rows?{phase:"ready",rows:r.rows}:{phase:r.status===401?"login":r.status===403||r.status===404?"denied":"failed",rows:[]});});return()=>{live=false;};},[]);
 return state;
}

/** One list of the report: read or not, whole or not. */
export type Listed<T>={ready:boolean;rows:T[];complete:boolean};
const DRAFTS_URL=ownDocumentsUrl({state:"draft",size:100});
const CLOSED_TASK=["PERFORMED","REVIEWED","CHECKED","NOT_DONE","CANCELLED"];
const READING_LIMIT_MS=6000;
const ACTIVE_PERIOD_LIMIT=200,FOLLOW_LIMIT=100;

export function useReportData(period:Period,day:string,zone:string|null){
 const me=(useCurrentStaff()??"").toLowerCase();
 const now=useMemo(()=>new Date(),[]),booking=useModuleOn("M02");
 const bounds=useMemo(()=>zone?periodBounds(period,day,zone):null,[period,day,zone]);
 const inside=(at:string|null|undefined)=>!!bounds&&!!at&&Date.parse(at)>=Date.parse(bounds.from)&&Date.parse(at)<Date.parse(bounds.to);
 const totals=useJsonRead<Totals>(myWorkTotalsUrl(period,day,zone),parseTotals);
 const refCount=useJsonRead(bounds?"/api/referrals/proxy/my-totals?"+new URLSearchParams(bounds).toString():null,pCount);
 const orderUrl=(kind:string)=>bounds?"/api/beds/proxy/order-search?"+new URLSearchParams({kind,from:bounds.from.slice(0,10),limit:String(ACTIVE_PERIOD_LIMIT)}).toString():null;
 const rx=useJsonRead(orderUrl("medication"),parseOrders),lab=useJsonRead(orderUrl("lab"),parseOrders),img=useJsonRead(orderUrl("imaging"),parseOrders);
 const own=(r:{phase:ReadPhase;data:OrderPage|null}):Listed<Order>=>({ready:r.phase==="ready"&&!r.data?.refused,rows:(r.data?.rows??[]).filter(o=>!!me&&o.by===me&&inside(o.at)),complete:!r.data?.truncated});
 const blood=useJsonRead("/api/blood-bank/proxy/requests?limit=200",parseBloodRequests);
 const bloodRows=(blood.data??[]).filter(b=>!!me&&b.requestedBy?.toLowerCase()===me&&inside(b.createdAt));
 const referrals=useAllPages("/api/referrals/proxy/page?limit=100","items","nextCursor","after");
 // The facility's page says who wrote each referral (creator_id); one without it is never presented as the doctor's own.
 const marked=referrals.rows.length===0||referrals.rows.some(r=>s(r.creator_id));
 const refRows=referrals.rows.filter(r=>!!me&&s(r.creator_id).toLowerCase()===me&&inside(s(r.created_at)));
 const queue=useJsonRead<QueueRow[]>(QUEUE_API,parseQueueRows);
 const crit=useJsonRead<Result[]>(CRIT.url(now),pCrit),labRes=useJsonRead<Result[]>(LAB.url(now),pLab),imgRes=useJsonRead<Result[]>(IMG.url(now),pImg),imgCrit=useJsonRead<Result[]>(IMG_CRIT.url(now),pImgCrit);
 const results=resultsToReview({labCritical:(crit.data??[]).filter(r=>r.status==="OPEN"||r.status===""),labResults:labRes.data??[],imagingResults:imgRes.data??[],imagingCritical:imgCrit.data??[]});
 const resultReads=[crit.phase,labRes.phase,imgRes.phase,imgCrit.phase];
 const tasks=useAllPages("/api/nursing/proxy/my-tasks?limit=100","tasks","nextAfter","after");
 const openTasks=tasks.rows.filter(x=>!CLOSED_TASK.includes(s(x.status).toUpperCase()));
 const stays=useJsonRead<Stay[]>("/api/beds/proxy/encounter-worklist-my-stays",parseStays);
 const places=usePerKey<Placement>((stays.data??[]).map(x=>x.encounterId),placementUrl,parsePlacement,NO_PLACE);
 // An inpatient is a stay with a bed; a stay whose place could not be read keeps its row and says so.
 const placing=(stays.data??[]).some(x=>!(x.encounterId in places));
 const wards=(stays.data??[]).map(x=>({...x,place:places[x.encounterId]})).filter(x=>x.place==="unread"||(!!x.place&&!!(x.place.bed||x.place.ward)));
 const documents=useOwnDocuments(bounds?.from??null,bounds?.to??null);
 // What is not signed yet, whatever its day: it still has to be finished.
 const drafts=useJsonRead(DRAFTS_URL,parseOwnDocuments);
 const signedVisits=documents.rows.filter(d=>d.status==="SIGNED"||d.status==="AMENDED");
 const diagnoses=usePerKey<string[]>([...wards.map(w=>w.encounterId),...signedVisits.map(d=>d.encounterId.toLowerCase())],diagnosisUrl,activeDiagnoses,[]);
 const incidents=useOwnIncidents();
 const handovers=useJsonRead<Row[]>("/api/nursing/proxy/handovers?scope=mine&limit=100",pHandovers);
 // Follow-ups counted exactly as the Follow-ups page counts them: the waitlist entry and its follow-up are one row.
 const waits=useJsonRead<Wait[]>(booking?"/api/scheduling/proxy/waitlist/page?limit=100":null,parseWaitlist);
 const {reasonLookbackDays}=useHomeRules(),[start]=useState(()=>Date.now()),since=facilityDay(start-reasonLookbackDays*86400000,zone);
 const fus=useJsonRead<FollowUp[]>(booking?"/api/scheduling/proxy/follow-ups?limit=100&from="+since:null,parseFollowUps);
 const follow=useMemo(()=>{
  const dayOf=(v:string|null)=>v?facilityDay(v,zone):"",today=facilityToday();
  const list=(waits.data??[]).filter(w=>w.status!=="CANCELLED"),taken=new Set(list.map(w=>w.patientId+"|"+dayOf(w.from??w.createdAt)));
  const alone=(fus.data??[]).filter(f=>f.status!=="CANCELLED"&&f.stands!=="CANCELLED"&&!taken.has(f.patientRef+"|"+f.dueOn));
  const reasonOf=(w:Wait)=>(fus.data??[]).find(f=>f.patientRef===w.patientId&&f.status==="OPEN")?.reason??"";
  const due=[...list.filter(w=>(w.status==="WAITING"||w.status==="OFFERED")&&dayOf(w.from)===today).map(w=>({patientId:w.patientId,purpose:reasonOf(w),due:today,state:w.status})),
   ...alone.filter(f=>f.dueOn===today&&f.stands!=="BOOKED"&&f.stands!=="DONE").map(f=>({patientId:f.patientRef as string|null,purpose:f.reason,due:f.dueOn,state:f.stands}))];
  const missed=list.filter(w=>w.status==="WAITING"&&!!w.until&&Date.parse(w.until)<now.getTime()).length+alone.filter(f=>f.stands==="MISSED").length;
  return {due,missed};
 },[waits.data,fus.data,zone,now]);
 const followReady=waits.phase==="ready"&&fus.phase==="ready";
 // Until every read has answered, the page says it is reading; after that an unread list is said to be unread. One slow list never keeps the
 // whole report away: after READING_LIMIT_MS the sheet is shown, a list still missing is named as not read, and it fills in when it arrives.
 const [late,setLate]=useState(false);
 useEffect(()=>{setLate(false);const timer=setTimeout(()=>setLate(true),READING_LIMIT_MS);return()=>clearTimeout(timer);},[bounds]);
 const reading=stillReading([totals.phase,refCount.phase,rx.phase,lab.phase,img.phase,blood.phase,referrals.phase,queue.phase,...resultReads,tasks.phase,stays.phase,documents.phase,incidents.phase,handovers.phase,drafts.phase,waits.phase,fus.phase],placing,late);
 return {me,now,bounds,totals,reading,
  referralsCount:refCount.phase==="ready"?refCount.data:null,
  rx:own(rx),lab:own(lab),img:own(img),
  blood:{ready:blood.phase==="ready",rows:bloodRows,complete:(blood.data??[]).length<200},
  referrals:{ready:referrals.phase==="ready"&&marked,rows:refRows,complete:referrals.complete},
  queue:{ready:queue.phase==="ready",rows:queue.data??[],complete:true},
  results:{ready:resultReads.some(p=>p==="ready"),rows:results,complete:resultReads.every(p=>p==="ready")},
  tasks:{ready:tasks.phase==="ready",rows:openTasks,complete:tasks.complete},
  wards:{ready:stays.phase==="ready"&&!placing,rows:wards,complete:true},
  diagnoses,drafts:{ready:drafts.phase==="ready",rows:drafts.data?.items??[],total:drafts.data?.total??0,complete:(drafts.data?.total??0)<=(drafts.data?.items.length??0)},documents:{ready:documents.phase==="ready",rows:documents.rows,complete:documents.complete},signedVisits,
  incidents:{ready:incidents.phase==="ready",rows:incidents.rows.filter(i=>inside(i.createdAt)||i.status!=="CLOSED"),complete:true},
  handovers:{ready:handovers.phase==="ready",rows:(handovers.data??[]).filter(h=>inside(s(h.submittedAt))),complete:(handovers.data??[]).length<100},
  follow:{ready:followReady,rows:follow.due,missed:followReady?follow.missed:null,complete:(waits.data??[]).length<FOLLOW_LIMIT&&(fus.data??[]).length<FOLLOW_LIMIT}};
}
function pHandovers(body:unknown):Row[]|null{const l=obj(body).handovers;return Array.isArray(l)?l.map(obj):null;}
export type ReportData=ReturnType<typeof useReportData>;
