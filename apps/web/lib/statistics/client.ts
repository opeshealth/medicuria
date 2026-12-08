// Browser client of the statistics proxy (/api/statistics/<area>). Never throws for expected failures: it returns the Result shape of the analytics client,
// so a screen renders loading / empty / error / offline / unauthorized / forbidden / module-not-enabled states explicitly.
import {classify,type Failure,type Result} from "../analytics/client";
import {isArea,reportingArea} from "./areas.mjs";
import type {StatArea,StatResponse} from "./types";

export type {Failure,Result};
export type Period={from:string;to:string;zone?:string};
export type AreaPart={area:StatArea;ok:true;data:StatResponse}|{area:StatArea;ok:false;failure:Failure};
export type ReportingAreaLoad={id:string;parts:AreaPart[]};

const failure=(kind:Failure["kind"],status:number,code:string,details:string[]=[]):Failure=>({ok:false,kind,status,code,details});
// 503 codes the web tier itself produces. Any other 503 comes from the owning service and means its module is not enabled.
const OWN_503=new Set(["statistics_unavailable","statistics_not_configured","service_token_not_configured","service_token_unavailable"]);

/** True when the owning service answered that its module is not enabled (its own 503, passed through unchanged). */
export function isModuleDisabled(f:Failure):boolean{
 return f.status===503&&!OWN_503.has(f.code);
}

/** One endpoint area for a period. `from` and `to` are local days (YYYY-MM-DD) in `zone` (an IANA id; UTC when absent). */
export async function loadArea(area:StatArea,opts:Period&{signal?:AbortSignal}):Promise<Result<StatResponse>>{
 if(!isArea(area))return failure("notfound",404,"unknown_area");
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return failure("offline",0,"offline");
 try{
  const query=new URLSearchParams({from:opts.from,to:opts.to});
  if(opts.zone)query.set("zone",opts.zone);
  const res=await fetch("/api/statistics/"+area+"?"+query.toString(),{method:"GET",headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",signal:opts.signal});
  let json:any=null;
  try{json=await res.json();}catch{/* a non-JSON body is treated as unavailable */}
  if(res.ok){
   if(!json||typeof json!=="object"||!Array.isArray(json.rows)||!Array.isArray(json.indicators))return failure("unavailable",res.status,"statistics_unavailable");
   const data:StatResponse={...json,notCaptured:Array.isArray(json.notCaptured)?json.notCaptured:[],quality:Array.isArray(json.quality)?json.quality:[]};
   return {ok:true,status:res.status,data};
  }
  const code=typeof json?.error==="string"?json.error:"statistics_unavailable";
  const kind=code==="statistics_not_configured"||code==="service_token_not_configured"?"notconfigured":classify(res.status);
  return failure(kind,res.status,code,Array.isArray(json?.details)?json.details.map(String):[]);
 }catch(e){
  if((e as Error)?.name==="AbortError")return failure("unavailable",0,"aborted");
  return failure(typeof navigator!=="undefined"&&navigator.onLine===false?"offline":"unavailable",0,"statistics_unavailable");
 }
}

/**
 * Every endpoint area of one reporting area, read in parallel. A part that fails is reported as a failed part; it never hides the others.
 * An unknown reporting area gives no parts.
 */
export async function loadReportingArea(id:string,opts:Period&{signal?:AbortSignal}):Promise<ReportingAreaLoad>{
 const reporting=reportingArea(id);
 if(!reporting)return {id,parts:[]};
 const parts=await Promise.all(reporting.areas.map(async(area):Promise<AreaPart>=>{
  const r=await loadArea(area,opts);
  return r.ok?{area,ok:true,data:r.data}:{area,ok:false,failure:r};
 }));
 return {id,parts};
}

/** The responses of the parts that loaded, in order: what flatRows takes. */
export function loadedResponses(load:ReportingAreaLoad):StatResponse[]{
 return load.parts.flatMap(p=>p.ok?[p.data]:[]);
}
