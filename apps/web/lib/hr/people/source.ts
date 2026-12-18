// What the HR service (M24) serves today for the drawn lists. A list that is not here is drawn in full but shows "Not connected":
// nothing is made up. Responses are read defensively: a missing field is shown as a dash, never replaced by a guess.
import {call,type Failure,type Page,type Result} from "../client";

export type Row={id:string;ref:string;createdAt:string;status:string;staffId?:string;staffName?:string;staffNo?:string;version?:number;f:Record<string,string>};
type Item=Record<string,any>;
const s=(v:unknown)=>v===null||v===undefined?"":String(v);
const name=(x:Item)=>[x.givenName,x.familyName].filter(Boolean).join(" ");
const day=(v:unknown)=>s(v).slice(0,10);
const clock=(v:unknown)=>{if(!v)return "";const d=new Date(s(v));return Number.isNaN(d.getTime())?s(v).slice(11,16):d.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",hour12:false});};
const hours=(a:unknown,b:unknown)=>{const x=Date.parse(s(a)),y=Date.parse(s(b));return Number.isFinite(x)&&Number.isFinite(y)&&y>x?String(Math.round((y-x)/360_000)/10):"";};
const ref=(x:Item)=>s(x.reference??x.code??x.runNo??String(x.id??"").slice(0,8).toUpperCase());
const base=(x:Item,status:string):Row=>({id:s(x.id),ref:ref(x),createdAt:s(x.createdAt??x.requestedAt??x.workDate??x.fromDate??x.effectiveDate??x.periodStart??""),status,staffId:x.staffId?s(x.staffId):undefined,staffName:name(x)||undefined,staffNo:x.staffNumber?s(x.staffNumber):undefined,version:typeof x.version==="number"?x.version:undefined,f:{}});
const remap=(m:Record<string,string>)=>(v:unknown)=>m[s(v)]??s(v);

type Adapter={path:string;query?:Record<string,string|number>;items?:(d:any)=>Item[];map:(x:Item)=>Row|null};
const ADAPTERS:Record<string,Adapter>={
 attendance:{path:"attendance",map:x=>{const r=base(x,remap({CAPTURED:"RECORDED",DISPUTED:"DISPUTED",APPROVED:"APPROVED",REJECTED:"REJECTED",RETURNED:"REJECTED"})(x.status));
  r.f={date:day(x.workDate),in:clock(x.clockIn),out:clock(x.clockOut),hours:hours(x.clockIn,x.clockOut),overtime:s(x.overtime===true?"1":""),source:s(x.source),comment:s(x.reason??x.note)};return r;}},
 leave:{path:"leave-requests",map:x=>{const r=base(x,s(x.status));r.f={type:s(x.leaveTypeCode??x.leaveType??x.typeCode),from:day(x.fromDate),to:day(x.toDate),days:s(x.days??x.workingDays),cover:"",reason:""};return r;}},
 shifts:{path:"roster-swaps",map:x=>{const r=base(x,remap({REQUESTED:"COLLEAGUE",PROPOSED:"COLLEAGUE",ACCEPTED:"SUBMITTED"})(x.status));
  r.staffName=[x.requesterGivenName??x.givenName,x.requesterFamilyName??x.familyName].filter(Boolean).join(" ")||undefined;
  r.f={date:day(x.startsAt??x.shiftDate),shift:s(x.templateCode),with:[x.colleagueGivenName,x.colleagueFamilyName].filter(Boolean).join(" "),reason:s(x.reason)};return r;}},
 "pay-periods":{path:"periods",items:d=>d?.items??(Array.isArray(d)?d:[]),map:x=>{const r=base(x,s(x.status));r.f={period:s(x.month??x.code??day(x.periodStart).slice(0,7)),from:day(x.periodStart),to:day(x.periodEnd),payday:day(x.payDate??x.paymentDate)};return r;}},
 accounts:{path:"payment-account-changes",query:{size:100},map:x=>{const r=base(x,remap({REQUESTED:"SUBMITTED"})(x.status));r.f={method:s(x.method??x.kind),mask:s(x.accountMask??x.mask),holder:s(x.holder)};return r;}},
 "shift-templates":{path:"shift-templates",items:d=>d?.items??(Array.isArray(d)?d:[]),map:x=>{const r=base(x,s(x.status??"ACTIVE"));r.f={dept:s(x.departmentCode),name:s(x.code??x.name),hours:hours("2000-01-01T"+s(x.startTime)+":00Z",x.endTime?"2000-01-01T"+s(x.endTime)+":00Z":null),cover:s(x.minimumCover??x.cover),rest:""};return r;}},
 profile:{path:"profile-reviews",items:d=>[...(d?.links??[]).map((l:Item)=>({...l,_kind:"link"})),...(d?.credentials??[]).map((c:Item)=>({...c,_kind:"credential"}))],
  map:x=>{const r=base(x,remap({REQUESTED:"SUBMITTED",PENDING:"SUBMITTED"})(x.status??"SUBMITTED"));r.staffName=name(x)||undefined;r.f={field:x._kind==="link"?"Sign-in link":s(x.kind),value:x._kind==="link"?s(x.staffNumber):s(x.title??x.issuingBody??x.number)};return r;}},
 transfers:{path:"changes",query:{size:100},items:d=>(d?.items??[]).filter((x:Item)=>x.kind==="TRANSFER"),map:x=>{const r=base(x,s(x.status));r.f={dept:s(x.departmentCode??x.toDepartmentCode),job:s(x.positionTitle??x.toPositionTitle),from:day(x.effectiveDate),why:s(x.reason)};return r;}},
 rehires:{path:"changes",query:{size:100},items:d=>(d?.items??[]).filter((x:Item)=>x.kind==="REHIRE"),map:x=>{const r=base(x,remap({APPLIED:"ACTIVE"})(x.status));r.f={from:day(x.effectiveDate),why:s(x.reason)};return r;}}
};
export const connectedKeys=new Set([...Object.keys(ADAPTERS),"staff"]);
export const isConnected=(key:string)=>connectedKeys.has(key);
/** Lists the service takes writes for: the drawn command to the endpoint that carries it. Anything else is drawn with a disabled Save. */
export const WRITES:Record<string,string[]>={leave:["create","head","hr","reject"]};

export type Loaded={rows:Row[];total:number;capped:boolean};
export async function loadRows(key:string,signal?:AbortSignal,opts?:{staffId?:string}):Promise<Result<Loaded>>{
 const a=ADAPTERS[key];
 if(!a)return {ok:false,kind:"notconfigured",status:0,code:"not_connected",details:[]};
 const res=await call<any>("GET",a.path,{signal,query:{size:100,...(a.query??{}),staffId:opts?.staffId}});
 if(!res.ok)return res;
 const list=a.items?a.items(res.data):(res.data as Page<Item>)?.items??[];
 const total=typeof res.data?.total==="number"?res.data.total:list.length;
 let rows=list.map(a.map).filter((r:Row|null):r is Row=>!!r);
 if(opts?.staffId)rows=rows.filter((r:Row)=>!r.staffId||r.staffId===opts.staffId);
 return {ok:true,status:res.status,data:{rows,total,capped:total>rows.length}};
}

export type Org={departments:{id:string;code:string;name:string}[];positions:{id:string;code:string;title:string;departmentId:string}[]};
export const loadOrg=(signal?:AbortSignal)=>call<Org>("GET","organisation",{signal});
export type StaffRow={id:string;staffId:string|null;staffNumber:string;givenName:string;familyName:string;status:string;classification:string;departmentCode:string;positionTitle:string;hireDate:string};
export const loadStaffPage=(q:{q?:string;departmentId?:string;status?:string;page:number;size:number},signal?:AbortSignal)=>
 call<Page<StaffRow>>("GET","staff",{signal,query:{q:q.q?.trim()||undefined,departmentId:q.departmentId||undefined,status:q.status||undefined,page:q.page,size:q.size}});
export type Failed=Failure;
