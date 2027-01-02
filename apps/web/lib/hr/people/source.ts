// What the HR service (M24) serves today for the drawn lists. A list that is not here is drawn in full but shows "Not connected":
// nothing is made up. Responses are read defensively: a missing field is shown as a dash, never replaced by a guess.
import {facilityDayOf,facilityToday,showTime} from "../../facility-profile";
import {allPages} from "../all-pages";
import {call,type Failure,type Page,type Result} from "../client";
import {mayRead,type ReadName} from "../../app-shell/viewer-access";
import {readKinds,shareReads} from "./batches";
import type {Activity} from "./activity";
import type {MyPayslip} from "../my-payslips";
import {col,type May} from "./model";

export type Row={id:string;ref:string;createdAt:string;status:string;staffId?:string;staffName?:string;staffNo?:string;version?:number;/** The steps the service allows this person now (model.ts offersFor). */may?:May;/** The record is about the reader. */own?:boolean;f:Record<string,string>};
type Item=Record<string,any>;
const s=(v:unknown)=>v===null||v===undefined?"":String(v);
const name=(x:Item)=>[x.givenName,x.familyName].filter(Boolean).join(" ");
const day=(v:unknown)=>s(v).slice(0,10);
/** The hospital's day of a moment: a night shift that starts at 00:30 in Douala is still "yesterday" in UTC. */
const dayAt=(v:unknown)=>v?facilityDayOf(s(v))??day(v):"";
const clock=(v:unknown)=>{if(!v)return "";const d=new Date(s(v));return Number.isNaN(d.getTime())?s(v).slice(11,16):showTime(d,{part:"time"});};
const hours=(a:unknown,b:unknown)=>{const x=Date.parse(s(a)),y=Date.parse(s(b));return Number.isFinite(x)&&Number.isFinite(y)&&y>x?String(Math.round((y-x)/360_000)/10):"";};
/** "19:00 – 07:00": the service keeps the start of a shift and its length. */
export const shiftHours=(start:string,minutes:number)=>{const m=/^(\d{2}):(\d{2})/.exec(start);if(!m||!(minutes>0))return m?m[0]:"";
 const e=(Number(m[1])*60+Number(m[2])+minutes)%1440;return `${m[0]} – ${String(Math.floor(e/60)).padStart(2,"0")}:${String(e%60).padStart(2,"0")}`;};
const ref=(x:Item)=>s(x.reference??x.code??x.runNo??String(x.id??"").slice(0,8).toUpperCase());
const base=(x:Item,status:string):Row=>({id:s(x.id),ref:ref(x),createdAt:s(x.createdAt??x.requestedAt??x.workDate??x.fromDate??x.effectiveDate??x.periodStart??""),status,staffId:x.staffId?s(x.staffId):undefined,staffName:name(x)||undefined,staffNo:x.staffNumber?s(x.staffNumber):undefined,version:typeof x.version==="number"?x.version:undefined,f:{}});
const remap=(m:Record<string,string>)=>(v:unknown)=>m[s(v)]??s(v);

type Adapter={path:string;query?:Record<string,string|number>;items?:(d:any)=>Item[];map:(x:Item)=>Row|null;
 /** When the list needs more than one read (for example the latest pay period first). Returns the raw response the items() reader takes. */
 load?:(signal?:AbortSignal)=>Promise<Result<any>>};
