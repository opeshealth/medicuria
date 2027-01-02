/**
 * What every register file uses: the shapes of a register (Binding) and of a step (Wire), the words and dates of a row, and how a refused or
 * failed read is named. No register and no address of a service is written here.
 */
import type {Lang,Row} from "../model.ts";
import type {FieldDef,Bi} from "../spec-types.ts";
import {showTime,showDate} from "../../../facility-profile";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {OperationsError} from "../../../facility-configuration/api";

export type Kind="signin"|"forbidden"|"error"|"offline"|"off";

/** stepsUnread: the list was read, but not the steps recorded on its records, so a state may be older than shown. */
export type ReadResult={ok:true;items:unknown[];stepsUnread?:"forbidden"|"error";/** The service may hold more records than these. */cut?:boolean;/** A second list of this page that did not answer: named, so that the page never seems complete. */missing?:Bi}|{ok:false;kind:Kind;code:string};
export type Values=Record<string,string|boolean|File|null|undefined>;
/** text: said after the step in place of "Saved", when the service answered with a result the person must read (a check that passed or failed). */
export type ActResult={ok:true;shown?:{label:string;value:string;note:string};text?:string}|{ok:false;code:string};
export type Ctx={lang:Lang;who:(id:unknown)=>string;patient:(id:unknown)=>string;
 /** Who stands on an audit line: name, staff ID and job, or the system in words. Given by the page for the registers that name their people in `actorRefs`. */
 actor?:(id:unknown,action?:unknown)=>string;
 /** What an audit line is about: the patient with the record number, a member of staff by name, otherwise a dash. */
 record?:(id:unknown)=>string};
export type Wire={
 run:(row:Row,values:Values,ctx:Ctx)=>Promise<ActResult>;
 /** Fields the service needs that the drawing does not have, shown after the drawn ones. */
 add?:FieldDef[];
 /** Fields asked in place of the drawn ones, where the drawn ones ask for something the service does not take (a Passed or Failed the server finds out itself). */
 instead?:FieldDef[];
 /** The service takes no reason here: the drawn reason box is not asked, and the form says so. */
 noReason?:boolean;
 /** The step takes the account of the row, or its job, away: the form says which decisions are left without anybody. The row's key is the account. */
 endsAccount?:boolean;
 check?:(values:Values,ctx:Ctx)=>string|null;
 /** The step is only written in the record's history: the system does not carry it out. Its button reads "Write a note", never the name of the step. */
 recordOnly?:boolean;
 /** Why the step stays record only, shown in its form. */
 recordOnlyWhy?:Bi;
 /** The drawing asks for a second person, but the service has its own rule about who may: the button is left to it. */
 serviceSaysWho?:boolean;
 /** What the step really does, when its drawn words say less. Shown in its form. */
 about?:Bi;
};
export type Binding={
 read:()=>Promise<ReadResult>;
 map:(raw:Record<string,unknown>,ctx:Ctx)=>Row;
 /** History lines the list does not carry and the service gives for one record; shown on the record page, newest first. Empty when it was not read. */
 history?:(key:string,ctx:Ctx)=>Promise<Row["log"]>;
 patientRefs?:(raw:Record<string,unknown>)=>unknown[];
 /** The people on the lines of the list, for a list that shows them with staff ID and job. */
 actorRefs?:(raw:Record<string,unknown>)=>unknown[];
 /** The fields shown as columns of the list, in this order, where the drawn first fields leave out what the list must say. */
 columns?:readonly string[];
 /** Said when the list was read and holds nothing, where a plain "nothing here" would mislead. */
 none?:Bi;
 /** Why the steps and forms that are not connected are not. */
 why:Bi;
 acts?:Record<string,Wire>;
 /** The working forms of this page (behind "Other forms") do what the drawn form cannot carry: a chosen patient, coded reasons, evidence. A drawn button
  * without a service call of its own opens them. Nothing is noted by hand instead, or a request would seem made that no service holds. */
 forms?:boolean;
 /** Drawn steps ("create" is the main button) that the page's working form really does. The button opens that form for a person who holds its right
  * (work-rights.mjs, "form.<register>.<step>"); for anybody else it stays the note it was. */
 working?:readonly string[];
 /** The address of the page where a new record of this register is really made: the main button goes there and no note is offered instead. */
 makeAt?:string;
 tools?:Record<string,(items:Record<string,unknown>[],ctx:Ctx,values?:Values)=>Promise<{ok:true;text:string}|{ok:false;code:string}>>;
 /** Fields a tool's service needs that the drawing does not have, shown after the drawn ones. */
 toolAdd?:Record<string,FieldDef[]>;
 /** The drawn create form, when a service takes it as drawn: run gets the drawn values (plus `add`). */
 create?:CreateWire;
};
export type CreateWire={
 run:(values:Values,ctx:Ctx)=>Promise<ActResult>;add?:FieldDef[];check?:(values:Values,ctx:Ctx)=>string|null;
 /** Reads the lists the form chooses from and gives all its fields; a refusal code when a list could not be read. */
 load?:()=>Promise<{fields:FieldDef[]}|{code:string}>;
 /** The form only writes a note in the register: nothing is made in the hospital. Said on the form, with why. */
 recordOnly?:boolean;recordOnlyWhy?:Bi;
 /** Drawn fields the service does not take: they are not asked, so nobody fills in a required box that is thrown away. */
 without?:readonly string[];
 /** What the form really does, when its drawn words say less. Shown in the form. */
 about?:Bi;
};

