"use client";
/**
 * Reads and commands of the drawn results inbox. No new endpoint and no business rule: the reads of the doctor's old inbox
 * (lib/dashboards/doctor.mjs SOURCES labCritical, labResults, imagingResults) plus the documented reads that close its gaps:
 *  - To review / Critical: open critical laboratory values (/critical/open), verified laboratory orders (/orders/status/VERIFIED) with the
 *    latest released report of each (/orders/{id}/reports: not acknowledged = to review), verified imaging reports not yet acknowledged by
 *    their requester (/worklists/results). A laboratory order with an open critical value is one critical row.
 *  - Reviewed: laboratory reports acknowledged (same report reads) and acknowledged critical values (/critical).
 *  - Waiting: the doctor's own open laboratory items with no released report (/expected-results) and their imaging requests not yet verified
 *    (/worklists/requests, requester = the signed-in doctor).
 * Commands: critical acknowledge with read-back and the note, report acknowledge with the note, imaging report acknowledge, repeat laboratory
 * order. Each intent keeps one command id until a definite answer, so a retry after a lost reply records nothing twice.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {bff} from "../../../lib/clinical-bff";
import {imaging} from "../../../lib/imaging/client";
import {intentIds} from "../../../lib/uuid";
import {testNameMap,testLabel} from "../../../lib/consultation/lab-test-names.mjs";
import {announceQueueChanged} from "../../../lib/billing-and-cashier/queue-events";
import {fromResult,idFrom,type Outcome} from "../../consultation/drawer-commands";
import type {Phase} from "./kit";
import {getJson,id,limited,list,obj,phaseOf,pick,same,str,time,UUID} from "./reads";

export type Kind="lab"|"xray"|"us"|"heart";
export type CritValue={notificationId:string;analyte:string;value:string;unit:string};
export type Row={key:string;source:"lab"|"imaging";kind:Kind;patientId:string;encounterId:string;name:string;at:string|null;critical:boolean;reviewed:boolean;
 orderId:string;testCodes:string[];reportId:string|null;crits:CritValue[];
 requestId:string;versionId:string|null;procedureCode:string;
 ackBy:string|null;ackNote:string|null};
export type Waiting={key:string;patientId:string;name:string;at:string|null;dept:"lab"|"imaging";codes:string[]};
export type Src="critical"|"critAll"|"lab"|"reports"|"imaging"|"waitLab"|"waitImg";

/** The kind button of an imaging report from its modality (DICOM codes), as the old inbox did. */
export function imagingKind(modality:string):Kind{const m=modality.toUpperCase();return m==="US"?"us":m==="ECG"||m==="EKG"||m==="ECHO"||m==="HD"?"heart":"xray";}