const listOf=(d:any):Item[]=>d?.items??(Array.isArray(d)?d:[]);
/** Overtime is worked and paid when somebody marked it so; a clock record over the same hours is not that step. An older service says only the clock record. */
const overtimeStatus=(x:Item)=>s(x.overtimePaidAt)?"PAID":s(x.overtimeWorkedAt)||x.overtimeWorkedAt===undefined&&x.worked===true?"WORKED":remap({REQUESTED:"SUBMITTED",AUTHORIZED:"AUTHORISED"})(x.status);
/** Changes of employment: the service says whether this person may answer (canDecide). Without the word (an older service) the drawn jobs count. */
const answers=(r:Row,x:Item,...steps:string[]):Row=>{if(typeof x.canDecide==="boolean"&&s(x.status)==="REQUESTED")r.may=Object.fromEntries(steps.map(k=>[k,x.canDecide as boolean]));return r;};
const changesOf=(kinds:string[])=>(d:any)=>(d?.items??[]).filter((x:Item)=>kinds.includes(s(x.kind)));
const credential=(x:Item):Row=>{const r=base({...x,createdAt:x.enteredAt},s(x.status??"PENDING"));r.staffName=name(x)||undefined;return r;};
/** The adjustments of the most recent pay period: the service lists adjustments per period only. */
async function latestPeriodAdjustments(signal?:AbortSignal):Promise<Result<any>>{
 const p=await call<any>("GET","periods",{signal});
 if(!p.ok)return p;
 const latest=[...listOf(p.data)].sort((a,b)=>s(b.periodStart).localeCompare(s(a.periodStart)))[0];
 if(!latest?.id)return {ok:true,status:p.status,data:{items:[]}};
 const r=await call<any>("GET",`periods/${s(latest.id)}/adjustments`,{signal});
 if(!r.ok)return r;
 return {ok:true,status:r.status,data:{items:listOf(r.data).map((x:Item)=>({...x,_period:s(latest.month??latest.code??day(latest.periodStart).slice(0,7))}))}};
}
/** Days from the hospital's today to an ISO date; NaN when there is no date. */
const daysTo=(v:unknown)=>{const d=day(v);if(!d)return NaN;return Math.round((Date.parse(d+"T00:00:00Z")-Date.parse(facilityToday()+"T00:00:00Z"))/86_400_000);};
/** Fallback only while the facility setting hr_expiry_warning_days is read (its install default). Screens pass the setting's value. */
export const EXPIRY_FALLBACK_DAYS=90;
let WATCH_DAYS=EXPIRY_FALLBACK_DAYS;
/** Called once the facility setting is read, so the lists' ENDING / EXPIRING status uses the hospital's window. */
export const setExpiryWindow=(days:number)=>{if(Number.isInteger(days)&&days>0)WATCH_DAYS=days;};
let windowRead:{at:number;done:Promise<void>}|null=null;
/** The lists that say "soon" read the setting themselves, at most once a minute, so they agree with the HR home when they are opened first. */
const readExpiryWindow=():Promise<void>=>{
 if(!windowRead||Date.now()-windowRead.at>60_000)windowRead={at:Date.now(),done:call<{settings?:{key?:string;value?:unknown}[]}>("GET","facility-settings").then(r=>{
  if(r.ok)setExpiryWindow(Number(r.data?.settings?.find(x=>x.key==="hr_expiry_warning_days")?.value));else windowRead=null;})};
 return windowRead.done;
};
const WATCHED=new Set(["contracts","licences"]);
const contractStatus=(x:Item)=>{const st=s(x.status);if(st==="DRAFT")return "SUBMITTED";if(st==="SUPERSEDED")return "ENDED";const n=daysTo(x.effectiveTo);return st==="ACTIVE"&&n>=0&&n<=WATCH_DAYS?"ENDING":st;};
const licenceStatus=(x:Item)=>{const st=s(x.status);if(st!=="VERIFIED")return st==="WITHDRAWN"?"REJECTED":st;const n=daysTo(x.expiresOn);return n<0?"EXPIRED":n<=WATCH_DAYS?"EXPIRING":"VALID";};
const EXIT_KIND:Record<string,string>={RESIGNATION:"RESIGN",END_OF_CONTRACT:"END",RETIREMENT:"RETIRE",DISMISSAL:"DISMISS"};
const ADAPTERS:Record<string,Adapter>={
 attendance:{path:"attendance",map:x=>{const r=base(x,remap({CAPTURED:"RECORDED",DISPUTED:"DISPUTED",APPROVED:"APPROVED",REJECTED:"REJECTED",RETURNED:"REJECTED"})(x.status));
  r.f={date:day(x.workDate),in:clock(x.clockIn),out:clock(x.clockOut),hours:hours(x.clockIn,x.clockOut),overtime:s(x.overtime===true?"1":""),source:s(x.source),comment:s(x.reason??x.note)};return r;}},
 leave:{path:"leave-requests",map:x=>{const r=base(x,s(x.status));r.f={type:s(x.leaveTypeCode??x.leaveType??x.typeCode),from:day(x.fromDate),to:day(x.toDate),days:s(x.days??x.workingDays),cover:s(x.coverName),reason:s(x.reason)};if(typeof x.canDecide==="boolean")r.may={head:x.canDecide,hr:x.canDecide,reject:x.canDecide,
  // No service carries these steps yet; a person cancels their own request from "My leave".
  back:false,submit:false,cancel:false,recall:false,return:false};return r;}},
 shifts:{path:"roster-swaps",map:x=>{const r=base(x,remap({REQUESTED:"COLLEAGUE",PROPOSED:"COLLEAGUE",ACCEPTED:"SUBMITTED"})(x.status));
  r.staffName=[x.requesterGivenName??x.givenName,x.requesterFamilyName??x.familyName].filter(Boolean).join(" ")||undefined;
  r.f={date:x.startsAt?dayAt(x.startsAt):day(x.shiftDate),shift:s(x.templateCode),with:[x.colleagueGivenName,x.colleagueFamilyName].filter(Boolean).join(" "),reason:s(x.reason)};return r;}},
 "pay-periods":{path:"periods",items:d=>d?.items??(Array.isArray(d)?d:[]),map:x=>{const r=base(x,s(x.status));r.f={period:s(x.month??x.code??day(x.periodStart).slice(0,7)),from:day(x.periodStart),to:day(x.periodEnd),payday:day(x.payDate??x.paymentDate)};return r;}},
 accounts:{path:"payment-account-changes",query:{size:100},map:x=>{const r=base(x,remap({REQUESTED:"SUBMITTED"})(x.status));r.f={method:s(x.method??x.kind),mask:s(x.accountMask??x.mask),holder:s(x.holder)};return r;}},
 "shift-templates":{path:"shift-templates",items:d=>d?.items??(Array.isArray(d)?d:[]),map:x=>{const r=base(x,s(x.status??(x.retired===true?"RETIRED":"ACTIVE")));r.f={dept:s(x.departmentCode),name:s(x.code??x.name),hours:shiftHours(s(x.startTime),Number(x.durationMinutes)),cover:s(x.minimumCover??x.cover),rest:""};return r;}},
 profile:{path:"profile-reviews",items:d=>[...(d?.links??[]).map((l:Item)=>({...l,_kind:"link"})),...(d?.credentials??[]).map((c:Item)=>({...c,_kind:"credential"}))],
  map:x=>{const r=base(x,remap({REQUESTED:"SUBMITTED",PENDING:"SUBMITTED"})(x.status??"SUBMITTED"));r.staffName=name(x)||undefined;r.f={field:x._kind==="link"?"Sign-in link":s(x.kind),value:x._kind==="link"?s(x.staffNumber):s(x.title??x.issuingBody??x.number)};return r;}},
 transfers:{path:"changes",query:{size:100,kind:"TRANSFER"},items:d=>(d?.items??[]).filter((x:Item)=>x.kind==="TRANSFER"),map:x=>{const r=base(x,s(x.status));r.f={dept:s(x.departmentCode??x.toDepartmentCode),job:s(x.positionTitle??x.toPositionTitle),from:day(x.effectiveDate),why:s(x.reason)};return answers(r,x,"approve","reject");}},
 // Suspensions read the staff changes SUSPEND, REINSTATE and TERMINATE (each decided by a second person): an applied change shows
 // SUSPENDED or REINSTATED; one not yet decided or not yet due shows PROPOSED.
 // Leaving (TERMINATE) stands on its own list: here a resignation looked like a suspension, and "Order suspension" would have accepted it.
 suspensions:{path:"changes",query:{size:100,kind:"SUSPEND,REINSTATE"},items:changesOf(["SUSPEND","REINSTATE"]),map:x=>{
  const st=s(x.status),applied=st==="APPLIED";const r=base(x,st==="REQUESTED"||st==="APPROVED"||st==="SCHEDULED"?"PROPOSED":applied?(x.kind==="REINSTATE"?"REINSTATED":"SUSPENDED"):st);r.f={why:s(x.reason),from:day(x.effectiveDate),sv:typeof x.staffVersion==="number"?String(x.staffVersion):""};return answers(r,x,"suspend");}},
 // The kind of leaving in the words of the list; the service keeps longer codes (leaving_cases.reason_kind).
 exits:{path:"changes",query:{size:100,kind:"TERMINATE"},items:changesOf(["TERMINATE"]),map:x=>{const r=base(x,remap({REQUESTED:"SUBMITTED",APPROVED:"CLEARING",APPLIED:"CLOSED"})(x.status));r.f={kind:EXIT_KIND[s(x.leavingReason)]??s(x.leavingReason),last:day(x.effectiveDate),notes:s(x.reason)};return answers(r,x,"accept","reject");}},
 units:{path:"organisation",items:d=>d?.departments??[],map:x=>{const r=base(x,"ACTIVE");r.f={name:s(x.name),dept:s(x.code)};return r;}},
 positions:{path:"organisation",items:d=>d?.positions??[],map:x=>{const r=base(x,"");r.f={job:s(x.title),dept:s(x.departmentId)};return r;}},
 "account-links":{path:"profile-reviews",items:d=>d?.links??[],map:x=>{const r=base({...x,createdAt:x.requestedAt},"REQUESTED");r.staffName=name(x)||undefined;r.f={login:s(x.staffNumber)};return r;}},
 licences:{path:"credentials",query:{kind:"LICENCE,REGISTRATION"},map:x=>{const r=credential(x);r.status=licenceStatus(x);r.f={body:s(x.issuer),number:s(x.number),issued:day(x.issuedOn),expires:day(x.expiresOn),file:s(x.documentRef)};return r;}},
 qualifications:{path:"credentials",query:{kind:"QUALIFICATION,CERTIFICATE,SPECIALITY"},map:x=>{const r=credential(x);r.f={title:s(x.title),school:s(x.issuer),year:s(x.issuedOn).slice(0,4)};return r;}},
 adjustments:{path:"periods",load:latestPeriodAdjustments,map:x=>{const r=base(x,remap({REQUESTED:"SUBMITTED"})(x.status));r.f={kind:s(x.kind),period:s(x._period),value:s(x.amount),reason:s(x.reason)};return r;}},
 contracts:{path:"contracts",map:x=>{const r=base({...x,createdAt:x.effectiveFrom},contractStatus(x));
  r.f={type:s(x.payBasis),from:day(x.effectiveFrom),to:day(x.effectiveTo),base:x.baseAmount===undefined?"":[s(x.baseAmount),s(x.currency)].filter(Boolean).join(" "),probation:"",hours:""};return r;}},
 "id-cards":{path:"badges",map:x=>{const r=base({...x,createdAt:x.cardStatus==="ACTIVE"&&s(x.cardIssuedAt)>s(x.issuedAt)?x.cardIssuedAt:x.issuedAt},s(x.status));r.f={why:""};return r;}},
 cover:{path:"roster-revisions",map:x=>{const r=base({...x,createdAt:x.createdAt},remap({DRAFT:"SUBMITTED",SUBMITTED:"SUBMITTED",PUBLISHED:"APPROVED",SUPERSEDED:"APPROVED"})(x.status));
  r.f={date:day(x.periodStart),shift:[s(x.departmentCode),x.revision?"rev. "+s(x.revision):""].filter(Boolean).join(" · "),by:"",why:s(x.reviewNote)};return r;}},
 "attendance-imports":{path:"attendance/imports",map:x=>{const n=Number(x.records)||0,ok=Number(x.approved)||0;const r=base({...x,createdAt:x.importedAt},n>0&&ok===n?"APPLIED":"UPLOADED");
  r.f={name:[day(x.fromDate),day(x.toDate)].filter(Boolean).join(" → "),rows:s(x.records),errors:s(x.skipped)};return r;}},
 overtime:{path:"overtime",map:x=>{const r=base({...x,createdAt:x.startsAt},overtimeStatus(x));
  // Who may take the two last steps is said by the service. Without the word (an older service) the drawn jobs count.
  if(typeof x.mayMarkPaid==="boolean")r.may={worked:x.mayMarkWorked===true,pay:x.mayMarkPaid};
  r.f={date:dayAt(x.startsAt),hours:hours(x.startsAt,x.endsAt),why:s(x.templateCode),worked:x.worked===true?"1":""};return r;}},
 visitors:{path:"visitors/passes",map:x=>{const r=base({...x,createdAt:x.checkedInAt??x.issuedAt},remap({CHECKED_IN:"IN",CHECKED_OUT:"OUT"})(x.status));
  r.f={name:s(x.visitorName),host:"",date:day(x.validFrom??x.checkedInAt),why:s(x.wardLabel),code:s(x.code)};return r;}},
 assignments:{path:"changes",query:{size:100,kind:"TRANSFER,ACTIVATE"},items:changesOf(["TRANSFER","ACTIVATE"]),map:x=>{const r=base(x,remap({REQUESTED:"REQUESTED",APPROVED:"REQUESTED",SCHEDULED:"REQUESTED",APPLIED:"ACTIVE",REJECTED:"REJECTED",CANCELLED:"ENDED"})(x.status));
  r.f={job:s(x.positionTitle),dept:s(x.departmentCode),kind:"MAIN",from:day(x.effectiveDate),to:"",reason:s(x.reason)};return answers(r,x,"approve","reject");}},
 onboarding:{path:"changes",query:{size:100,kind:"ACTIVATE"},items:changesOf(["ACTIVATE"]),map:x=>{const r=base(x,remap({REQUESTED:"READY",APPROVED:"READY",SCHEDULED:"READY",APPLIED:"DONE",REJECTED:"DOCS"})(x.status));
  r.f={start:day(x.effectiveDate),mentor:"",idcard:"",diploma:"",medical:"",badge:"",induction:""};return r;}},
 rehires:{path:"changes",query:{size:100,kind:"REHIRE"},items:d=>(d?.items??[]).filter((x:Item)=>x.kind==="REHIRE"),map:x=>{const r=base(x,remap({APPLIED:"ACTIVE"})(x.status));r.f={from:day(x.effectiveDate),why:s(x.reason)};return answers(r,x,"approve","reject");}}
};
/** Lists kept in the HR service's staff records register (V510, GET/POST /staff-records): the drawn fields are stored as they are. */
export const RECORD_KINDS=["leave-plan","permissions","time-off","absences","oncall","callbacks","renewals","probation","promotions","secondments","acting",
 "documents","permits","privileges","temporary-privileges","competencies","civil-changes","dependants","premiums",
 "retirement","redundancy","clearances","exit-interviews","letters","data-requests","sync-log",
 "missions","medical","accidents","exposures","safety","dosimetry","welfare",
 // V739: the remaining drawn lists
 "vacancies","applications","training","appraisals","discipline","grievances","establishment","workforce-plan","job-descriptions","adverts","interviews","preemployment","offers","externals","cnps-registration","payment-issues","journals","cnps-declarations","tax-declarations","annual-returns","claims","medical-cover","attachments","bonuses","housing","transport","meals","training-plan","mandatory","bonds","improvement-plans","protected-reports","delegate-meetings","revocations","keys","assets","deaths","reminders","hr-rules","audit-reviews","imports"] as const;
