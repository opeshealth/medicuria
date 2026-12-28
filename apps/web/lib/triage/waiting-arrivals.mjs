// Patients reception registered who wait for triage and have no triage case yet (GET /api/clinical/triage/arrivals, member awaitingTriage).
// The triage queue read lists cases only, so without these rows such a patient is in no nurse's list. The service decides who is listed and who may
// open a case; this file only shapes its answer. Pure functions and one injected fetch: unit-tested in tests/waiting_for_triage.test.mjs.
import {ticketNo} from "../consultation/ticket-no.ts";
const U=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const id=v=>typeof v==="string"&&U.test(v);
const text=v=>typeof v==="string"&&v.trim()?v.trim():null;
export const ARRIVALS_URL="/api/clinical/triage/arrivals";
export const QUEUE_URL="/api/clinical/triage/facility-queue?view=FACILITY_QUEUE";
const INTAKE_URL="/api/clinical/triage/intake";
/** Stages at which the triage queue still shows a case. */
const OPEN=new Set(["ARRIVED","WAITING","CALLED","ASSESSING"]);

/**
 * The ids of the triage case of an arrival. The case takes the arrival's own id, so two presses, two nurses or a repeat after a lost reply all name
 * the same case, and the service keeps one. The command id is the same id with its version digit changed: always the same for one arrival.
 */
export const caseIdOf=arrivalId=>arrivalId;
export const commandIdOf=arrivalId=>arrivalId.slice(0,14)+"8"+arrivalId.slice(15);

/** What the patient said when booking or registering, in each language; a yes/no answer alone says nothing without its question. */
function saidAt(a){
 const booked=text(a.bookingReason);if(booked)return {en:booked,fr:booked};
 for(const x of Array.isArray(a.answers)?a.answers:[]){
  const value=text(x?.value);
  if(!value||value==="YES"||value==="NO")continue;
  const en=text(x.valueEn)??value;return {en,fr:text(x.valueFr)??en};
 }
 return {en:null,fr:null};
}
/** What was said at reception for a triage case opened from an arrival (the case has the arrival's id); no words when it was opened another way. */
export function saidAtReception(arrivals,caseId){
 const a=(Array.isArray(arrivals)?arrivals:[]).find(x=>x&&typeof x==="object"&&caseIdOf(x.arrivalId)===caseId);
 return a?saidAt(a):{en:null,fr:null};
}
/** The arrival a triage case was opened from (the case has the arrival's id), or undefined. */
const arrivalOf=(arrivals,caseId)=>{const c=String(caseId??"").toLowerCase();return c?(Array.isArray(arrivals)?arrivals:[]).find(a=>a&&typeof a==="object"&&caseIdOf(String(a.arrivalId).toLowerCase())===c):undefined;};
/** The ticket reception gave this patient, written as reception writes it (G-001); null when the patient did not come through reception today. */
export function ticketOf(arrivals,caseId){const n=arrivalOf(arrivals,caseId)?.queueNumber;return Number.isInteger(n)?ticketNo(n):null;}
/** Since when the patient waits: the arrival at reception, not the moment the triage case was opened. One waiting time on every triage screen. */
export function cameAt(arrivals,row){
 const at=arrivalOf(arrivals,row.caseId)?.recordedAt,desk=typeof at==="string"?Date.parse(at):NaN;
 return Number.isFinite(desk)&&!(desk>Date.parse(row.arrivedAt))?at:row.arrivedAt;
}
/** Reception sent this case's patient as an emergency (visit type of the arrival with the same id). It is what the desk said, not a clinical finding. */
export function saidEmergencyIn(arrivals,caseId){
 const c=String(caseId??"").toLowerCase();
 return !!c&&(Array.isArray(arrivals)?arrivals:[]).some(a=>a&&typeof a==="object"&&a.visitType==="EMERGENCY"&&caseIdOf(String(a.arrivalId).toLowerCase())===c);
}
/**
 * Whether a list shows this patient as an emergency: the service's own answer, or what reception said until the nurse has had the first look.
 * For the colour, the order and the counts only. Calling and starting follow the service's answer alone (emergency, firstLook).
 */
export const showsEmergency=r=>r.emergency===true||r.firstLook==="EMERGENCY"||r.saidEmergency===true&&!r.firstLook;
/** Emergencies first; inside each group the order stays as it was. */
export const emergencyFirst=rows=>[...rows.filter(showsEmergency),...rows.filter(r=>!showsEmergency(r))];
/** body -> {rows, hidden}, longest wait first; null when the body is not the arrivals answer. hidden: waiting, but outside this person's patients. */
export function parseWaitingArrivals(body){
 if(!body||typeof body!=="object"||!Array.isArray(body.arrivals))return null;
 const rows=[];let hidden=0;
 for(const a of body.arrivals){
  if(!a||typeof a!=="object")continue;
  // An older service has no awaitingTriage: its stored admission is the best it says.
  const waits=typeof a.awaitingTriage==="boolean"?a.awaitingTriage:a.state==="REGISTERED"&&a.admission==="AWAITING_TRIAGE"&&!a.queueState;
  if(!waits||!id(a.arrivalId)||typeof a.recordedAt!=="string"||!Number.isFinite(Date.parse(a.recordedAt)))continue;
  if(!id(a.patientId)){hidden++;continue;}
  rows.push({arrivalId:a.arrivalId,caseId:caseIdOf(a.arrivalId),patientId:a.patientId,queueNumber:Number.isInteger(a.queueNumber)?a.queueNumber:null,
   arrivedAt:a.recordedAt,pointId:id(a.pointId)?a.pointId:null,said:saidAt(a),
   // The consultation fee is taken before triage here and is not paid yet. An emergency never waits for it.
   ...(a.paymentState==="AWAITING_PAYMENT"&&a.paymentDeferred!==true&&a.visitType!=="EMERGENCY"?{owes:true}:{}),
   ...(a.visitType==="EMERGENCY"?{saidEmergency:true}:{})});
 }
 rows.sort((x,y)=>Date.parse(x.arrivedAt)-Date.parse(y.arrivedAt)||(x.queueNumber??0)-(y.queueNumber??0));
 // One line per patient: a second ticket the same day is the same triage.
 const seen=new Set(),urgent=new Set(rows.filter(r=>r.saidEmergency).map(r=>r.patientId));
 for(const r of rows)if(urgent.has(r.patientId)){r.saidEmergency=true;delete r.owes;}
 return {rows:rows.filter(r=>!seen.has(r.patientId)&&seen.add(r.patientId)),hidden};
}
/** Without the patients the triage queue already shows. */
export function withoutQueued(waiting,queue){
 return waiting.filter(w=>!(queue??[]).some(r=>String(r.patientId).toLowerCase()===w.patientId&&sameComing(r,w)));
}
/** The queue in the service's own order, with each waiting arrival put before the first patient who came after it. */
export function mergeByArrival(queue,waiting){
 const out=[...queue];
 for(const w of waiting){const at=out.findIndex(r=>Date.parse(r.arrivedAt)>Date.parse(w.arrivedAt));if(at<0)out.push(w);else out.splice(at,0,w);}
 return out;
}