const ORDERS_CAP=60;
export function useResults(me:string|null){
 const [rows,setRows]=useState<Row[]>([]),[waiting,setWaiting]=useState<Waiting[]>([]);
 const [phases,setPhases]=useState<Record<Src,Phase>>({critical:"reading",critAll:"reading",lab:"reading",reports:"reading",imaging:"reading",waitLab:"reading",waitImg:"reading"});
 const [names,setNames]=useState<Record<string,string>>({});
 const [imgRequests,setImgRequests]=useState<Record<string,unknown>[]|undefined>(undefined);
 const [round,setRound]=useState(0);
 const reload=useCallback(()=>setRound(n=>n+1),[]);
 useEffect(()=>{void bff<{versions?:unknown}>("lab","GET","config/TEST").then(r=>{if(r.ok)setNames(testNameMap(r.data?.versions));});},[]);

 useEffect(()=>{
  const ctl=new AbortController(),signal=ctl.signal,timer=setTimeout(()=>ctl.abort(),30000);
  let live=true;
  void (async()=>{
   const [co,ca,vo,ir,ex,lo,iq]=await Promise.all(["/api/lab/proxy/critical/open","/api/lab/proxy/critical","/api/lab/proxy/orders/status/VERIFIED","/api/imaging/proxy/worklists/results",
    "/api/lab/proxy/expected-results","/api/lab/proxy/orders","/api/imaging/proxy/worklists/requests"].map(u=>getJson(u,signal)));
   if(!live)return;
   const critOpen=list(co.body,["notifications"]),critAll=list(ca.body,["notifications"]),verified=list(vo.body,["orders"]),imgRes=list(ir.body,["items"]);
   const expected=list(ex.body,["items"]),labAll=list(lo.body,["orders"]),imgReq=list(iq.body,["items"]);
   const mine=(who:string)=>!me||!who||same(who,me);
   const labOrders=new Map<string,Record<string,unknown>>();
   for(const o of [...(labAll??[]),...(verified??[])]){const k=id(o,"orderId");if(k)labOrders.set(k,o);}
   const codes=(o:Record<string,unknown>|undefined)=>Array.isArray(o?.testCodes)?(o!.testCodes as unknown[]).filter((x):x is string=>typeof x==="string"):[];
   // laboratory: one row per verified order of this doctor whose latest report is released
   const lab=new Map<string,Row>();let reportsFailed=false;
   const vMine=(verified??[]).filter(o=>id(o,"orderId")&&id(o,"patientId")&&mine(pick(o,"orderingClinicianId"))).slice(0,ORDERS_CAP);
   await limited(vMine,6,async o=>{
    const orderId=id(o,"orderId");const g=await getJson("/api/lab/proxy/orders/"+orderId+"/reports",signal);
    const reps=g.status===200?list(g.body,["reports"]):null;
    if(!reps){reportsFailed=true;return;}
    const latest=[...reps].sort((a,b)=>Number(b.reportVersion??0)-Number(a.reportVersion??0))[0];
    if(!latest||!id(latest,"reportId"))return;
    const acked=!!time(latest.acknowledgedAt);
    lab.set(orderId,{key:"lab:"+orderId,source:"lab",kind:"lab",patientId:id(o,"patientId"),encounterId:id(o,"encounterId"),name:"",at:time(latest.releasedAt)??time(o.acceptedAt)??time(o.requestedAt),
     critical:false,reviewed:acked,orderId,testCodes:codes(o),reportId:id(latest,"reportId"),crits:[],requestId:"",versionId:null,procedureCode:"",
     ackBy:acked?pick(latest,"acknowledgedBy"):null,ackNote:acked?pick(latest,"acknowledgementNote")||null:null});
   });
   if(!live)return;
   const addCrit=(n:Record<string,unknown>,open:boolean)=>{
    const nid=id(n,"notificationId"),orderId=id(n,"orderId"),patientId=id(n,"patientId");if(!nid||!patientId)return;
    const cv:CritValue={notificationId:nid,analyte:pick(n,"analyteCode","testCode"),value:pick(n,"value"),unit:pick(n,"unit")};
    const existing=orderId?lab.get(orderId):undefined;
    if(open){
     if(existing){existing.critical=true;existing.reviewed=false;existing.crits.push(cv);existing.at=time(n.createdAt)??existing.at;return;}
     const o=orderId?labOrders.get(orderId):undefined;
     lab.set(orderId||nid,{key:"crit:"+nid,source:"lab",kind:"lab",patientId,encounterId:o?id(o,"encounterId"):"",name:"",at:time(n.createdAt),critical:true,reviewed:false,orderId,
      testCodes:o?codes(o):pick(n,"testCode")?[pick(n,"testCode")]:[],reportId:null,crits:[cv],requestId:"",versionId:null,procedureCode:"",ackBy:null,ackNote:null});
    }else if(!existing&&str(n.status)==="ACKNOWLEDGED"&&mine(pick(n,"acknowledgedBy"))){
     const o=orderId?labOrders.get(orderId):undefined;
     lab.set(orderId||nid,{key:"crit:"+nid,source:"lab",kind:"lab",patientId,encounterId:o?id(o,"encounterId"):"",name:"",at:time(n.acknowledgedAt)??time(n.createdAt),critical:true,reviewed:true,orderId,
      testCodes:o?codes(o):pick(n,"testCode")?[pick(n,"testCode")]:[],reportId:null,crits:[cv],requestId:"",versionId:null,procedureCode:"",ackBy:pick(n,"acknowledgedBy")||null,ackNote:null});
    }
   };
   for(const n of critOpen??[])addCrit(n,true);
   for(const n of critAll??[])addCrit(n,false);
   const img:Row[]=(imgRes??[]).filter(r=>id(r,"request_id","requestId")&&id(r,"patient_id","patientId")).map(r=>{
    const req=(imgReq??[]).find(q=>same(id(q,"requestId","request_id"),id(r,"request_id","requestId")));
    return {key:"img:"+id(r,"version_id","versionId"),source:"imaging",kind:imagingKind(pick(r,"modality_code","modalityCode")),patientId:id(r,"patient_id","patientId"),
     encounterId:req?id(req,"encounterId","encounter_id"):"",name:pick(r,"procedure_display","procedureDisplay"),at:time(r.verified_at??r.verifiedAt),
     critical:r.critical_finding===true||r.criticalFinding===true,reviewed:false,orderId:"",testCodes:[],reportId:null,crits:[],requestId:id(r,"request_id","requestId"),
     versionId:id(r,"version_id","versionId")||null,procedureCode:req?pick(req,"procedureCode","procedure_code"):"",ackBy:null,ackNote:null};});
   const all=[...lab.values(),...img].sort((a,b)=>Number(b.critical)-Number(a.critical)||(Date.parse(a.at??"")||0)-(Date.parse(b.at??"")||0));
   // waiting: own laboratory items without a report (one row per order) and own imaging requests not yet verified
   const wl=new Map<string,Waiting>();
   for(const it of expected??[]){const orderId=id(it,"orderId");if(!orderId||wl.has(orderId))continue;const o=labOrders.get(orderId);
    wl.set(orderId,{key:"wl:"+orderId,patientId:id(it,"patientId"),name:"",at:o?time(o.requestedAt):null,dept:"lab",codes:o?codes(o):[pick(it,"testCode")]});}
   const wi:Waiting[]=(imgReq??[]).filter(q=>id(q,"requestId","request_id")&&!q.cancelledAt&&!q.cancelled_at&&!["VERIFIED"].includes(pick(q,"lifecycleState","lifecycle_state"))&&(!me||same(pick(q,"requesterId","requester_id"),me)))
    .map(q=>({key:"wi:"+id(q,"requestId","request_id"),patientId:id(q,"patientId","patient_id"),name:pick(q,"procedureDisplay","procedure_display"),at:time(q.createdAt??q.created_at),dept:"imaging" as const,codes:[]}));
   setRows(all);setImgRequests(imgReq??undefined);setWaiting([...wl.values(),...wi].sort((a,b)=>(Date.parse(a.at??"")||0)-(Date.parse(b.at??"")||0)));
   setPhases({critical:phaseOf(co,critOpen),critAll:phaseOf(ca,critAll),lab:phaseOf(vo,verified),reports:reportsFailed?"failed":"ready",imaging:phaseOf(ir,imgRes),waitLab:phaseOf(ex,expected),waitImg:phaseOf(iq,imgReq)});
  })().finally(()=>clearTimeout(timer));
  return()=>{live=false;clearTimeout(timer);ctl.abort();};
 },[me,round]);

 const labName=useCallback((codes:string[])=>codes.map(c=>testLabel(c,names)).filter(Boolean).join(", "),[names]);
 const shown=rows.map(r=>r.source==="lab"?{...r,name:labName(r.testCodes)||r.crits[0]?.analyte||""}:r);
 const shownWaiting=waiting.map(w=>w.dept==="lab"?{...w,name:labName(w.codes)}:w);

 /* ---------- commands ---------- */
 const intents=useRef(intentIds());
 /** Acknowledge one result. Laboratory: each open critical value (read-back confirmed on the panel that shows the value, with the note), then the
  *  latest report (with the note). Imaging: the verified report version. Returns the outcomes; a step already done is not sent again. */
 const acknowledge=useCallback(async(r:Row,note:string):Promise<{ok:boolean;failed:Outcome<unknown>[];done:string[]}>=>{
  const failed:Outcome<unknown>[]=[],done:string[]=[];const n=note.trim().slice(0,400);const ok=()=>true;
  if(r.source==="lab"){
   for(const c of r.crits){
    const intent="crit "+c.notificationId+" "+n,commandId=intents.current.id(intent);
    const x=await bff<unknown>("lab","POST","critical/"+c.notificationId+"/acknowledge",{body:{commandId,readBackConfirmed:true,...(n?{note:n}:{})},idempotencyKey:commandId});
    intents.current.settle(intent,x.status);const o=fromResult(x,ok);if(o.kind==="saved")done.push(c.analyte);else failed.push(o);
   }
   if(r.reportId&&!failed.length){
    const intent="report "+r.reportId+" "+n,commandId=intents.current.id(intent);
    const x=await bff<unknown>("lab","POST","reports/"+r.reportId+"/acknowledge",{body:{commandId,...(n?{note:n}:{})},idempotencyKey:commandId});
    intents.current.settle(intent,x.status);const o=fromResult(x,ok);if(o.kind==="saved")done.push("report");else failed.push(o);
   }
  }else if(r.versionId){
   const intent="img "+r.versionId,commandId=intents.current.id(intent);
   const x=await imaging<unknown>("POST","reports/"+r.versionId+"/acknowledge",{commandId});
   intents.current.settle(intent,x.status);const o=fromResult(x,ok);if(o.kind==="saved")done.push("report");else failed.push(o);
  }
  if(done.length)announceQueueChanged();
  return {ok:!failed.length&&done.length>0,failed,done};
 },[]);
 /** The same laboratory tests again, on the same visit (the consultation's lab order call). */
 const repeatLab=useCallback(async(r:Row):Promise<Outcome<string>>=>{
  const order={patientId:r.patientId,encounterId:r.encounterId,priority:"ROUTINE",tests:[...r.testCodes]};
  const intent="lab "+JSON.stringify(order),commandId=intents.current.id(intent);
  const x=await bff<unknown>("lab","POST","orders",{body:{commandId,...order},idempotencyKey:commandId});
  intents.current.settle(intent,x.status);
  const o=fromResult(x,idFrom("id"));if(o.kind==="saved")announceQueueChanged();return o;
 },[]);
 return {rows:shown,waiting:shownWaiting,phases,reload,acknowledge,repeatLab,labName,imgRequests};
}

