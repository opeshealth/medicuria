/**
 * Consultation queue actions that are safe to repeat, and the clinician's own consultations in progress
 * (first delivery: triage → doctor's queue → consultation). Pure helpers shared by the queue, the chart and their tests.
 *
 * One press is one command: a command id chosen once and sent again unchanged, with the same ticket revision, when the reply is lost.
 * clinical-core then returns the first answer (`replay: true`) instead of refusing the retry as a stale revision.
 * Nothing here decides access: clinical-core checks the permission, the consultation point and the patient on every request.
 */
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const lower=v=>typeof v==="string"?v.toLowerCase():"";
const same=(a,b)=>lower(a)!==""&&lower(a)===lower(b);
const text=v=>typeof v==="string"?v:"";

/** One action on one ticket, exactly as it is sent. Keep the object and send it again to retry; build a new one for a new press. */
export function queueCommand(entry,action,commandId,reason){
 if(typeof commandId!=="string"||!UUID.test(commandId))throw new TypeError("commandId");
 return {entryId:entry.entryId,body:{action,expectedRevision:entry.revision,commandId:commandId.toLowerCase(),...(reason?{reason}:{})}};
}

/** True when a kept command is this very press again (same ticket, action, revision and reason): its command id is then reused. */
export function sameCommand(command,entry,action,reason){
 return Boolean(command&&command.entryId===entry.entryId&&command.body.action===action&&command.body.expectedRevision===entry.revision&&(command.body.reason??"")===(reason??""));
}

/** No answer from the service: the request failed on the way, timed out, or a gateway answered for it. The command may have been applied. */
const lostReply=status=>status>=500||status===408;

/**
 * Sends one command. `post(body)` returns {status, json()} or throws when the network fails or the wait is over.
 * - done: a receipt for this ticket at the next revision (for START, now in consultation). `encounterId` is the visit opened, or null.
 * - stale: the ticket changed since the screen read it; nothing was recorded. Read the queue again.
 * - refused: a final answer; nothing was recorded (or the receipt could not be trusted).
 * - unreachable: no answer after one automatic retry of the identical request. Keep the command: "Try again" sends it unchanged.
 */
export async function sendQueueCommand(command,post,{attempts=2}={}){
 for(let attempt=1;attempt<=attempts;attempt++){
  let reply;
  try{reply=await post(command.body);}catch{continue;}
  if(lostReply(reply.status))continue;
  let body=null;
  try{body=await reply.json();}catch{body=null;}
  if(reply.status!==200){
   const code=body&&typeof body==="object"&&typeof body.code==="string"?body.code:null;
   return reply.status===409&&code==="stale_revision"?{kind:"stale"}:{kind:"refused",status:reply.status,code};
  }
  if(!body||typeof body!=="object"||body.entryId!==command.entryId||body.revision!==command.body.expectedRevision+1||(command.body.action==="START"&&body.state!=="IN_CONSULTATION"))
   return {kind:"refused",status:200,code:null};
  return {kind:"done",receipt:{entryId:body.entryId,state:body.state,revision:body.revision,encounterId:typeof body.encounterId==="string"&&UUID.test(body.encounterId)?body.encounterId.toLowerCase():null,replay:body.replay===true}};
 }
 return {kind:"unreachable"};
}

/**
 * The one main action of a queue row: "call" while waiting, "start" once called, "resume" for the clinician who started the consultation,
 * "with-other" when a colleague started it (shown as a plain state, no action). A ticket with no recorded starter, or a screen that does
 * not know who is signed in, keeps the earlier behaviour (resume): clinical-core still decides who may finish.
 */
export function rowAction(entry,me){
 if(entry.state==="WAITING")return "call";
 if(entry.state==="CALLED")return "start";
 if(entry.state!=="IN_CONSULTATION")return null;
 return !entry.startedBy||!me||same(entry.startedBy,me)?"resume":"with-other";
}

/**
 * The caller's consultations in progress, from the answer to the queue list asked with scope=mine-in-consultation.
 * null when the answer is unreadable (never shown as "none"). A row that is not in consultation or is malformed is left out.
 */
export function ownConsultations(body){
 const entries=body&&typeof body==="object"&&Array.isArray(body.entries)?body.entries:null;
 if(!entries)return null;
 return entries.flatMap(e=>{
  if(!e||typeof e!=="object"||e.state!=="IN_CONSULTATION"||!UUID.test(text(e.entryId))||!UUID.test(text(e.patientId)))return [];
  if(e.encounterId!=null&&!UUID.test(text(e.encounterId)))return [];
  return [{entryId:lower(e.entryId),patientId:lower(e.patientId),encounterId:lower(e.encounterId),hasTriage:UUID.test(text(e.triageCaseId)),
   startedAt:typeof e.startedAt==="string"?e.startedAt:null,pointNameEn:text(e.pointNameEn),pointNameFr:text(e.pointNameFr)}];
 });
}

/** The caller's ticket the open visit belongs to: same patient and same visit (a ticket with no visit yet matches its patient). */
export function ticketForVisit(own,patient,encounter){
 if(!Array.isArray(own)||!UUID.test(text(patient)))return null;
 return own.find(e=>same(e.patientId,patient)&&(e.encounterId===""||same(e.encounterId,encounter)))??null;
}