const recordRow=(x:Item):Row=>{const r=base(x,s(x.status));const f:Record<string,string>={};for(const [k,v] of Object.entries((x.fields??{}) as Item))f[k]=s(v);
 if(!f.dept&&x.departmentCode)f.dept=s(x.departmentCode);r.f=f;
 if(x.own===true)r.own=true;
 if(Array.isArray(x.may))r.may=Object.fromEntries((col(s(x.kind))?.actions??[]).map(a=>[a.k,x.may.includes(a.k)]));return r;};
for(const k of RECORD_KINDS)ADAPTERS[k]={path:"staff-records",query:{kind:k},map:recordRow};
// Failed and cash payments: the FAILED payment instructions of every run (row id = the instruction, so "Re-send" acts on it),
// followed by the cases recorded by hand in the staff records register (cash, mismatch).
ADAPTERS["payment-issues"]={path:"payments",load:async(signal?:AbortSignal)=>{
 const [p,r]=await Promise.all([call<any>("GET","payments",{signal,query:{status:"FAILED"}}),call<any>("GET","staff-records",{signal,query:{kind:"payment-issues"}})]);
 if(!p.ok)return p;
 return {ok:true,status:p.status,data:{items:[...listOf(p.data).map((x:Item)=>({...x,_payment:true})),...(r.ok?listOf(r.data):[])]}};
},map:x=>{if(!x._payment)return recordRow(x);const r=base(x,"OPEN");r.f={amount:s(x.amount),kind:"FAILED",proof:s(x.failureReason),payment:"1"};return r;}};
/** Final settlements are computed and decided in the payroll registers (V528, /final-settlements): the people list reads them there. */
// The register's own steps map onto the drawn statuses: entered or checked = computed, approved with a recorded payment = paid. The
// signature is not held by the register, so SIGNED stays empty rather than guessed.
ADAPTERS.settlements={path:"final-settlements",map:x=>{const r=base(x,x.paidOn?"PAID":remap({ENTERED:"COMPUTED",CORRECTED:"COMPUTED",SENT_BACK:"COMPUTED",CHECKED:"COMPUTED",APPROVED:"APPROVED"})(x.status));
 // step: the register's own state, so the drawn Approve takes the right step (ENTERED -> check, CHECKED -> decision).
 r.f={notice:s(x.noticePay),leave:s(x.leavePay),severance:s(x.endOfServicePay),loans:s(x.advancesOwed),net:s(x.totalBeforeTax),step:s(x.status)};return r;}};