export const s=(v:unknown)=>v==null?"":String(v);
export const arr=(v:unknown):string[]=>Array.isArray(v)?v.map(String):[];
export const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const plain=(v:unknown)=>{const x=s(v);return UUID.test(x)?"":x;};

export const when=(v:unknown,lang:Lang)=>{const x=s(v);if(!x||Number.isNaN(Date.parse(x)))return "";return showTime(x);void lang;};
export const dateOnly=(v:unknown,lang:Lang)=>{const x=s(v);if(!x||Number.isNaN(Date.parse(x)))return "";return showDate(x,lang);};
export const joinWords=(v:unknown,lang:Lang)=>arr(v).map(x=>word(lang,x)).join(", ");

/** The drawing's state code for a state a service reports; an unknown state keeps its own code. */
const GENERIC:Record<string,string>={
 ACTIVE:"ACTIVE",APPROVED:"CHECKED",VERIFIED:"CHECKED",PENDING:"SUBMITTED",PENDING_VERIFICATION:"SUBMITTED",REQUESTED:"SUBMITTED",SUBMITTED:"SUBMITTED",
 REVIEWED:"SUBMITTED",SERVICE_REVIEWED:"SUBMITTED",
 PROPOSED:"SUBMITTED",DRAFT:"DRAFT",SERVICE_DRAFT:"DRAFT",PLANNED:"DRAFT",OPEN:"OPEN",REVOKED:"CLOSED",WITHDRAWN:"CLOSED",CLOSED:"CLOSED",EXPIRED:"CLOSED",
 ENDED:"CLOSED",COMPLETED:"DONE",DONE:"DONE",
 DELIVERED:"DONE",FULFILLED:"DONE",PROCESSED:"DONE",SUCCEEDED:"DONE",RESOLVED:"DONE",ACCEPTED:"CLOSED",REJECTED:"REJECTED",DENIED:"REJECTED",FAILED:"FAILED",
 FAIL:"FAILED",DOWN:"FAILED",ERROR:"FAILED",
 DEGRADED:"FAILED",RETIRED:"RETIRED",SUPERSEDED:"RETIRED",INACTIVE:"RETIRED",HELD:"HELD",QUARANTINED:"HELD",ESCALATED:"HELD",QUEUED:"QUEUED",
 RECEIVED:"QUEUED",PUBLISHED:"PUBLISHED",SERVICE_PUBLISHED:"PUBLISHED",
 SUSPENDED:"SUSPENDED",HEALTHY:"ACTIVE",OK:"ACTIVE",READY:"ACTIVE",RUNNING:"OPEN",MITIGATING:"OPEN",ACKNOWLEDGED:"OPEN",MITIGATED:"CHECKED",REOPENED:"OPEN",
 VALIDATING:"OPEN",STALE:"FAILED"
};
export const stateOf=(code:unknown)=>{const c=s(code).toUpperCase();return GENERIC[c]??(c||"OPEN");};

