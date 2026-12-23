/**
 * Drawn register cases (drawing 17): the records a drawn form creates when the service's strict workflow needs coded values the form does not
 * carry. Each owning service keeps them (insurance V537, referrals V500, transport V920): the drawn fields as written, the drawn state, every
 * step with its permission, second person and reason, audit and outbox in one transaction. A step that reaches an outside party is only held
 * in the outbox for approval. A register shows the service's own records and these cases together; a step on a case goes to the case.
 */
import {currencyCodeNow} from "../../../lib/facility-currency";
import {specOf} from "./spec-lookup";
import {short,str} from "./connect-util";
import type {ActFn,ActResult,Connector,Input,ReadResult,RegRow} from "./types";

export type CaseAnswer={ok:true;data:unknown}|{ok:false;error:string;status:number};
export type CaseIO={
 list:(screen:string)=>Promise<CaseAnswer>;
 steps:(id:string)=>Promise<CaseAnswer>;
 create:(body:Record<string,unknown>)=>Promise<CaseAnswer>;
 step:(id:string,body:Record<string,unknown>)=>Promise<CaseAnswer>;
};
type Rec=Record<string,unknown>;
const isCase=(row:RegRow)=>!!row.raw&&typeof row.raw==="object"&&(row.raw as Rec).source==="REGISTER";
export function caseRow(r:Rec):RegRow{
 const f=(r.fields&&typeof r.fields==="object"?r.fields:{}) as Rec;
 const v:Record<string,string>={};
 for(const [k,x] of Object.entries(f))v[k]=str(x);
 return {id:short(r.id),key:str(r.id),st:str(r.status),version:Number(r.version)||undefined,raw:{...r,source:"REGISTER"},
  patientRef:str(r.patient_ref)||undefined,by:str(r.created_by)?short(r.created_by):undefined,at:str(r.updated_at)||str(r.created_at)||null,v,log:[]};
}
/** The drawn amount turned into minor units of the hospital currency (hospital profile); no currency is assumed. */
export function amountOf(input:Input,field:string|undefined):{amountMinor:number|null;currency:string|null}|{error:string}{
 if(!field)return {amountMinor:null,currency:null};
 const raw=str(input[field]).trim().replace(/\s/g,"").replace(",",".");
 if(!raw)return {amountMinor:null,currency:null};
 const n=Number(raw);
 if(!Number.isFinite(n)||n<0)return {error:"invalid_amount"};
 const currency=currencyCodeNow()?.trim().toUpperCase()??"";
 if(!/^[A-Z]{3}$/.test(currency))return {error:"currency_not_configured"};
 const digits=new Intl.NumberFormat("en",{style:"currency",currency}).resolvedOptions().maximumFractionDigits??0;
 return {amountMinor:Math.round(n*10**digits),currency};
}
const done=(r:CaseAnswer):ActResult=>r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
/**
 * A register joined to its cases. The service's own rows and steps stay as they were; the cases are added to the list, creation makes a case
 * (unless the service creates the record itself), and a drawn step on a case is sent to the case. A drawn step on a service record that the
 * service does not offer answers "use the working screen" instead of changing anything.
 */
export function withCases(conn:Connector,screen:string,io:CaseIO,opts?:{amountField?:string;patient?:(input:Input)=>string|null;keepCreate?:boolean}):Connector{
 const found=specOf(screen);
 const stepIds=found?found.screen.acts.map(a=>a.id):[];
 const act:Record<string,ActFn>={};
 for(const id of stepIds){
  const own=conn.act?.[id];
  act[id]=async(row,input,ctx)=>{
   if(isCase(row))return done(await io.step(row.key,{expectedVersion:row.version,step:id,note:str(input.why).trim()||null,...(str(input.unpaidWhy).trim()?{paymentOverrideReason:str(input.unpaidWhy).trim()}:{})}));
   if(own)return own(row,input,ctx);
   return {ok:false,error:"use_working_screen",status:409};
  };
 }
 const create=conn.create&&opts?.keepCreate?conn.create:async(input:Input):Promise<ActResult>=>{
  const fields:Record<string,string>={};
  for(const [k,x] of Object.entries(input))if(/^f\d$/.test(k)&&typeof x==="string"&&x.trim())fields[k]=x.trim();
  const money=amountOf(input,opts?.amountField);
  if("error" in money)return {ok:false,error:money.error,status:400};
  const patientRef=opts?.patient?.(input)??null;
  return done(await io.create({screen,fields,patientRef,...money}));
 };
 const read=async():Promise<ReadResult>=>{
  const [base,cases]=await Promise.all([conn.read?conn.read():Promise.resolve(null),io.list(screen)]);
  const caseRows=cases.ok&&Array.isArray(cases.data)?(cases.data as Rec[]).map(caseRow):null;
  if(base&&base.phase==="ready")return {...base,rows:[...(caseRows??[]),...base.rows]};
  if(caseRows)return {phase:"ready",rows:caseRows,ctx:undefined};
  return base??{phase:"unavailable"};
 };
 const detail=async(row:RegRow)=>{
  if(!isCase(row))return conn.detail?conn.detail(row):null;
  const r=await io.steps(row.key);
  if(!r.ok||!Array.isArray(r.data))return null;
  return {log:(r.data as Rec[]).map(s=>({at:str(s.occurred_at)||null,by:str(s.actor_id)?short(s.actor_id):undefined,
   what:{en:str(s.from_status)+" → "+str(s.to_status),fr:str(s.from_status)+" → "+str(s.to_status)},note:str(s.note)||undefined}))};
 };
 return {...conn,read,act,create,detail};
}
/** A record field that is a patient identifier (UUID) is kept as the patient reference; a typed record number stays a field. */
export const patientUuid=(field:string)=>(input:Input)=>{const v=str(input[field]).trim();return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():null;};
