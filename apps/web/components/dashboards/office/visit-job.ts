/**
 * "Visit today" in one press: the arrival, then who it is and how it is paid. The service sends the person to the cashier or to the triage queue.
 * A job keeps what it already did: pressed again after a lost answer it goes on from there, so there is never a second arrival.
 */
import {call,expectPayment,ticketNo,type Arrival} from "./reception-kit";
export type VisitJob={
 patientId:string;
 /** What the arrival is made with. The command id stays with these exact words until the service has answered. */
 ticket:{commandId:string;pointId:string;name:string;phone?:string;language:string;answers?:{questionId:string;value:string}[]}|null;
 /** The arrival, once it exists. */
 arrival:{id:string;revision:number;number:number;pointId:string}|null;
 pointId:string;type:string;pay:string;later:string};
export type VisitResult={ok:true;number:number;/** Where the hospital's own rules sent the person, whatever was chosen: the cashier or triage. Absent when it could not be read. */to?:"cashier"|"triage";/** The person already held this ticket: no second one was kept. */had?:boolean}|{ok:false;reply:{status:number;error:string};
 /** The service said no: the same request would be refused again. Otherwise no answer came, and the same press finishes the work. */
 refused:boolean};
type Made={arrivalId:string;queueNumber:number;state?:string;revision?:number;pointId?:string};
const said=(r:{status:number;error:string}):VisitResult=>({ok:false,reply:{status:r.status,error:r.error},refused:r.status>=400&&r.status<500&&r.status!==408&&r.status!==429});
/** This arrival as the service has it now. */
async function readArrival(id:string):Promise<Arrival|null>{
 const day=await call<{arrivals?:Arrival[]}>("");
 return day.ok&&Array.isArray(day.data?.arrivals)?day.data.arrivals.find(a=>a.arrivalId===id)??null:null;
}
/** Nothing is asked at the cashier now: no fee is set, the hospital does not ask for payment first, or it is settled or put off. */
const FREE=new Set(["FEE_NOT_CONFIGURED","NOT_REQUIRED","PAYMENT_NOT_REQUIRED","EMERGENCY_BYPASS","EMERGENCY_PAYMENT_DEFERRED","PAY_LATER","PAID","INSURED","CREDIT","EXEMPT","TO_BE_PAID"]);
/** Where this arrival goes, as the service says; undefined when its answer does not tell. */
export function sentTo(a:Pick<Arrival,"admission"|"paymentState"|"paymentDeferred">|null):"cashier"|"triage"|undefined{
 if(!a)return undefined;
 if(a.paymentState==="AWAITING_PAYMENT"||a.admission==="AWAITING_PAYMENT")return "cashier";
 return a.paymentDeferred===true||(a.paymentState&&FREE.has(a.paymentState))?"triage":undefined;
}
const same=(a:string|null|undefined,b:string)=>!!a&&a.toLowerCase()===b.toLowerCase();
/** The ticket this person already holds at the same point today, other than the given one. */
async function otherTicket(job:VisitJob,id:string):Promise<Arrival|undefined>{
 const day=await call<{arrivals?:Arrival[]}>("");
 return day.ok?day.data?.arrivals?.find(a=>a.arrivalId!==id&&same(a.patientId,job.patientId)&&a.pointId===job.pointId&&a.state==="REGISTERED"):undefined;
}
export async function sendVisit(job:VisitJob):Promise<VisitResult>{
 if(!job.arrival){
  if(!job.ticket)return {ok:false,reply:{status:0,error:""},refused:false};
  const r=await call<Made>("",job.ticket);
  if(!r.ok)return said(r);
  job.arrival={id:r.data.arrivalId,revision:r.data.revision??1,number:r.data.queueNumber,pointId:r.data.pointId??job.ticket.pointId};
 }
 const made=!!job.ticket;   // this job made the arrival: it may also take it away again
 for(let turn=0;;turn++){
  const at=job.arrival;
  const r=await call("/"+at.id+"/identify",{expectedRevision:at.revision,patientId:job.patientId,visitType:job.type,...(job.pointId!==at.pointId?{pointId:job.pointId}:{}),
   paymentIntent:job.pay,...(job.pay==="EMERGENCY_PAY_LATER"?{payLaterReason:job.later}:{})});
  // Read back so that the desk says where the person really went. A read that fails changes nothing: the visit is already sent.
  if(r.ok){expectPayment(at.id);return {ok:true,number:at.number,to:sentTo(await readArrival(at.id))};}
  // A colleague registered the same person a moment before. Their ticket stays; the one made here is taken away, so the person holds one number.
  if(r.error==="already_arrived"&&made){
   const first=await otherTicket(job,at.id);
   if(!first)return said(r);
   const gone=await call("/"+at.id+"/cancel",{expectedRevision:at.revision,reason:"Registered twice: ticket "+ticketNo(first.queueNumber)+" is kept"});
   // Without an answer the job is kept whole, so the same press finishes the work. A refusal counts only if the ticket is really gone.
   if(!gone.ok&&(await readArrival(at.id))?.state!=="CANCELLED")return said(gone);
   return {ok:true,number:first.queueNumber,had:true};
  }
  // The record of the arrival moved: either our own earlier press was kept and its answer lost, or a colleague changed it.
  if(r.error!=="stale_revision"&&r.error!=="state_conflict")return said(r);
  const now=await readArrival(at.id);
  if(now?.state==="REGISTERED"&&same(now.patientId,job.patientId))return {ok:true,number:now.queueNumber,to:sentTo(now)};
  // Our own earlier press took this ticket away and the answer was lost: the kept ticket is said.
  if(made&&now?.state==="CANCELLED"){const first=await otherTicket(job,at.id);if(first)return {ok:true,number:first.queueNumber,had:true};}
  if(turn||now?.state!=="AWAITING_IDENTITY"||typeof now.revision!=="number")return said(r);
  job.arrival={id:now.arrivalId,revision:now.revision,number:now.queueNumber,pointId:now.pointId};
 }
}