/** Advances and loans live in the payroll registers (V525, /advances): read here; requests and decisions are taken in Pay. */
// Approved is still "to pay" until the money of an advance or a loan was handed over; only then does pay take it back (OpenDebts.HANDED_OVER).
ADAPTERS.advances={path:"advances",map:x=>{const r=base(x,x.status==="APPROVED"&&(x.kind==="ADVANCE"||x.kind==="LOAN")&&!x.paidOutAt?"APPROVED":remap({REQUESTED:"SUBMITTED",APPROVED:"RECOVERING",STOPPED:"SETTLED",REPAID:"SETTLED"})(x.status));
 const total=Number(x.totalAmount),left=Number(x.leftAmount),monthly=Number(x.monthlyAmount);
 r.f={kind:s(x.kind),amount:s(x.totalAmount),months:monthly>0&&Number.isFinite(total)?String(Math.ceil(total/monthly)):"",repaid:Number.isFinite(total)&&Number.isFinite(left)?String(total-left):"",reason:s(x.reason)};return r;}};
/** The salary scale is the payroll grade grid (V522, /pay-grades): one row per grade and step 0, read here; proposed and approved in Pay. */
ADAPTERS["salary-scales"]={path:"pay-grades",map:x=>{const r=base(x,remap({PROPOSED:"DRAFT",SUPERSEDED:"RETIRED"})(x.status));
 r.f={grade:s(x.code),step:s(x.maxStep),base:s(x.baseAmount),transport:"",housing:"",risk:""};return r;}};
