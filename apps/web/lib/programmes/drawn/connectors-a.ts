/**
 * Programme pages part A: the drawn registers served by programmes-core Registers (V040, GET/POST /registers/{register}, POST /registers/{register}/{id}/{step}),
 * the computed use and access report (GET uhc/access-report), credit notes from billing (M19 GET credit-notes) and claims from insurance (M20 GET claims).
 * The drawn steps that a service takes are wired; "Correct with a reason" stays not connected (no correction service). Select values travel as the
 * service's codes, in the drawn option order. Kept apart from connectors.ts (merged at the end of that file) so two writers do not edit the same lines.
 */
import type {Conn,Item,Raw,Write} from "./connectors.ts";
import {SPEC} from "./spec.generated.ts";

const str=(v:unknown)=>v===null||v===undefined?"":Array.isArray(v)?v.map(String).join(", "):typeof v==="object"?"":String(v);
const day=(v:unknown)=>{const x=str(v);return /^\d{4}-\d\d-\d\d/.test(x)?x.slice(0,10):x;};
const num=(v:unknown)=>typeof v==="number"?String(v):str(v);
const money=(amount:unknown,cur:unknown)=>amount===null||amount===undefined||amount===""?"":str(amount)+(cur?" "+str(cur):"");
const items=(b:unknown):Raw[]|null=>{if(!b||typeof b!=="object")return null;const x=(b as Raw).items;return Array.isArray(x)?x as Raw[]:null;};
const array=(b:unknown):Raw[]|null=>Array.isArray(b)?b as Raw[]:null;
const short=(id:string)=>id.length>14?id.slice(0,8):id;

function row(r:Raw,st:string,v:string[],at?:unknown,ref=""):Item{
 const id=str(r.id??r.creditNoteId??r.period);
 const vals:Record<string,string>={};v.forEach((x,i)=>{vals["f"+i]=x;});
 return {id,ref:ref||short(id),st,v:vals,at:at?str(at):undefined,version:typeof r.version==="number"?r.version:undefined,raw:r,patientRef:typeof r.patientRef==="string"?r.patientRef:undefined};
}
/** The drawn option (both languages) of a stored code, by the order of the service's codes. */
const opt=(screen:string,field:number,codes:string[])=>(v:unknown)=>{const i=codes.indexOf(str(v));return i<0?str(v):SPEC.screens[screen]?.f[field]?.opts[i]??str(v);};
/** The service code of a drawn option chosen on the form. */
const code=(screen:string,field:number,codes:string[])=>(v:string|undefined)=>{const i=(SPEC.screens[screen]?.f[field]?.opts??[]).indexOf(v??"");return i<0?null:codes[i];};

/** One register of programmes-core: the list, its create form (fields f0..fn named as the service names them) and the drawn steps it takes. */
function register(name:string,names:(string|null)[],show:(r:Raw)=>string[],steps:Record<string,string[]>,extra?:(vals:Record<string,string>)=>Record<string,unknown>|null):Conn{
 const w:Record<string,Write>={};
 for(const [id,from] of Object.entries(steps))w[id]={when:i=>from.includes(str(i.raw.status)),path:i=>"registers/"+name+"/"+i.id+"/"+id,
  body:(v,i)=>({expectedVersion:i.version,reason:v.why?v.why:null})};
 return {read:{path:"registers/"+name+"?page=0&size=100",list:items,row:r=>row(r,str(r.status),show(r),r.createdAt)},steps:w,
  create:{path:"registers/"+name,body:vals=>{
   const values:Record<string,unknown>={};
   names.forEach((n,i)=>{if(n&&vals["f"+i]!==undefined&&vals["f"+i]!=="")values[n]=vals["f"+i];});
   if(extra){const x=extra(vals);if(!x)return null;Object.assign(values,x);}
   return {values};}}};
}
const CHECKIN=["PAY_THEN_CLAIM","WAIVER_ASKED","EMERGENCY_FIRST"],RISK=["LOW","HIGH"],YES=["true","false"];
const CLAIM_STATE:Record<string,string>={DRAFT:"NEW",VALIDATED:"PENDING",SUBMITTED:"SENT",ADJUDICATED:"OK",APPEALED:"PENDING",SETTLED:"DONE",CANCELLED:"OFF"};

