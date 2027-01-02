import {hasDoctor} from "./consultation-rooms.mjs";
/**
 * Nurse side of the first delivery (triage → doctor's queue → consultation). Pure helpers shared by the triage queue, the triage
 * assessment, the "move to another consultation point" form and their tests.
 *
 * One press is one command: its command id is chosen once and the request is kept exactly as it was sent until the service answers.
 * When the reply is lost (the request failed on the way, timed out, or a gateway answered for it) the same bytes are sent again, and
 * clinical-core returns its first answer (`replay: true`) instead of refusing the retry. A refusal is an answer: it settles the command.
 * Nothing here decides access, payment or eligibility: clinical-core does, on every request.
 */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HELD={AWAITING_PAYMENT:"heldPayment",AWAITING_VITALS:"heldVitals",AWAITING_TRIAGE:"heldTriage"};
const LIVE=["WAITING","CALLED","IN_CONSULTATION"];

/** No answer from the service: the request never completed (0), the wait ended, or a gateway answered for it. The step may have been recorded. */
export const lostReply=status=>status===0||status===408||status>=500;

/** The step that records the vital signs of one press: the whole set together, or none when nothing was measured. */
export const observationSteps=observations=>observations.length?[{action:"OBSERVATION_SET",extra:{observations}}]:[];

const intentKey=(caseId,action,extra)=>JSON.stringify([caseId,action,extra??null]);
const casePrefix=caseId=>JSON.stringify([caseId]).slice(0,-1)+",";

/** Unanswered commands, each kept as the exact text that was sent. `make` returns a new command id. */
export function commandLedger(make){
 const kept=new Map();
 return {
  has:key=>kept.has(key),
  /** The request for this intent: the kept one while its answer is outstanding, otherwise a new one built now. */
  take(key,build){let v=kept.get(key);if(!v){const commandId=make();v={commandId,text:JSON.stringify(build(commandId))};kept.set(key,v);}return v;},
  settle(key){kept.delete(key);},
  /** Drops the unanswered commands of one triage case (the nurse left it). */
  forget(caseId){const p=casePrefix(caseId);for(const k of [...kept.keys()])if(k.startsWith(p))kept.delete(k);},
  size:()=>kept.size
 };
}

/**
 * Sends triage steps one after another; each new step is fenced on the revision the previous one returned.
 * `post(text)` sends the request body as given and returns {status, json()}, or throws when the network fails or the wait is over.
 * A step whose answer is still outstanding from an earlier attempt goes first and is sent unchanged.
 * - done: every step was recorded (or already had been: `replay`). `receipts` are the answers in the order sent.
 * - stale: the case changed since the screen read it (412); that step recorded nothing. Read the case again; nothing is resent.
 * - refused: a final answer; that step recorded nothing.
 * - unreachable: no answer after `attempts` identical requests. The step is kept: the next call sends it unchanged.
 * `sent` counts the steps recorded in this call.
 */
export async function sendTriageSteps({ledger,caseId,revision,screen,steps,post,attempts=2,onStepDone}){
 const keyed=steps.map(s=>({...s,key:intentKey(caseId,s.action,s.extra)}));
 const ordered=[...keyed.filter(s=>ledger.has(s.key)),...keyed.filter(s=>!ledger.has(s.key))];
 let rev=revision,sent=0;
 const receipts=[];
 for(const step of ordered){
  const request=ledger.take(step.key,commandId=>({commandId,screen,expectedRevision:rev,action:step.action,...(step.extra??{})}));
  let reply=null;
  for(let attempt=0;attempt<attempts&&!reply;attempt++){
   try{const r=await post(request.text);if(!lostReply(r.status))reply=r;}catch{/* no answer: the same text is sent again */}
  }
  if(!reply)return {kind:"unreachable",sent,step};
  let body=null;
  try{body=await reply.json();}catch{body=null;}
  if(reply.status===200){
   // An answer that cannot be read is no answer: the command stays kept.
   if(!body||typeof body!=="object"||!Number.isSafeInteger(body.revision))return {kind:"unreachable",sent,step};
   ledger.settle(step.key);
   // A replay returns the revision of the first answer; the case may have moved on since.
   rev=body.replay===true?Math.max(rev,body.revision):body.revision;
   sent++;receipts.push(body);
   if(onStepDone)onStepDone(step,body);
   continue;
  }
  ledger.settle(step.key);
  if(reply.status===412)return {kind:"stale",sent,step};
  return {kind:"refused",status:reply.status,code:body&&typeof body==="object"&&typeof body.code==="string"?body.code:null,sent,step};
 }
 return {kind:"done",revision:rev,sent,receipts};
}

