"use client";
/**
 * Reads and commands of the drawn orders page. The reads of the old OrdersPage (medication worklist, laboratory orders, imaging request
 * worklist), kept to the orders the signed-in doctor placed when the row names who ordered it ("Everything you ordered"):
 *  - prescriptions: /api/medication/proxy/worklist (prescriberId); the panel reads the order (detail/{id}) for its version and pharmacy steps;
 *  - laboratory: /api/lab/proxy/orders (orderingClinicianId, testCodes, encounterId, status, version);
 *  - imaging: /api/imaging/proxy/worklists/requests (requesterId, lifecycleState, version, cancelledAt).
 * Commands, each with one command id per intent until a definite answer (a retry records nothing twice):
 *  - cancel a prescription (transition CANCEL) or stop it (transition DISCONTINUE), with the version read on the panel;
 *  - cancel a laboratory order (orders/{id}/cancel) or an imaging request (requests/{id}/cancel), with the version on the row;
 *  - order the same laboratory tests again on the same visit (the consultation's lab order call).
 * The service decides what is legal; a refusal is returned, never shown as done.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {bff} from "../../../lib/clinical-bff";
import {imaging} from "../../../lib/imaging/client";
import {medicationCall} from "../../../lib/medication/client";
import {intentIds} from "../../../lib/uuid";
import {testNameMap,testLabel} from "../../../lib/consultation/lab-test-names.mjs";
import {announceQueueChanged} from "../../../lib/billing-and-cashier/queue-events";
import {asCode} from "../../lab/lab-text";
import {fromResult,idFrom,type Outcome} from "../../consultation/drawer-commands";
import type {Phase} from "../results/kit";
import {getJson,id,list,obj,phaseOf,pick,same,time} from "../results/reads";

export type OKind="rx"|"lab"|"img";
/** Where an order has got: step 0–3 on the drawn steps, or an end state. */
export type Progress={step:number;end:null|"cancelled"|"stopped"|"onHold"|"notSent"|"recollect"};
export type Order={key:string;kind:OKind;id:string;patientId:string;encounterId:string;name:string;status:string;at:string|null;version:number|null;by:string;testCodes:string[];progress:Progress};

export function rxProgress(status:string,fulfilment?:Record<string,unknown>[]):Progress{
 if(status==="CANCELLED")return {step:-1,end:"cancelled"};
 if(status==="DISCONTINUED")return {step:-1,end:"stopped"};
 if(status==="HELD")return {step:0,end:"onHold"};
 if(status==="DRAFT")return {step:-1,end:"notSent"};
 if(status==="COMPLETED")return {step:3,end:null};
 const f=fulfilment??[];
 return {step:f.some(x=>time(x.handedOverAt))?3:f.some(x=>pick(x,"decision"))?2:f.length?1:0,end:null};
}
export function labProgress(status:string):Progress{
 if(status==="CANCELLED")return {step:-1,end:"cancelled"};
 if(status==="RECOLLECT_REQUIRED")return {step:1,end:"recollect"};
 return {step:status==="VERIFIED"?3:["COLLECTED","RECEIVED","PROCESSED"].includes(status)?2:status==="ACCEPTED"?1:0,end:null};
}
export function imgProgress(state:string,cancelled:boolean):Progress{
 if(cancelled)return {step:-1,end:"cancelled"};
 return {step:state==="VERIFIED"?3:state==="ACQUIRED"||state==="REPORTED"?2:state==="SCHEDULED"?1:0,end:null};
}
const intOf=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)?v:null;
/** The doctor's written reason as the reason code the services accept (upper case words joined by "_", at most 64 letters), or null. */
export function reasonCodeOf(text:string):string|null{const c=asCode(text).replace(/^[_0-9]+/,"").slice(0,64).replace(/_+$/,"");return /^[A-Z][A-Z0-9_]{2,63}$/.test(c)?c:null;}