/* ---------- one result, for the panel ---------- */
export type Line={test:string;value:string;range:string;unit:string;flag:"normal"|"high"|"low"|"critical"|"outside"|"none"};
export type Detail={state:"reading"}|{state:"failed"}|{state:"ready";lines:Line[]|null;report:[string,string][]|null;earlier:{what:string;at:string}|"none"|"failed";encounterId:string};
const num=(v:unknown)=>typeof v==="number"?v:typeof v==="string"&&v.trim()&&Number.isFinite(Number(v))?Number(v):null;
function lineOf(x:Record<string,unknown>):Line{
 const v=x.valueNumeric!=null?String(x.valueNumeric):pick(x,"valueText","value")||"—";
 const lo=num(x.referenceLower),hi=num(x.referenceUpper),n=num(x.valueNumeric),i=str(x.interpretation);
 const flag:Line["flag"]=i.startsWith("CRITICAL")?"critical":i==="WITHIN_REFERENCE"?"normal":i==="OUTSIDE_REFERENCE"?(n!==null&&hi!==null&&n>hi?"high":n!==null&&lo!==null&&n<lo?"low":"outside"):"none";
 return {test:pick(x,"analyteCode","testCode"),value:v,range:lo!==null||hi!==null?[lo??"",hi??""].join(" – "):"",unit:pick(x,"unit"),flag};
}
/** Reads what the panel shows: the verified results (laboratory) or the latest verified report (imaging), and the earlier result of the same kind. */
export async function readDetail(r:Row,rowsImgRequests?:Record<string,unknown>[]):Promise<Detail>{
 if(r.source==="lab"){
  if(!r.orderId)return {state:"ready",lines:null,report:null,earlier:"none",encounterId:r.encounterId};
  const g=await getJson("/api/lab/proxy/orders/"+r.orderId+"/results");
  const res=g.status===200?list(g.body,["results"]):null;if(!res)return {state:"failed"};
  const lines=res.filter(x=>str(x.status)==="VERIFIED").map(lineOf);
  let earlier:{what:string;at:string}|"none"|"failed"="none";
  const h=await getJson("/api/lab/proxy/patients/"+r.patientId+"/orders");
  const hist=h.status===200?list(h.body,["orders"]):null;
  if(!hist)earlier="failed";
  else{
   const here=hist.find(o=>same(id(o,"orderId"),r.orderId)),at=Date.parse(str(here?.requestedAt))||Date.now();
   const prev=hist.filter(o=>!same(id(o,"orderId"),r.orderId)&&str(o.status)==="VERIFIED"&&(Date.parse(str(o.requestedAt))||0)<at
    &&Array.isArray(o.testCodes)&&(o.testCodes as unknown[]).some(c=>r.testCodes.includes(String(c)))).sort((a,b)=>Date.parse(str(b.requestedAt))-Date.parse(str(a.requestedAt)))[0];
   if(prev){
    const pr=await getJson("/api/lab/proxy/orders/"+id(prev,"orderId")+"/results");const pl=pr.status===200?list(pr.body,["results"]):null;
    if(!pl)earlier="failed";
    else{const first=pl.filter(x=>str(x.status)==="VERIFIED").map(lineOf).find(l=>lines.some(c=>c.test===l.test))??pl.filter(x=>str(x.status)==="VERIFIED").map(lineOf)[0];
     earlier=first?{what:first.test+" "+first.value+(first.unit?" "+first.unit:""),at:str(prev.requestedAt)}:"none";}
   }
  }
  return {state:"ready",lines,report:null,earlier,encounterId:r.encounterId||encounterOf(hist,r.orderId)};
 }
 if(!r.requestId)return {state:"failed"};
 const g=await imaging<Record<string,unknown>>("GET","requests/"+r.requestId);
 if(!g.ok||!same(id(obj(g.data),"requestId","request_id"),r.requestId))return {state:"failed"};
 const d=obj(g.data);
 const reps=(list(d.reports,[])??[]).filter(x=>pick(x,"status")==="VERIFIED").sort((a,b)=>Number(a.versionNo??a.version_no)-Number(b.versionNo??b.version_no));
 const rep=reps[reps.length-1];
 const report:[string,string][]|null=rep?[["findings",pick(rep,"findings")],["conclusion",pick(rep,"impression")]]:null;
 const code=pick(d,"procedureCode","procedure_code"),patient=r.patientId,created=Date.parse(pick(d,"createdAt","created_at"))||Date.now();
 const prev=(rowsImgRequests??[]).filter(q=>same(id(q,"patientId","patient_id"),patient)&&!same(id(q,"requestId","request_id"),r.requestId)&&pick(q,"procedureCode","procedure_code")===code
  &&pick(q,"lifecycleState","lifecycle_state")==="VERIFIED"&&(Date.parse(pick(q,"createdAt","created_at"))||0)<created).sort((a,b)=>Date.parse(pick(b,"createdAt","created_at"))-Date.parse(pick(a,"createdAt","created_at")))[0];
 return {state:"ready",lines:null,report,earlier:rowsImgRequests?prev?{what:pick(prev,"procedureDisplay","procedure_display"),at:pick(prev,"createdAt","created_at")}:"none":"failed",encounterId:id(d,"encounterId","encounter_id")};
}
function encounterOf(hist:Record<string,unknown>[]|null,orderId:string):string{const o=hist?.find(x=>same(id(x,"orderId"),orderId));return o?id(o,"encounterId"):"";}
export {UUID};
