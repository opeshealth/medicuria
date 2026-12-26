/** One-use task context; UUIDs only, held in this page runtime, never clinical text or browser storage. */
export type LabTask="M11-S01"|"M11-S02"|"M11-S03"|"M11-S04"|"M11-S05"|"M11-S06"|"M11-S07"|"M11-S08"|"M11-S09";
export type LabContext={order:string;specimen?:string};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
let pending:{target:LabTask;context:LabContext;expires:number}|null=null;
export function handoffLabTask(target:LabTask,context:LabContext,now=Date.now()):boolean{
 if(!UUID.test(context.order)||context.specimen!==undefined&&!UUID.test(context.specimen)){pending=null;return false;}
 pending={target,context:{order:context.order.toLowerCase(),...(context.specimen?{specimen:context.specimen.toLowerCase()}:{})},expires:now+120000};return true;
}
export function takeLabTask(target:LabTask,now=Date.now()):LabContext|null{
 if(!pending)return null;
 if(pending.expires<now){pending=null;return null;}
 if(pending.target!==target)return null;
 const context=pending.context;pending=null;return {...context};
}
export function clearLabTask():void{pending=null;critical=null;}

let critical:{id:string;expires:number}|null=null;
export function handoffCriticalNotification(id:string,now=Date.now()){
 critical=UUID.test(id)?{id:id.toLowerCase(),expires:now+120000}:null;
}
export function takeCriticalNotification(now=Date.now()){
 const value=critical;critical=null;
 return value&&value.expires>=now?value.id:"";
}

/**
 * The one step a laboratory order is at, for the person reading it (owner request 2026-12-09: the patient page opens on the next step).
 * Separation of duties is advisory here and enforced by the laboratory service: a specimen the reader collected waits for a second person's receipt
 * (self_receipt_refused), and results the reader entered wait for a second person's verification (separation_of_duties).
 * `collectedByMe` comes from the service; `staffId` is the signed-in staff id and is only compared with result `enteredBy`, never shown.
 */
export type LabStep="accept"|"collect"|"awaitReceipt"|"receive"|"enter"|"awaitVerify"|"verify"|"release"|"closed";
type Rec=Record<string,unknown>;
const recs=(v:unknown):Rec[]=>Array.isArray(v)?v.filter((x):x is Rec=>!!x&&typeof x==="object"):[];
/** The next step of a laboratory order for this reader. Display only: the service decides who may take it. */
export function labStepFor(order:Rec|null|undefined,results:unknown,staffId:string|null|undefined):LabStep{
 if(!order)return "closed";
 const status=String(order.status??"");
 if(status==="REQUESTED")return "accept";
 if(status==="ACCEPTED"||status==="RECOLLECT_REQUIRED")return "collect";
 if(status==="COLLECTED"){
  const collected=recs(order.specimens).filter(x=>x.status==="COLLECTED");
  // mayReceiveOwn: the hospital lets the laboratory person who collected a sample receive it (lab.samePersonMayReceive).
  return order.mayReceiveOwn!==true&&collected.length>0&&collected.every(x=>x.collectedByMe===true)?"awaitReceipt":"receive";
 }
 if(status==="RECEIVED")return "enter";
 if(status==="PROCESSED")return enteredStep(results,staffId)??"enter";
 if(status==="VERIFIED")return "release";
 return "closed";
}
/** Entered values wait for validation: by this reader, or by somebody else when every one is the reader's own. Null when none is entered. */
function enteredStep(results:unknown,staffId:string|null|undefined):"awaitVerify"|"verify"|null{
 const entered=recs(results).filter(r=>r.status==="ENTERED");
 if(!entered.length)return null;
 const me=typeof staffId==="string"&&UUID.test(staffId)?staffId.toLowerCase():"";
 // ownValidationAllowed: the hospital lets one qualified person validate their own entry (lab.ownResultValidationAllowed, off by default).
 return me&&entered.every(r=>r.ownValidationAllowed!==true&&String(r.enteredBy??"").toLowerCase()===me)?"awaitVerify":"verify";
}
/**
 * The work on a sample that has arrived while another sample of the same order is still awaited. The order as a whole then still reads "to collect" or
 * "to receive", but an urgent blood result must not wait for the urine. Null when there is no such work: the order's own step serves.
 */
export function benchStep(order:Rec|null|undefined,results:unknown,staffId:string|null|undefined):"enter"|"awaitVerify"|"verify"|null{
 if(!order||!["ACCEPTED","RECOLLECT_REQUIRED","COLLECTED"].includes(String(order.status??"")))return null;
 return enteredStep(results,staffId)??(recs(order.specimens).some(x=>x.status==="RECEIVED")?"enter":null);
}
/** What one worklist row asks for. It is about its own sample: the state of the whole order may still wait for another one. */
export function rowStep(row:Rec):"enter"|"validate"{
 if(row.enteredResults===undefined)return row.orderStatus==="PROCESSED"?"validate":"enter";
 return Number(row.enteredResults)>0?"validate":"enter";
}
/** A critical value, by the limit or by the laboratory's own mark. */
export const isCriticalValue=(r:Rec)=>r.criticalCheck==="MARKED"||String(r.interpretation??"").startsWith("CRITICAL");
/**
 * What "Verify all entered results" may cover: the reader's checkable values, grouped by patient so that each patient is shown and ticked. Critical values
 * and corrections stand in "alone": each is read and validated on its own order.
 */