/** Access requests are kept by access administration (M33). Read-only link: the grant requests of this facility, readable by
 *  whoever holds grant-administration authority there (the route refuses anyone else). Decisions stay in access administration. */
async function accessRequests(signal?:AbortSignal):Promise<Result<any>>{
 try{
  const res=await fetch("/api/identity-and-access/grant-admin/requests",{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",signal});
  let json:any=null;try{json=await res.json();}catch{/* non-JSON */}
  if(res.ok)return {ok:true,status:res.status,data:{items:Array.isArray(json?.items)?json.items:[]}};
  const code=typeof json?.error==="string"?json.error:"unavailable";
  return {ok:false,kind:res.status===401||res.status===403?"forbidden":res.status===503?"notconfigured":"unavailable",status:res.status,code,details:[]} as Result<any>;
 }catch{return {ok:false,kind:"unavailable",status:0,code:"unavailable",details:[]} as Result<any>;}
}
/** Stock requests are the stock office's own records (M22 department requests): read through the stores read, never copied here.
 *  Raising, cancelling and receiving stay on the stock request screens, where the server checks unit membership. */
async function stockRequests():Promise<Result<any>>{
 try{
  const {listRequests,OperationsError}=await import("../../stock-requests/api");
  try{return {ok:true,status:200,data:{items:await listRequests({scope:"mine"})}};}
  catch(e){const st=e instanceof OperationsError?(e as any).status??0:0;return {ok:false,kind:st===401||st===403?"forbidden":"unavailable",status:st,code:(e as Error)?.message||"unavailable",details:[]} as Result<any>;}
 }catch{return {ok:false,kind:"unavailable",status:0,code:"unavailable",details:[]} as Result<any>;}
}
ADAPTERS.stock={path:"M22/stores/requests",load:()=>stockRequests(),map:x=>{
 const r=base({...x,id:x.requestNo,reference:x.requestNo,createdAt:x.createdAt},remap({DRAFT:"Draft",HEAD_APPROVAL:"Submitted",SUBMITTED:"Submitted",APPROVED:"Approved",PICKED:"Approved",
  ISSUED:"Issued",PART_ISSUED:"Part issued",RECEIVED:"Received",CANCELLED:"Cancelled",REJECTED:"Rejected"})(x.status));
 r.f={by:s(x.requestedByName??x.requestedBy),neededBy:day(x.neededBy),priority:s(x.priority),reason:""};return r;}};
ADAPTERS.access={path:"identity-and-access/grant-admin/requests",load:accessRequests,map:x=>{
 const r=base({...x,id:x.request_id,createdAt:x.created_at},remap({PENDING:"SUBMITTED",APPROVED:"GRANTED",REJECTED:"REJECTED"})(x.status));
 r.f={job:Array.isArray(x.permissions)?x.permissions.join(", "):s(x.permissions),dept:"",until:day(x.valid_until),reason:""};return r;}};
/** Staff-file entries (family, education, skills, previous jobs, courses, notes, attachment references) of one person or one record. */
export type StaffEntry={id:string;kind:string;fields:Record<string,string>;at:string};
export async function loadStaffEntries(kinds:string[],opts:{staffId?:string;on?:string},signal?:AbortSignal):Promise<Result<StaffEntry[]>>{
 const r=await call<any>("GET","staff-records",{signal,query:{kind:kinds.join(","),staffId:opts.staffId,size:100}});
 if(!r.ok)return r;
 const out=listOf(r.data).map((x:Item)=>({id:s(x.id),kind:s(x.kind),fields:Object.fromEntries(Object.entries((x.fields??{}) as Item).map(([k,v])=>[k,s(v)])),at:s(x.createdAt)}))
  .filter((e:StaffEntry)=>!opts.on||e.fields.on===opts.on);
 return {ok:true,status:r.status,data:out};
}
export const connectedKeys=new Set([...Object.keys(ADAPTERS),"staff"]);
export const isConnected=(key:string)=>connectedKeys.has(key);
/** Lists the service takes writes for: the drawn command to the endpoint that carries it. Anything else is drawn with a disabled Save. */
export const WRITES:Record<string,string[]>={leave:["create","head","hr","reject"]};

/** Lists that not every person of the HR pages may read, with the right each one needs. */
const NEEDS:Record<string,ReadName>={attendance:"hrAttendance","attendance-imports":"hrAttendanceImports",profile:"hrProfileReviews","account-links":"hrProfileReviews",
 visitors:"hrVisitors",stock:"stockRequests",access:"accessRequests"};
/** The right a list needs, when the shell knows it. */
export const readOfList=(key:string):ReadName|undefined=>NEEDS[key];
/** False when the job is known not to hold the right to this list: it is then neither asked nor counted. */
export const mayReadList=(key:string)=>!NEEDS[key]||mayRead(NEEDS[key]);

export type Loaded={rows:Row[];total:number;capped:boolean};
/** One record that is not among the first rows of its list, read by its id (staff records only); null when it is not of this list. */
export async function loadRecord(key:string,id:string,signal?:AbortSignal):Promise<Row|null>{
 if(!(RECORD_KINDS as readonly string[]).includes(key))return null;
 const r=await call<Item>("GET",`staff-records/${encodeURIComponent(id)}`,{signal});
 return r.ok&&r.data?.kind===key?recordRow(r.data):null;
}
/** Several lists at once, each with the answer loadRows gives it: the staff-record lists travel together and identical reads are sent once. */
export async function loadManyRows(keys:readonly string[],signal?:AbortSignal):Promise<Map<string,Result<Loaded>>>{
 const plain=(k:string)=>ADAPTERS[k]?.path==="staff-records"&&!ADAPTERS[k].load;
 const share=shareReads(url=>{const {path,query}=JSON.parse(url) as {path:string;query:Record<string,string|number>};return call<any>("GET",path,{signal,query});});
 const [kinds,others]=await Promise.all([readKinds(keys.filter(plain),query=>call<any>("GET","staff-records",{signal,query})),
  Promise.all(keys.filter(k=>!plain(k)).map(async k=>[k,await loadRows(k,signal,undefined,share)] as const))]);
 return new Map<string,Result<Loaded>>([...[...kinds].map(([k,r])=>[k,r.ok?loadedOf(ADAPTERS[k],r.data,r.status):r as Failure] as const),...others]);
}
export async function loadRows(key:string,signal?:AbortSignal,opts?:{staffId?:string},share?:(url:string)=>Promise<Result<any>>):Promise<Result<Loaded>>{
 const a=ADAPTERS[key];
 if(!a)return {ok:false,kind:"notconfigured",status:0,code:"not_connected",details:[]};
 if(!mayReadList(key))return {ok:false,kind:"forbidden",status:403,code:"forbidden",details:[]};
 const soon=WATCHED.has(key)?readExpiryWindow():null;
 const res=a.load?await a.load(signal):share?await share(JSON.stringify({path:a.path,query:{size:100,...(a.query??{})}})):await call<any>("GET",a.path,{signal,query:{size:100,...(a.query??{}),staffId:opts?.staffId}});
 if(!res.ok)return res;
 await soon;
 return loadedOf(a,res.data,res.status,opts);
}
function loadedOf(a:Adapter,data:any,status:number,opts?:{staffId?:string}):Result<Loaded>{
 const res={data,status};
 const list=a.items?a.items(res.data):(res.data as Page<Item>)?.items??[];
 const total=typeof res.data?.total==="number"?res.data.total:list.length;
 let rows=list.map(a.map).filter((r:Row|null):r is Row=>!!r);
 if(opts?.staffId)rows=rows.filter((r:Row)=>!r.staffId||r.staffId===opts.staffId);
 return {ok:true,status:res.status,data:{rows,total,capped:total>rows.length}};
}

export type Org={departments:{id:string;code:string;name:string;/** The letters a new staff ID of the department starts with. */staffIdLetters?:string}[];positions:{id:string;code:string;title:string;departmentId:string}[]};
/** Staff files and the departments with their positions are read with the right to staff records; a job without it does not ask. */
const NOT_ALLOWED:Failure={ok:false,kind:"forbidden",status:403,code:"forbidden",details:[]};
export const loadOrg=async(signal?:AbortSignal):Promise<Result<Org>>=>mayRead("hrStaff")?call<Org>("GET","organisation",{signal}):NOT_ALLOWED;
export type StaffRow={id:string;staffId:string|null;staffNumber:string;givenName:string;familyName:string;status:string;classification:string;departmentCode:string;positionTitle:string;hireDate:string;/** false: not known yet (lib/hr/hire-date.ts) */hireDateKnown?:boolean;version:number;
 /** Only when the list was asked for it (loadAllStaff withSex); null: not recorded. */sex?:"MALE"|"FEMALE"|null};
/** What people call the staff ID: the one they sign in with. An older staff number stands in only for a file that has none. */
export const idOf=(x:{staffId?:string|null;staffNumber:string})=>x.staffId??x.staffNumber;
export const loadStaffPage=(q:{q?:string;departmentId?:string;status?:string;page:number;size:number;withSex?:boolean},signal?:AbortSignal):Promise<Result<Page<StaffRow>&{sexShown?:boolean}>>=>
 mayRead("hrStaff")?call<Page<StaffRow>&{sexShown?:boolean}>("GET","staff",{signal,query:{q:q.q?.trim()||undefined,departmentId:q.departmentId||undefined,status:q.status||undefined,page:q.page,size:q.size,includeSex:q.withSex?"true":undefined}}):Promise.resolve(NOT_ALLOWED);
/** Every person who fits, for a select, a print or an export. */
export const loadAllStaff=(q:{q?:string;departmentId?:string;status?:string}={},signal?:AbortSignal):Promise<Result<StaffRow[]>>=>allPages((page,size)=>loadStaffPage({...q,page,size},signal));
/** Everybody with their sex. shown=false: this job does not see it, which is not the same as "not recorded". */
export async function loadStaffWithSex(signal?:AbortSignal):Promise<Result<{rows:StaffRow[];shown:boolean}>>{
 let shown=true;
 const r=await allPages(async(page,size)=>{const x=await loadStaffPage({page,size,withSex:true},signal);if(x.ok&&x.data.sexShown!==true)shown=false;return x;});
 return r.ok?{ok:true,status:r.status,data:{rows:r.data,shown}}:r;
}
/** The pay part of one staff file: registration numbers (masked where the service masks them) and payslips. */
export type PayFile={registration:{cnpsNumber:string|null;taxNumber:string|null;status:string}|null;masked:boolean;payslipsShown:boolean;payslips:MyPayslip[];slipLanguage?:string|null};
export const loadPayFile=(staffId:string,signal?:AbortSignal)=>call<PayFile>("GET",`staff/${staffId}/pay-file`,{signal});
export const loadActivity=(signal?:AbortSignal)=>call<{items:Activity[]}>("GET","activity",{signal,query:{size:5}});
export type Failed=Failure;

/** A person's shifts in the most recent rosters (the service serves shifts per roster only). Read-only, newest rosters first. */
export type PersonShift={id:string;startsAt:string;endsAt:string;template:string;overtime:boolean};
export async function loadPersonShifts(staffId:string,signal?:AbortSignal,rosters=4):Promise<Result<PersonShift[]>>{
 const l=await call<any>("GET","rosters",{signal,query:{size:rosters}});
 if(!l.ok)return l;
 const out:PersonShift[]=[];
 for(const r of listOf(l.data).slice(0,rosters)){
  const g=await call<any>("GET",`rosters/${s(r.id)}`,{signal});
  if(!g.ok)return g;
  for(const x of (g.data?.shifts??[]) as Item[])if(s(x.staffId)===staffId)out.push({id:s(x.id),startsAt:s(x.startsAt),endsAt:s(x.endsAt),template:s(x.templateCode),overtime:x.overtime===true});
 }
 out.sort((a,b)=>a.startsAt.localeCompare(b.startsAt));
 return {ok:true,status:l.status,data:out};
}
/** A person's lines in the most recent payroll run. */
export type PersonPay={runRef:string;runStatus:string;currency:string;gross:string;deductions:string;net:string}|null;
export async function loadPersonPay(staffId:string,signal?:AbortSignal):Promise<Result<PersonPay>>{
 const l=await call<any>("GET","runs",{signal,query:{size:1}});
 if(!l.ok)return l;
 const run=listOf(l.data)[0];
 if(!run?.id)return {ok:true,status:l.status,data:null};
 const g=await call<any>("GET",`runs/${s(run.id)}`,{signal});
 if(!g.ok)return g;
 const line=((g.data?.lines??[]) as Item[]).find(x=>s(x.staffId)===staffId);
 return {ok:true,status:g.status,data:line?{runRef:ref(g.data),runStatus:s(g.data?.status),currency:s(line.currency),gross:s(line.gross),deductions:s(line.totalDeductions),net:s(line.net)}:null};
}
/** The latest payment-account change of a person: only the masked account is served, never the number. */
export type PersonAccount={method:string;mask:string;status:string;at:string}|null;
export async function loadPersonAccount(staffId:string,signal?:AbortSignal):Promise<Result<PersonAccount>>{
 const l=await call<any>("GET","payment-account-changes",{signal,query:{staffId,size:20}});
 if(!l.ok)return l;
 const rows=listOf(l.data).filter(x=>!x.staffId||s(x.staffId)===staffId);
 const x=rows.find(r=>s(r.status)==="APPROVED")??rows[0];
 return {ok:true,status:l.status,data:x?{method:s(x.method??x.kind),mask:s(x.accountMask??x.mask),status:s(x.status),at:day(x.decidedAt??x.createdAt)}:null};
}

/** Contracts ending and verified credentials expiring within the window: the counts the HR home shows. */
export type Expiring={contracts:number;credentials:number};
export async function loadExpiring(days:number=WATCH_DAYS,signal?:AbortSignal):Promise<Result<Expiring>>{
 const [c,k]=await Promise.all([call<any>("GET","contracts",{signal,query:{expiringWithinDays:days,size:1}}),call<any>("GET","credentials",{signal,query:{expiringWithinDays:days,size:1}})]);
 if(!c.ok)return c;
 if(!k.ok)return k;
 return {ok:true,status:k.status,data:{contracts:Number(c.data?.total)||0,credentials:Number(k.data?.total)||0}};
}
/** Whether a staff record is linked to a sign-in account, and its latest link request. */
export type AccountLink={linked:boolean;request:{status:string;requestedAt:string;decidedAt:string;note:string}|null};
export async function loadAccountLink(staffId:string,signal?:AbortSignal):Promise<Result<AccountLink>>{
 const r=await call<any>("GET",`staff/${encodeURIComponent(staffId)}/account-link`,{signal});
 if(!r.ok)return r;
 const q=r.data?.request;
 return {ok:true,status:r.status,data:{linked:r.data?.linked===true,request:q?{status:s(q.status),requestedAt:s(q.requestedAt),decidedAt:s(q.decidedAt),note:s(q.decisionNote)}:null}};
}