/**
 * What the answer to "sign" says happened to the patient: queued at a point, held (payment, vital signs or triage record), not sent
 * anywhere, or unknown. Unknown covers an absent or unreadable `handoff`: the assessment is signed, and the screen must read the queue
 * instead of claiming the patient was sent.
 */
export function readHandoff(receipt){
 const unknown={kind:"unknown",pointId:null};
 const h=receipt&&typeof receipt==="object"?receipt.handoff:null;
 if(!h||typeof h!=="object")return unknown;
 if(h.outcome==="NONE")return {kind:"none",pointId:null};
 if(typeof h.pointId!=="string"||!UUID.test(h.pointId))return unknown;
 const pointId=h.pointId.toLowerCase();
 if(h.outcome==="QUEUED")return {kind:"queued",pointId};
 // A doctor has finished the consultation of this triage case: nothing is left to send, and it is not "sent nowhere".
 if(h.outcome==="CONSULTED")return {kind:"consulted",pointId};
 if(h.outcome==="HELD"&&Object.hasOwn(HELD,h.waitingReason))return {kind:HELD[h.waitingReason],pointId};
 return unknown;
}

/** The consultation point of the patient's newest arrival ticket that was not cancelled, or null. */
export function arrivalPoint(arrivals,patientId){
 let best=null;
 for(const a of Array.isArray(arrivals)?arrivals:[]){
  if(!a||a.patientId!==patientId||a.state==="CANCELLED"||typeof a.pointId!=="string")continue;
  if(!best||String(a.recordedAt??"")>String(best.recordedAt??""))best=a;
 }
 return best?best.pointId:null;
}

/** The point offered first: the arrival ticket's point when it is open, else the only open point, else none (the nurse chooses). A point known to have
 * no doctor is never offered by itself. */
export function defaultPoint(points,arrivalPointId){
 const open=(Array.isArray(points)?points:[]).filter(p=>p&&p.active===true&&hasDoctor(p)!==false);
 if(arrivalPointId&&open.some(p=>p.pointId===arrivalPointId))return arrivalPointId;
 return open.length===1?open[0].pointId:"";
}

/** Why "send to a consultation point" was refused, as the name of the sentence to show. */
export function sendRefusal(status,code){
 if(status===401)return "signin";
 if(status===403||status===404)return "denied";
 if(code==="in_consultation")return "inConsultation";
 if(code==="already_consulted")return "alreadyConsulted";
 if(code==="patient_deceased")return "deceased";
 if(code==="point_inactive"||status===422)return "pointClosed";
 return "refused";
}

/** Why a triage step was refused, as the name of the sentence to show. With a consultation point, a 422 on signing is the point. */
export function signRefusal(status,withPoint){
 if(status===422&&withPoint)return "pointClosed";
 return status===401?"e401":status===403||status===404?"e404":status===409?"e409":status===412?"e412":status===422||status===400?"e422":"e503";
}

/**
 * Asks for the patient to be placed in a point's queue. The request has no command id: one patient has one live ticket, so the
 * identical request sent again after a lost reply finds that ticket and duplicates nothing.
 * `post(text)` returns {status, json()} or throws. The answer is one of: queued (new ticket), moved (ticket moved here),
 * already (waiting or called here), inConsultation (being seen here), heldPayment / heldVitals / heldTriage (will join when that
 * clears), held (waiting, reason not given), refused (with the reason), unreachable (no answer; press again).
 */
export async function sendToPoint(body,post,{attempts=2}={}){
 const text=JSON.stringify(body);
 for(let attempt=0;attempt<attempts;attempt++){
  let reply;
  try{reply=await post(text);}catch{continue;}
  if(lostReply(reply.status))continue;
  let v=null;
  try{v=await reply.json();}catch{v=null;}
  const answer=v&&typeof v==="object"?v:{};
  if(reply.status===201)return {kind:"queued"};
  if(reply.status===202)return {kind:Object.hasOwn(HELD,answer.state)?HELD[answer.state]:"held"};
  if(reply.status===200)return {kind:answer.moved===true?"moved":answer.state==="IN_CONSULTATION"?"inConsultation":"already"};
  return {kind:"refused",reason:sendRefusal(reply.status,typeof answer.code==="string"?answer.code:null)};
 }
 return {kind:"unreachable"};
}

