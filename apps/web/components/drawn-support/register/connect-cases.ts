/**
 * Drawn register cases (drawing 17): the records a drawn form creates when the service's strict workflow needs coded values the form does not
 * carry. Each owning service keeps them (insurance V537, referrals V500, transport V920): the drawn fields as written, the drawn state, every
 * step with its permission, second person and reason, audit and outbox in one transaction. A step that reaches an outside party is only held
 * in the outbox for approval. A register shows the service's own records and these cases together; a step on a case goes to the case.
 */
import {currencyCodeNow} from "../../../lib/facility-currency";
import {amountDigits,typedMinor} from "../../../lib/typed-amount";
import {specOf} from "./spec-lookup";
import {short,str} from "./connect-util";
import {nameOf,staffNames} from "./staff-names";
import type {ActFn,ActResult,Bi,Connector,Extra,Input,ReadResult,RegRow} from "./types";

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
 const raw=str(input[field]).trim();
 if(!raw)return {amountMinor:null,currency:null};
 const currency=currencyCodeNow()?.trim().toUpperCase()??"";
 if(amountDigits(currency)===null)return {error:"currency_not_configured"};
 const typed=typedMinor(raw,currency);
 return typed.ok?{amountMinor:typed.minor,currency}:{error:"invalid_amount"};
}
/** The cases are read a hundred at a time, newest first. */
const CUT=100;
const HALF:Bi={en:"Part of this list could not be read. Records may be missing.",fr:"Une partie de cette liste n’a pas pu être lue. Des dossiers peuvent manquer."};
const NEWEST:Bi={en:"Only the newest "+CUT+" records are shown.",fr:"Seuls les "+CUT+" dossiers les plus récents sont affichés."};
const done=(r:CaseAnswer):ActResult=>r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
/**
 * A register joined to its cases. The service's own rows and steps stay as they were; the cases are added to the list, creation makes a case
 * (unless the service creates the record itself), and a drawn step on a case is sent to the case. A drawn step on a service record that the
 * service does not offer answers "use the working screen" instead of changing anything.
 */
export function withCases(conn:Connector,screen:string,io:CaseIO,opts?:{amountField?:string;patient?:(input:Input)=>string|null;keepCreate?:boolean;
 /** More about a case, from the records it is joined to. */
 facts?:(row:RegRow)=>Promise<Extra>;
 /** The note of a step whose form has fields of its own. */
 note?:(step:string,input:Input)=>string|null;
 /** What the step sends besides its note, or why it cannot be sent. */
 more?:(step:string,input:Input)=>Record<string,unknown>|{error:string}}):Connector{
 const found=specOf(screen);
 const stepIds=found?found.screen.acts.map(a=>a.id):[];
 const act:Record<string,ActFn>={};
 for(const id of stepIds){
  const own=conn.act?.[id];
  act[id]=async(row,input,ctx)=>{
   const more=isCase(row)?opts?.more?.(id,input)??{}:{};
   if("error" in more)return {ok:false,error:String(more.error),status:400};
   if(isCase(row))return done(await io.step(row.key,{expectedVersion:row.version,step:id,note:opts?.note?.(id,input)??(str(input.why).trim()||null),...(str(input.unpaidWhy).trim()?{paymentOverrideReason:str(input.unpaidWhy).trim()}:{}),...(str(input.unfitWhy).trim()?{vehicleOverrideReason:str(input.unfitWhy).trim()}:{}),...more}));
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
  const cut=caseRows&&caseRows.length>=CUT?NEWEST:undefined;
  if(base&&base.phase==="ready")return {...base,rows:[...(caseRows??[]),...base.rows],warn:base.warn??(caseRows?cut:HALF),cut:!!base.cut||!caseRows||!!cut};
  // A list this person may not read is no fault: only one that failed is announced.
  if(caseRows)return {phase:"ready",rows:caseRows,ctx:undefined,warn:base?.phase==="unavailable"?HALF:cut,cut:base?.phase==="unavailable"||!!cut};
  return base??{phase:"unavailable"};
 };
 const detail=async(row:RegRow)=>{
  if(!isCase(row))return conn.detail?conn.detail(row):{};
  // The history names the person who did the step; the short reference stands only where this job may not read the staff names.
  const [r,extra,names]=await Promise.all([io.steps(row.key),opts?.facts?.(row),staffNames().catch(()=>new Map<string,string>())]);
  if(!r.ok||!Array.isArray(r.data))return extra?{extra}:null;
  // The step's own words and the state it led to, as the drawing writes them. A record of the register before this one also waits in the list
  // (an accepted request on the assignment page): its steps are read in the words of its own register, where "a1" is another step.
  const from=str((row.raw as Rec).screen),spoken=from&&from!==screen?specOf(from):found;
  const what=(s:Rec):Bi=>{
   const act=spoken?.screen.acts.find(a=>a.id===str(s.step))?.l,to=spoken?.spec.states[str(s.to_status)]?.l;
   const say=(l:"en"|"fr")=>[act?.[l],str(s.from_status)===str(s.to_status)&&act?"":to?.[l]].filter(Boolean).join(" → ");
   return {en:say("en"),fr:say("fr")};
  };
  // A step one person took on their own work, as the hospital allows, is said in the history (self_approved, worked out by the database).
  const own=(s:Rec):Bi=>{const w=what(s);return s.self_approved===true?{en:w.en+" (no second person)",fr:w.fr+" (sans seconde personne)"}:w;};
  return {extra,log:(r.data as Rec[]).map(s=>({at:str(s.occurred_at)||null,by:nameOf(names,str(s.actor_id))||undefined,what:own(s),note:[str(s.note),str(s.vehicle_override_reason)].filter(Boolean).join(" · ")||undefined}))};
 };
 // A record of the service itself is offered only the steps the service has for it; the others would always be refused.
 const offers=(row:RegRow,step:string)=>isCase(row)||(conn.offers?conn.offers(row,step):!!conn.act?.[step]);
 return {...conn,read,act,create,detail,offers};
}
/** A record field that is a patient identifier (UUID) is kept as the patient reference; a typed record number stays a field. */
export const patientUuid=(field:string)=>(input:Input)=>{const v=str(input[field]).trim();return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():null;};