const READ={credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}};
/** How long before the desk's registration a case may have been opened for the same coming: an emergency is taken in first and registered later. */
const SAME_COMING_MS=12*3600_000;
/** Whether a case of the queue belongs to this arrival. A case left open from an earlier visit does not: its readings would be taken for today's. */
export function sameComing(row,waiting){
 if(row?.caseId===waiting.caseId)return true;
 const last=Math.max(...[row?.arrivedAt,row?.updatedAt].map(x=>Date.parse(x)).filter(Number.isFinite)),at=Date.parse(waiting.arrivedAt);
 return !Number.isFinite(last)||!Number.isFinite(at)||last>=at-SAME_COMING_MS;
}
/** The patient's open case in the triage queue; null when there is none; undefined when the queue could not be read. */
async function openCaseOf(waiting,fetcher){
 try{
  const r=await fetcher(QUEUE_URL,{...READ,signal:AbortSignal.timeout(20_000)});
  const v=r.status===200?await r.json():null;
  if(!Array.isArray(v?.items))return undefined;
  return v.items.find(x=>String(x?.patientId).toLowerCase()===waiting.patientId&&OPEN.has(x.stage)&&sameComing(x,waiting))?.caseId??null;
 }catch{return undefined;}
}
/**
 * The "Triage" press on a waiting arrival: opens the patient's triage case, creating it when there is none.
 * Answers {kind:"opened",caseId} or {kind:"signIn"|"denied"|"missing"|"refused"|"failed"}. After any answer that leaves it unclear whether a case
 * exists (a lost reply, or a colleague who pressed first), the queue is read again and the case found there is opened.
 */
export async function openWaitingArrival(waiting,{fetcher=fetch,headers={}}={}){
 const before=await openCaseOf(waiting,fetcher);
 if(before)return {kind:"opened",caseId:before};
 let status=0;
 try{
  const r=await fetcher(INTAKE_URL,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20_000),
   headers:{"Content-Type":"application/json",Accept:"application/json",...headers},
   body:JSON.stringify({patientId:waiting.patientId,caseId:waiting.caseId,commandId:commandIdOf(waiting.arrivalId)})});
  status=r.status;
 }catch{status=0;}
 if(status===200)return {kind:"opened",caseId:waiting.caseId};
 if(status===401)return {kind:"signIn"};
 if(status===403)return {kind:"denied"};
 const after=await openCaseOf(waiting,fetcher);
 if(after)return {kind:"opened",caseId:after};
 return {kind:status===404?"missing":status===409||status===422?"refused":"failed"};
}

export const WAITING_TEXT=Object.freeze({
 en:Object.freeze({state:"Awaiting triage",
  signIn:"Your session has ended. Sign in again.",denied:"Your role cannot open a triage file.",missing:"This patient is not open to you at this hospital. Ask reception to check the registration.",
  refused:"The triage file was not opened. The list has been read again: check the patient's row.",failed:"The triage file could not be opened. Press Triage again: it is never opened twice.",
  unread:"The patients registered at reception could not be read. Some patients waiting for triage may be missing from this list.",
  hidden:"{n} waiting for triage outside the patients you may see. Ask the nurse in charge.",none:"No patient registered today is waiting for triage."}),
 fr:Object.freeze({state:"Attend le triage",
  signIn:"Votre session a expiré. Reconnectez-vous.",denied:"Votre rôle ne permet pas d’ouvrir un dossier de triage.",missing:"Ce patient ne vous est pas accessible dans cet hôpital. Demandez à l’accueil de vérifier l’enregistrement.",
  refused:"Le dossier de triage n’a pas été ouvert. La liste a été relue : vérifiez la ligne du patient.",failed:"Le dossier de triage n’a pas pu être ouvert. Appuyez de nouveau sur Trier : il n’est jamais ouvert deux fois.",
  unread:"Les patients enregistrés à l’accueil n’ont pas pu être lus. Des patients en attente de triage peuvent manquer dans cette liste.",
  hidden:"{n} en attente de triage hors des patients que vous pouvez voir. Demandez à l’infirmier ou l’infirmière responsable.",none:"Aucun patient enregistré aujourd’hui n’attend le triage."}),
});