/** What changed when a step was refused as stale: the case left the nurse's queue, moved to another step, or was added to by someone else. */
export function staleChange(before,after){
 if(!after)return "gone";
 return after.stage!==before.stage?"stage":"edited";
}

/**
 * The one next step of a triage queue row: firstLook, enqueue, call, start, continue, held (safety hold or paused: no step until it
 * is cleared) or none. A routine patient is not called before the first look; clinical-core refuses that call anyway.
 */
export function triageNextStep(row,canAssess){
 if(row.safetyHold||row.paused)return "held";
 if(row.stage==="ARRIVED")return canAssess&&row.firstLook===null?"firstLook":"enqueue";
 if(row.stage==="WAITING")return canAssess&&row.firstLook===null&&!row.emergency?"firstLook":"call";
 if(row.stage==="CALLED")return canAssess?"start":"none";
 if(row.stage==="ASSESSING")return "continue";
 return "none";
}

/** Where a signed triage case stands among the live consultation tickets: sent to a point, with the doctor, or not sent yet. */
export function signedPlacement(caseId,entries){
 const e=(Array.isArray(entries)?entries:[]).find(x=>x&&x.triageCaseId===caseId&&LIVE.includes(x.state));
 if(!e)return {kind:"notSent"};
 return {kind:e.state==="IN_CONSULTATION"?"withDoctor":"sent",pointId:e.pointId,nameEn:e.pointNameEn,nameFr:e.pointNameFr};
}

/** Puts names into a sentence: every {key} is replaced by its value. */
export function fill(template,values){
 return template.replace(/\{([a-z]+)\}/g,(whole,key)=>Object.hasOwn(values,key)?String(values[key]):whole);
}

/** A sentence with a count: `one` when the count is 1, otherwise `many`; {n} is the count. */
export function countText(n,one,many){
 return fill(n===1?one:many,{n:String(n)});
}

/** Numbers the reads of one list. Only the newest read started may be shown: an older answer that arrives late is dropped. */
export function readOrder(){
 let started=0;
 return {start:()=>++started,newest:n=>n===started};
}

const TICKETS=["WAITING","CALLED","IN_CONSULTATION"];
/**
 * The answer of the handoff read (where the patient of a triage case stands at this moment), or null when it is not the contract's shape:
 * queued with the state of the live ticket, held with what is awaited, consulted (a doctor has finished with this case), or none.
 */
export function readHandoffState(body){
 if(!body||typeof body!=="object")return null;
 const h=readHandoff(body);
 if(h.kind==="unknown")return null;
 if(h.kind==="queued")return TICKETS.includes(body.ticketState)?{kind:"queued",pointId:h.pointId,ticket:body.ticketState}:null;
 if(body.ticketState!==null)return null;
 return h.kind==="none"?{kind:"none"}:{kind:h.kind,pointId:h.pointId};
}

/**
 * Where a signed case stands, for the signed list, the move form and the sentence after signing. `placement` is what the live tickets say
 * (signedPlacement, or undefined when they could not all be read); `state` is the handoff read (readHandoffState, or null when it could
 * not be read); `points` name the consultation points.
 * waiting / withDoctor: the patient has a live ticket. heldPayment / heldVitals / heldTriage: the patient joins the point's queue when
 * that clears. consulted: a doctor has finished with this case, so there is nothing to send. notSent: in no queue and nothing held. notInQueue: no live ticket was found and the handoff could not be read, so "never
 * sent" and "held until payment" cannot be told apart. undefined: nothing could be read, and nothing is said.
 */