export function useOrders(me:string|null){
 const [orders,setOrders]=useState<Order[]>([]),[names,setNames]=useState<Record<string,string>>({});
 const [phases,setPhases]=useState<Record<OKind,Phase>>({rx:"reading",lab:"reading",img:"reading"});
 const [round,setRound]=useState(0);const reload=useCallback(()=>setRound(n=>n+1),[]);
 useEffect(()=>{void bff<{versions?:unknown}>("lab","GET","config/TEST").then(r=>{if(r.ok)setNames(testNameMap(r.data?.versions));});},[]);
 useEffect(()=>{
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),30000);let live=true;
  void (async()=>{
   const [rg,lg,ig]=await Promise.all(["/api/medication/proxy/worklist","/api/lab/proxy/orders","/api/imaging/proxy/worklists/requests"].map(u=>getJson(u,ctl.signal)));
   if(!live)return;
   const rx=list(rg.body,["items"]),lab=list(lg.body,["orders"]),img=list(ig.body,["items"]);
   const mine=(who:string)=>!me||!who||same(who,me);
   const out:Order[]=[
    ...(rx??[]).filter(o=>id(o,"orderId")&&id(o,"patientId")&&mine(pick(o,"prescriberId"))).map(o=>({key:"rx:"+id(o,"orderId"),kind:"rx" as const,id:id(o,"orderId"),patientId:id(o,"patientId"),
     encounterId:id(o,"encounterId"),name:pick(o,"medication"),status:pick(o,"status"),at:time(o.createdAt)??time(o.updatedAt),version:intOf(o.version),by:pick(o,"prescriberId"),testCodes:[],progress:rxProgress(pick(o,"status"))})),
    ...(lab??[]).filter(o=>id(o,"orderId")&&id(o,"patientId")&&mine(pick(o,"orderingClinicianId"))).map(o=>({key:"lab:"+id(o,"orderId"),kind:"lab" as const,id:id(o,"orderId"),patientId:id(o,"patientId"),
     encounterId:id(o,"encounterId"),name:"",status:pick(o,"status"),at:time(o.requestedAt),version:intOf(o.version),by:pick(o,"orderingClinicianId"),
     testCodes:Array.isArray(o.testCodes)?(o.testCodes as unknown[]).filter((x):x is string=>typeof x==="string"):[],progress:labProgress(pick(o,"status"))})),
    ...(img??[]).filter(o=>id(o,"requestId","request_id")&&id(o,"patientId","patient_id")&&mine(pick(o,"requesterId","requester_id"))).map(o=>({key:"img:"+id(o,"requestId","request_id"),kind:"img" as const,
     id:id(o,"requestId","request_id"),patientId:id(o,"patientId","patient_id"),encounterId:id(o,"encounterId","encounter_id"),name:pick(o,"procedureDisplay","procedure_display")||pick(o,"modalityCode","modality_code"),
     status:pick(o,"lifecycleState","lifecycle_state"),at:time(o.createdAt??o.created_at),version:intOf(o.version),by:pick(o,"requesterId","requester_id"),testCodes:[],
     progress:imgProgress(pick(o,"lifecycleState","lifecycle_state"),!!(o.cancelledAt??o.cancelled_at))})),
   ].sort((a,b)=>(Date.parse(b.at??"")||0)-(Date.parse(a.at??"")||0));
   setOrders(out);setPhases({rx:phaseOf(rg,rx),lab:phaseOf(lg,lab),img:phaseOf(ig,img)});
  })().finally(()=>clearTimeout(timer));
  return()=>{live=false;clearTimeout(timer);ctl.abort();};
 },[me,round]);
 const shown=orders.map(o=>o.kind==="lab"?{...o,name:o.testCodes.map(c=>testLabel(c,names)).filter(Boolean).join(", ")}:o);

 const intents=useRef(intentIds());
 /** Cancel (or, for a dispensed prescription, stop) one order with the doctor's reason. */
 const cancel=useCallback(async(o:Order,reasonCode:string,stop:boolean,rxVersion:number|null):Promise<Outcome<true>>=>{
  const ok=()=>true as const;let out:Outcome<true>;
  if(o.kind==="rx"){
   const body={ifVersion:rxVersion,action:stop?"DISCONTINUE":"CANCEL",reasonCode};
   const intent="rx "+o.id+" "+JSON.stringify(body),commandId=intents.current.id(intent);
   const r=await medicationCall<unknown>("POST","transition/"+o.id,{commandId,...body,effectiveAt:new Date().toISOString()});
   intents.current.settle(intent,r.status);out=fromResult(r,ok);
  }else if(o.kind==="lab"){
   const body={reasonCode,...(o.version!==null?{expectedVersion:o.version}:{})};
   const intent="lab "+o.id+" "+JSON.stringify(body),commandId=intents.current.id(intent);
   const r=await bff<unknown>("lab","POST","orders/"+o.id+"/cancel",{body:{commandId,...body},idempotencyKey:commandId});
   intents.current.settle(intent,r.status);out=fromResult(r,ok);
  }else{
   const body={reasonCode,expectedVersion:o.version};
   const intent="img "+o.id+" "+JSON.stringify(body),commandId=intents.current.id(intent);
   const r=await imaging<unknown>("POST","requests/"+o.id+"/cancel",{commandId,...body});
   intents.current.settle(intent,r.status);out=fromResult(r,ok);
  }
  if(out.kind==="saved")announceQueueChanged();
  return out;
 },[]);
 const orderLabAgain=useCallback(async(o:Order):Promise<Outcome<string>>=>{
  const order={patientId:o.patientId,encounterId:o.encounterId,priority:"ROUTINE",tests:[...o.testCodes]};
  const intent="again "+JSON.stringify(order),commandId=intents.current.id(intent);
  const r=await bff<unknown>("lab","POST","orders",{body:{commandId,...order},idempotencyKey:commandId});
  intents.current.settle(intent,r.status);const out=fromResult(r,idFrom("id"));if(out.kind==="saved")announceQueueChanged();return out;
 },[]);
 return {orders:shown,phases,reload,cancel,orderLabAgain};
}

/** The prescription as the medication service holds it now: version (needed to change it) and the pharmacy steps. */
export async function readRx(orderId:string):Promise<{version:number;status:string;progress:Progress;at:string|null}|null>{
 const r=await medicationCall<Record<string,unknown>>("GET","detail/"+orderId);
 if(!r.ok)return null;
 const d=obj(r.data),v=intOf(d.version);if(v===null||!same(id(d,"orderId"),orderId))return null;
 const versions=list(d.versions,[])??[];
 return {version:v,status:pick(d,"status"),progress:rxProgress(pick(d,"status"),list(d.fulfilment,[])??[]),at:time(versions[0]?.recordedAt)};
}
export type Visit={patientId:string;encounterId:string;startedAt:string|null};
/** The visits assigned to this doctor that are still open (the same read as "My patients"). */
export async function readMyVisits():Promise<{phase:Phase;visits:Visit[]}>{
 const g=await getJson("/api/beds/proxy/encounter-worklist-mine");
 const items=list(g.body,["items"]);
 const visits=(items??[]).filter(r=>id(r,"patientId")&&id(r,"encounterId")&&(pick(r,"stage")==="ACTIVE"||pick(r,"stage")==="DISCHARGE_PLANNED"))
  .map(r=>({patientId:id(r,"patientId"),encounterId:id(r,"encounterId"),startedAt:time(r.startedAt)}));
 return {phase:phaseOf(g,items),visits};
}
