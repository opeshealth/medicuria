import {csrfHeader} from "../clinical-bff.ts";
import {uuidV4} from "../uuid.ts";
import {readNamesTogether,type NameRecord} from "./names-together.ts";
import {classifyQuery} from "./patient-search.ts";
import {patientNumber,patientNumberSearch,rememberPatientNumbers} from "./patient-number.mjs";
/**
 * The one patient search of the staff pages (POST /api/clinical patients/search through the registry proxy). The service takes one way of
 * searching per request and refuses any other field, and it answers with references only: the names are read together afterwards, for the
 * patients this person may see. The service decides who may search, limits how often, and records every search.
 */
export type FoundPatient={id:string;name:string|null;dob:string|null;age:number|null;sex:string|null;/** The hospital patient number, "" when it is not known to this person. */number?:string};
/** short: too little typed, or words the registry cannot search; denied: this job may not search patients; limited: too many searches in a minute. */
export type PatientSearch={state:"ready"|"short"|"denied"|"signin"|"limited"|"failed";patients:FoundPatient[]};
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const day=(d:string,m:string,y:string)=>{const iso=y+"-"+m+"-"+d,at=new Date(iso+"T00:00:00Z");return Number.isNaN(at.getTime())||at.toISOString().slice(0,10)!==iso?null:iso;};
/** What to ask for the words typed: a patient number (SPH-0000123, also 123), the short code of an older paper, a date of birth (alone or after a name), a phone number or a name. Null when none fits. */
export function searchBody(raw:string):Record<string,string>|null{
 const words=raw.trim().replace(/\s+/g," ");
 const numbered=patientNumberSearch(words);
 if(numbered)return numbered;
 if(/^(?=.*\d)[0-9a-f]{8}$/i.test(words))return {recordPrefix:words.toLowerCase()};
 const born=/^(.*?)\s*(\d{2})\/(\d{2})\/(\d{4})$/.exec(words);
 if(born){
  const dateOfBirth=day(born[2],born[3],born[4]);
  return !dateOfBirth||/\d/.test(born[1])?null:born[1]?{legalName:born[1],dateOfBirth}:{dateOfBirth};
 }
 const q=classifyQuery(words);
 return q.kind==="number"?{patientNumber:q.patientNumber}:q.kind==="phone"?{phone:q.phone}:q.kind==="name"?{legalName:q.legalName}:null;
}
type Post=(body:Record<string,string>,signal?:AbortSignal)=>Promise<{status:number;body:unknown}>;
const post:Post=async(body,signal)=>{
 const res=await fetch("/api/registry/proxy/search",{method:"POST",credentials:"same-origin",cache:"no-store",signal,
  headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":uuidV4(),...csrfHeader()},body:JSON.stringify(body)});
 return {status:res.status,body:await res.json().catch(()=>null)};
};
/** Finds patients by name, number or whole reference. The state tells a refusal, a limit and a failure apart from "nobody found". */
export async function findPatients(raw:string,{signal,limit=20,ask=post,names=readNamesTogether}:{signal?:AbortSignal;limit?:number;ask?:Post;names?:typeof readNamesTogether}={}):Promise<PatientSearch>{
 const words=raw.trim().toLowerCase(),none=(state:PatientSearch["state"]):PatientSearch=>({state,patients:[]});
 let ids:string[];
 if(ID.test(words))ids=[words];
 else{
  const body=searchBody(raw);
  if(!body)return none("short");
  const r=await ask(body,signal);
  rememberPatientNumbers(r.body);
  const items=(r.body as {items?:unknown}|null)?.items;
  if(r.status!==200||!Array.isArray(items))return none(r.status===401?"signin":r.status===403?"denied":r.status===429?"limited":r.status===422?"short":"failed");
  ids=items.map(x=>String((x as {patientId?:unknown}|null)?.patientId??"").toLowerCase()).filter(id=>ID.test(id)).slice(0,limit);
 }
 const who:Record<string,NameRecord|null|undefined>={};
 if(ids.length)await names(ids,a=>{Object.assign(who,a);},{signal});
 const text=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():null;
 return {state:"ready",patients:ids.map(id=>({id,name:text(who[id]?.legalName),dob:text(who[id]?.dateOfBirth),age:Number.isInteger(who[id]?.estimatedAgeYears)?Number(who[id]!.estimatedAgeYears):null,sex:text(who[id]?.administrativeSex),...(patientNumber(id)?{number:patientNumber(id)}:{})}))
  // A whole reference is not a search: it counts only when the registry names the patient to this person.
  .filter(p=>!ID.test(words)||p.name!==null||p.dob!==null)};
}