export function signedStanding(placement,state,points){
 const named=pointId=>{const p=(Array.isArray(points)?points:[]).find(x=>x&&x.pointId===pointId);return {pointId,nameEn:p?p.nameEn:"",nameFr:p?p.nameFr:""};};
 if(placement&&placement.kind!=="notSent")return {kind:placement.kind==="withDoctor"?"withDoctor":"waiting",pointId:placement.pointId,nameEn:placement.nameEn,nameFr:placement.nameFr};
 if(state){
  if(state.kind==="none")return {kind:"notSent"};
  if(state.kind==="queued")return {kind:state.ticket==="IN_CONSULTATION"?"withDoctor":"waiting",...named(state.pointId)};
  return {kind:state.kind,...named(state.pointId)};
 }
 return placement?{kind:"notInQueue"}:undefined;
}

/**
 * What the "next step" cell of a signed patient's row offers: send (known to be in no queue), sendUnsure (no live ticket, handoff not
 * read: the action is offered but is not the filled one), check (the place is not known: read again), noRight (the patient is in no
 * queue and this session may not send), none (waiting, with the doctor, held or already seen by the doctor: nothing to do here).
 */
export function signedRowStep(kind,canSend){
 if(!kind)return "check";
 if(kind==="notSent")return canSend?"send":"noRight";
 if(kind==="notInQueue")return canSend?"sendUnsure":"noRight";
 return "none";
}

/** How many signed patients are in no doctor's queue (and not held), and how many could not be checked. */
export function signedCounts(rows,standings){
 let notInQueue=0,unchecked=0;
 for(const r of Array.isArray(rows)?rows:[]){
  const kind=standings?.[r.caseId]?.kind;
  if(!kind)unchecked++;else if(kind==="notSent"||kind==="notInQueue")notInQueue++;
 }
 return {notInQueue,unchecked};
}

/** The tone of the sentence shown after signing: ok only once the patient is in a doctor's queue (the answer said QUEUED, or a read found the ticket). */
export function outcomeTone(kind,standingKind){
 return kind==="queued"||kind==="consulted"||(kind==="unknown"&&(standingKind==="waiting"||standingKind==="withDoctor"||standingKind==="consulted"))?"ok":"warning";
}

/** What the move form's button does: nothing specific until a patient is chosen, move a patient who is waiting, otherwise send. */
export function moveAction(chosen,standingKind){
 return !chosen?"choose":standingKind==="waiting"?"move":"send";
}

/**
 * Bringing one signed case into the move form ("Send to the doctor" after signing). apply: the list holds the case. read: the list on
 * screen may be older than the signature, so it is read again first. absent: read again since the request and still not there, which the
 * nurse must be told. wait: a read is under way or failed. none: nothing asked, or already brought in.
 * `loads` counts completed reads; `askedAt` is that count when the fresh read was started for this request, or null.
 */
export function bringStep({wanted,appliedToken,inList,ready,loads,askedAt}){
 if(!wanted||appliedToken===wanted.token)return "none";
 if(inList)return "apply";
 if(askedAt===null||askedAt===undefined)return "read";
 return ready&&loads>askedAt?"absent":"wait";
}

const SIGN_OF={SPO2_ROOM_AIR:"SPO2",SPO2_ON_OXYGEN:"SPO2"};
/**
 * The measurements saved on a case, one entry per vital sign in the order first recorded: `latest` is the newest value that no later
 * entry corrects (of two taken at the same time, the one recorded last), `earlier` the other values newest first, each with `corrected`
 * true when a later entry replaced it. Saturation on room air and on oxygen are one sign.
 */
export function recordedVitals(observations){
 const bySign=new Map();
 (Array.isArray(observations)?observations:[]).forEach((o,index)=>{
  if(!o||typeof o.code!=="string")return;
  const sign=SIGN_OF[o.code]??o.code;
  if(!bySign.has(sign))bySign.set(sign,[]);
  bySign.get(sign).push({...o,index});
 });
 const newestFirst=(a,b)=>String(b.takenAt).localeCompare(String(a.takenAt))||b.index-a.index;
 return [...bySign].map(([sign,list])=>{
  const sorted=[...list].sort(newestFirst);
  const latest=sorted.find(o=>o.replacedBy===null||o.replacedBy===undefined)??null;
  const strip=({index,...o})=>o;
  return {sign,latest:latest?strip(latest):null,earlier:sorted.filter(o=>o!==latest).map(o=>({...strip(o),corrected:!(o.replacedBy===null||o.replacedBy===undefined)}))};
 });
}