export const PART_A:Record<string,Conn>={
 checkin:register("checkin",["patientRef","problem",null],r=>[str(r.patientRef),str(r.problem),opt("checkin",2,CHECKIN)(r.decision)],{a0:["OPEN"]},
  v=>{const d=code("checkin",2,CHECKIN)(v.f2);return d?{decision:d}:null;}),
 fever:register("fever",["patientRef","temperature","feverDays","dangerSigns",null],
  r=>[str(r.patientRef),typeof r.temperatureTenths==="number"?(r.temperatureTenths/10).toFixed(1):"",num(r.feverDays),str(r.dangerSigns),opt("fever",4,RISK)(r.risk)],{a0:["NEW"]},
  v=>{const k=code("fever",4,RISK)(v.f4);return k?{risk:k}:null;}),
 community:register("community",["area","event","peopleAffected"],r=>[str(r.area),str(r.eventText),num(r.peopleAffected)],{a0:["NEW"],a1:["PENDING"],a2:["PENDING"]}),
 events:register("events",["area","visitDate","findings"],r=>[str(r.area),day(r.visitDate),str(r.findings)],{a0:["NEW"]}),
 investig:register("investig",["subjectRef","investigator","dueDate","findings"],r=>[str(r.subjectRef),str(r.investigator),day(r.dueDate),str(r.findings)],{a0:["NEW"],a1:["PROGRESS"]}),
 contacts:register("contacts",["caseRef","contactName","relationship","lastExposure","followUntil"],
  r=>[str(r.caseRef),str(r.contactName),str(r.relationship),day(r.lastExposure),day(r.followUntil)],{a0:["OPEN"],a1:["OPEN"],a2:["OPEN","ALERT"]}),
 feedback:register("feedback",["from","comment","correctiveAction","dueDate"],r=>[str(r.fromName),str(r.commentText),str(r.correctiveAction),day(r.dueDate)],{a0:["OPEN"],a1:["PROGRESS"]}),
 // The service prices the services from the approved tariffs and splits them by the hospital's scheme share; the typed amounts are not sent.
 estimate:register("estimate",["patientRef","services",null,null,null,null],
  r=>[str(r.patientRef),str(r.serviceCodes),money(r.totalMinor,r.currency),money(r.schemeMinor,r.currency),money(r.patientMinor,r.currency),opt("estimate",5,YES)(String(r.explained))],{a0:["NEW"],a1:["NEW"]},
  v=>{const e=code("estimate",5,YES)(v.f5);return e?{explained:e==="true"}:null;}),
 // The amount is the approved tariff of the service; the typed amount is not sent.
 consume:register("consume",["patientRef","serviceCode",null,"reservationRef"],r=>[str(r.patientRef),str(r.serviceCode),money(r.amountMinor,r.currency),str(r.reservationRef)],{a0:["NEW"],a1:["DONE"]}),
 access:{read:{path:"uhc/access-report?months=12",list:items,row:r=>row(r,str(r.status),[str(r.period),num(r.served),num(r.refused)],undefined,str(r.period))}},
 credit:{read:{path:"credit-notes",via:"billing",list:array,
  row:r=>row(r,"DONE",[short(str(r.invoiceId)),SPEC.screens.credit?.f[1]?.opts[0]??"",money(r.amountMinor,r.currency),str(r.reason)],r.creditedAt,str(r.creditNoteNumber))}},
 claims2:{read:{path:"claims",via:"insurance",list:array,
  row:r=>row(r,CLAIM_STATE[str(r.status)]??str(r.status),[str(r.patientRef),"",money(r.totalMinor,r.currency),""],r.createdAt)}}
};