/** What a service or its web door answers when this part is not switched on or not installed here: no fault, and asking again cannot help. */
const NOT_HERE=/not_configured|not_enabled|unconfigured|not_deployed|(?:^|_)gated?(?:_|$)|^module_not_authorized$|^cell_not_integrated$/;
/** No answer is "offline" only when this device has no network; a slow or restarting service is a failed read. */
const noNetwork=()=>typeof navigator!=="undefined"&&navigator.onLine===false;
/** A refused or failed read, as the register's page words it. */
export function fromStatus(status:number,code:string):{ok:false;kind:Kind;code:string}{
 const off=NOT_HERE.test(code);
 return {ok:false,code,kind:off?"off":status===401?"signin":status===403?"forbidden":code==="offline"||(status===0&&noNetwork())?"offline":"error"};
}
export const fromKind=(f:{kind:string;status:number;code:string}):{ok:false;kind:Kind;code:string}=>({
  ok:false,code:f.code,
  kind:f.kind==="unauthorized"?"signin":f.kind==="forbidden"?"forbidden":f.kind==="offline"?"offline":f.kind==="notconfigured"||NOT_HERE.test(f.code)?"off":"error"});
export const fromThrown=(e:unknown):{ok:false;kind:Kind;code:string}=>e instanceof OperationsError?fromStatus(e.status,e.message):fromStatus(0,"unavailable");
export type Plain={ok:true;status:number;data:unknown}|{ok:false;status:number;code?:string;error?:string;kind?:string};

export function listOf(r:Plain):ReadResult{
 if(!r.ok){const f=r as {status:number;code?:string;error?:string;kind?:string};
  return f.kind?fromKind(f as {kind:string;status:number;code:string}):fromStatus(f.status,f.code??f.error??"unavailable");}
 const d=r.data as {items?:unknown[]}|unknown[]|null;
 const items=Array.isArray(d)?d:Array.isArray((d as {items?:unknown[]})?.items)?(d as {items:unknown[]}).items:null;
 return items?{ok:true,items}:{ok:false,kind:"error",code:"invalid_response"};
}
/** The most pages of 100 one register reads, so a list never grows without end. */
const MAX_PAGES=10;
/** Reads a list page by page: with one page only, the oldest open case would leave the screen without a word. */
export async function allPages(read:(limit:number,offset:number)=>Promise<Plain>):Promise<ReadResult>{
 const items:unknown[]=[];
 for(let n=0;n<MAX_PAGES;n++){
  const r=listOf(await read(100,n*100));
  if(!r.ok)return r;
  items.push(...r.items);
  if(r.items.length<100)break;
 }
 return {ok:true,items,cut:items.length>=MAX_PAGES*100};
}
export const refusal=(r:{ok:false;status:number;code?:string;error?:string}):ActResult=>({ok:false,code:r.code??r.error??"refused"});

export const row=(key:string,st:string,v:Record<string,string>,x:Partial<Row>={}):Row=>({key,st,v,log:[],files:[],...x});

export type R=Record<string,unknown>;

/** The answer for a list this person is known not to be allowed to read: it is not asked for. */
export const NOT_YOURS:ReadResult={ok:false,kind:"forbidden",code:"authority_denied"};
export const why5=(v:Values)=>s(v.why).trim().length>=5?null:"reason";

/** The row version each step must name (optimistic concurrency); kept from the last read, never invented. Several registers share this map, so each
 * writes its own prefix: o: operations items, f: formulary, p: packages, a: activations, inc: incidents, i: interruptions. */
export const versions=new Map<string,number>();
export const pageList=async<T,>(c:Promise<unknown>,/** The size asked for: a page that long may not be the whole list. */size?:number):Promise<ReadResult>=>{const r=listOf(await c as Plain);return r.ok&&size?{...r,cut:r.items.length>=size}:r;};
export const svcPost=async(call:Promise<{ok:boolean;code?:string}>):Promise<ActResult>=>{const r=await call;return r.ok?{ok:true}:{ok:false,code:r.code??"refused"};};
export const pick=(v:unknown,opts:string)=>{
 const x=s(v);const hit=opts.split(";").find(o=>o===x||o.split("|").includes(x)||o.split("|")[0].toUpperCase().replace(/ /g,"_")===x);
 return hit?hit.split("|")[0].toUpperCase().replace(/ /g,"_"):"";};