export function verifyAllPlan<T extends Rec>(results:T[],mine:(r:T)=>boolean):{patients:{patientId:string;results:T[]}[];alone:T[]}{
 const open=results.filter(r=>r.status==="ENTERED"&&r.acceptanceRequired!==true&&!mine(r)),alone=open.filter(r=>isCriticalValue(r)||!!r.amendsResultId);
 const by=new Map<string,T[]>();
 for(const r of open)if(!alone.includes(r)){const id=String(r.patientId??"");by.set(id,[...(by.get(id)??[]),r]);}
 return {patients:[...by].map(([patientId,list])=>({patientId,results:list})),alone};
}
/** One result line no value was given for. */
export type EmptyLine={testCode:string;analyteCode:string;/** Why it is empty, when it is not simply left out: TO_FOLLOW (its sample is still missing) or CLOSED (nobody waits for it any more). */state?:"TO_FOLLOW"|"CLOSED"};
/** The lines a released report has no value for, as the service lists them on the report. Shown and printed as "Not reported", never as a blank or a dash. */
export function notReported(report:Rec|null|undefined):EmptyLine[]{
 return recs(report?.notReported).map(r=>({testCode:String(r.testCode??""),analyteCode:String(r.analyteCode??""),...(r.state==="TO_FOLLOW"||r.state==="CLOSED"?{state:r.state as "TO_FOLLOW"|"CLOSED"}:{})})).filter(r=>r.testCode&&r.analyteCode);
}
/** What stands in place of the value of an empty line, on the screen and on paper. */
export function emptyLineWord(line:EmptyLine,lang:"en"|"fr"):string{
 return line.state==="TO_FOLLOW"?(lang==="fr"?"À suivre":"To follow"):line.state==="CLOSED"?(lang==="fr"?"Clos, sans valeur ici":"Closed, no value here"):lang==="fr"?"Non rendu":"Not reported";
}
/** Samples of the order that can still be taken: one that was closed with a reason is not asked for any more. */
export function awaitedSpecimens<T extends Rec>(order:T|null|undefined):Rec[]{
 const closed=new Set(recs(order?.closedTests).map(x=>x.specimenId).filter(Boolean));
 return recs(order?.specimens).filter(x=>x.status==="AWAITING_COLLECTION"&&!closed.has(x.specimenId));
}
/** One awaited sample can be closed only while another sample of the order remains; the only one is cancelled with the order. */
export function mayCloseSample(order:Rec|null|undefined):boolean{
 const closed=new Set(recs(order?.closedTests).map(x=>x.specimenId).filter(Boolean));
 return awaitedSpecimens(order).length>0&&(recs(order?.specimens).filter(x=>x.status!=="REJECTED"&&!closed.has(x.specimenId)).length>1||recs(order?.closedTests).some(x=>x.closureKind==="OUTSIDE_RESULT"));
}
/** Verified values that may go to the doctor now although another sample of the order is missing. The service says whether each test of them is complete. */
export function mayReleasePart(order:Rec|null|undefined,results:unknown,report:Rec|null|undefined):boolean{
 if(order?.reportable!==true||order.status==="VERIFIED")return false;
 const sent=new Set(Array.isArray(report?.resultIds)?report.resultIds.map(String):[]);
 return recs(results).some(r=>r.status==="VERIFIED"&&!sent.has(String(r.resultId)));
}
/** Ordered tests that have no verified value yet and are not closed: they follow in a later version of the report. */
export function testsToFollow(order:Rec|null|undefined,results:unknown):string[]{
 const have=new Set([...recs(results).filter(r=>r.status==="VERIFIED"),...recs(order?.closedTests)].map(r=>String(r.testCode)));
 const tests=order?.tests??order?.testCodes;
 return (Array.isArray(tests)?tests:[]).map(String).filter(x=>!have.has(x));
}
/** Before release: the lines still without a verified value, only on an order whose lines may stay empty. */
export function linesLeftEmpty(order:Rec|null|undefined):EmptyLine[]{
 if(order?.emptyLinesAllowed!==true)return [];
 return recs(order.panels).flatMap(p=>(Array.isArray(p.missingAnalytes)?p.missingAnalytes:[]).map(a=>({testCode:String(p.testCode??""),analyteCode:String(a)})));
}
/** A line may be left empty and filled in later, until the report is released. */
export function mayAddLines(order:Rec|null|undefined,released:boolean,step:string):boolean{
 if(order?.status==="PROCESSED")return step==="verify"||step==="awaitVerify";
 return order?.status==="VERIFIED"&&!released&&linesLeftEmpty(order).length>0&&(step==="release"||step==="verify"||step==="awaitVerify");
}
/** Whether the order's patient can be called now: only while a specimen is awaited, and only when the service reports calls (lastCalledAt is present). */
export function canCallPatient(order:Rec|null|undefined):boolean{
 return !!order&&("lastCalledAt" in order)&&(order.status==="ACCEPTED"||order.status==="RECOLLECT_REQUIRED");
}
