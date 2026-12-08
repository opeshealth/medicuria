// Hospital statistician: the patient records behind one figure. The allow-list of the browser proxy (app/api/statistics/[area]/records/route.ts),
// the address of the screen, and the browser client. Only the clinical areas have such records, and every read needs a reason that the
// clinical service stores with its audit entry. Nothing here writes a row, a name or an identifier to a log, to storage or to an address.
// Pure functions except loadRecords, whose fetch can be replaced (tests/statistics_patient_records.test.mjs).
import {areaService,isArea,upstreamPath} from "./areas.mjs";
import {statQuery} from "./proxy-policy.mjs";
import {BREAKDOWN_KEYS} from "./table.mjs";

/**
 * @typedef {import("./types").Breakdown} Breakdown
 * @typedef {{area:string,indicator:string,breakdown:Breakdown,from:string,to:string}} RecordsRequest which figure, never who
 * @typedef {{type:string,when:string,healthId:string,name:string,sex:string,age:number|null,place:string,status:string}} PatientRecord
 *   one line of the list; the service's internal identifiers of the person and of the record are left out
 * @typedef {"reason"|"refused"|"unavailable"|"signin"|"failed"} RecordsFailureKind
 *   reason: no valid reason was given; refused: no permission; unavailable: this figure has no patient records; signin: the session ended
 * @typedef {{ok:true,total:number,rows:PatientRecord[],nextCursor:string|null}} RecordsPage
 * @typedef {{ok:false,kind:RecordsFailureKind,status:number,code:string}} RecordsFailure
 * @typedef {"unsupported_filter"|"invalid_indicator"|"invalid_breakdown"|"invalid_period"|"invalid_zone"|"reason_required"|"invalid_cursor"|"invalid_limit"} RecordsQueryError
 */

/** The readable address of the screen. */
export const RECORDS_PAGE="/workforce/statistics/patient-records";
/** The figure's reporting area in the address. Not "area": every registered address drops an "area" selector on the way in (workforce-routes canonicalRedirect). */
export const AREA_PARAM="reportingArea";
/** The length of a reason the clinical service accepts. */
export const REASON_MIN=10;
export const REASON_MAX=200;
/** Rows asked for per page by the screen, and the most the proxy lets through. */
export const PAGE_SIZE=50;
export const MAX_LIMIT=100;

const INDICATOR=/^[a-z][a-z0-9_]{0,39}\.[a-z][a-z0-9_]{0,79}$/;
const CURSOR=/^[A-Za-z0-9_.~+/=:-]{1,512}$/;
const LIMIT=/^[1-9]\d{0,2}$/;
const CONTROL=/[\u0000-\u001f\u007f-\u009f]/;
const VALUE_MAX=120;
const PARAMS=new Set(["indicator","breakdown","from","to","zone","reason","cursor","limit"]);

/** True for the areas whose figures are counted from patient records the clinical service can list. @param {unknown} area @returns {boolean} */
export function isRecordsArea(area){return areaService(area)==="clinical";}

/** A reason as it is sent: spaces tidied, 10 to 200 characters, no control characters; null when it cannot be used. @param {unknown} text @returns {string|null} */
export function cleanReason(text){
 if(typeof text!=="string")return null;
 const tidy=text.replace(/\s+/g," ").trim();
 return tidy.length<REASON_MIN||tidy.length>REASON_MAX||CONTROL.test(tidy)?null:tidy;
}

/** A breakdown with only the keys of the contract, in the order of the contract, each a short plain text; null when anything else is in it. @param {unknown} value @returns {Breakdown|null} */
export function cleanBreakdown(value){
 if(value===null||typeof value!=="object"||Array.isArray(value))return null;
 const given=/** @type {Record<string,unknown>} */(value);
 for(const key of Object.keys(given))if(!BREAKDOWN_KEYS.includes(key))return null;
 /** @type {Record<string,string>} */
 const out={};
 for(const key of BREAKDOWN_KEYS){
  if(!Object.hasOwn(given,key))continue;
  const v=given[key];
  if(typeof v!=="string"||v.length<1||v.length>VALUE_MAX||CONTROL.test(v))return null;
  out[key]=v;
 }
 return out;
}

/**
 * The only query the records proxy forwards. `indicator`, `from`, `to` and `reason` are required; `breakdown` (a JSON object), `zone`, `cursor`
 * and `limit` are optional. Every parameter may be given once. Anything else is refused, so no name or identifier can be sent as a filter.
 * @param {URLSearchParams} search
 * @returns {{ok:true,query:URLSearchParams}|{ok:false,error:RecordsQueryError}}
 */
export function recordsQuery(search){
 for(const key of search.keys())if(!PARAMS.has(key))return {ok:false,error:"unsupported_filter"};
 const indicator=search.getAll("indicator");
 if(indicator.length!==1||!INDICATOR.test(indicator[0]))return {ok:false,error:"invalid_indicator"};
 const period=new URLSearchParams();
 for(const key of ["from","to","zone"])for(const v of search.getAll(key))period.append(key,v);
 const checked=statQuery(period);
 if(!checked.ok)return {ok:false,error:checked.error==="invalid_zone"?"invalid_zone":"invalid_period"};
 const raw=search.getAll("breakdown");
 if(raw.length>1)return {ok:false,error:"invalid_breakdown"};
 let breakdown=null;
 if(raw.length===1){
  if(raw[0].length>4000)return {ok:false,error:"invalid_breakdown"};
  let parsed;
  try{parsed=JSON.parse(raw[0]);}catch{return {ok:false,error:"invalid_breakdown"};}
  breakdown=cleanBreakdown(parsed);
  if(!breakdown)return {ok:false,error:"invalid_breakdown"};
 }
 const reasons=search.getAll("reason");
 const reason=reasons.length===1?cleanReason(reasons[0]):null;
 if(!reason)return {ok:false,error:"reason_required"};
 const cursor=search.getAll("cursor");
 if(cursor.length>1||(cursor.length===1&&!CURSOR.test(cursor[0])))return {ok:false,error:"invalid_cursor"};
 const limit=search.getAll("limit");
 if(limit.length>1||(limit.length===1&&(!LIMIT.test(limit[0])||Number(limit[0])>MAX_LIMIT)))return {ok:false,error:"invalid_limit"};
 const query=new URLSearchParams();
 query.set("indicator",indicator[0]);
 if(breakdown&&Object.keys(breakdown).length>0)query.set("breakdown",JSON.stringify(breakdown));
 checked.query.forEach((value,key)=>query.set(key,value));
 query.set("reason",reason);
 if(cursor.length===1)query.set("cursor",cursor[0]);
 query.set("limit",limit.length===1?limit[0]:String(PAGE_SIZE));
 return {ok:true,query};
}

/** The full upstream address, or null for an area without patient records. @param {unknown} area @param {URLSearchParams} query a result of recordsQuery @param {string} origin a result of statOrigin @returns {string|null} */
export function recordsUpstream(area,query,origin){
 const path=isRecordsArea(area)?upstreamPath(area):null;
 if(!path)return null;
 const url=new URL(path+"/records",origin);
 query.forEach((value,key)=>url.searchParams.set(key,value));
 return url.toString();
}

/**
 * The address of the screen for one figure row: the area, the indicator, each breakdown under its own name, and the period. It says which figure, never who.
 * @param {{area:string,indicatorKey:string,dims:Record<string,string>,periodStart:string,periodEnd:string}} row
 * @returns {string}
 */
export function recordsHref(row){
 const query=new URLSearchParams({[AREA_PARAM]:row.area,indicator:row.indicatorKey});
 for(const key of BREAKDOWN_KEYS)if(Object.hasOwn(row.dims??{},key)&&row.dims[key]!=="")query.set(key,String(row.dims[key]));
 query.set("from",row.periodStart);query.set("to",row.periodEnd);
 return RECORDS_PAGE+"?"+query.toString();
}

/**
 * The figure named by the address of the screen. Parameters that are not part of a figure are ignored, so nothing else can ride on the address.
 * `invalid`: the address does not name a figure and a period; `unavailable`: it names a figure of an area that has no patient records.
 * @param {Record<string,string|string[]|undefined>} params
 * @returns {{ok:true,request:RecordsRequest}|{ok:false,why:"invalid"|"unavailable"}}
 */
export function pageRequest(params){
 /** @param {string} key */
 const one=key=>{const v=Object.hasOwn(params,key)?params[key]:undefined;return typeof v==="string"?v:null;};
 const area=one(AREA_PARAM),indicator=one("indicator"),from=one("from"),to=one("to");
 if(!area||!isArea(area)||!indicator||!INDICATOR.test(indicator)||!from||!to)return {ok:false,why:"invalid"};
 if(!statQuery(new URLSearchParams({from,to})).ok)return {ok:false,why:"invalid"};
 /** @type {Record<string,unknown>} */
 const given={};
 for(const key of BREAKDOWN_KEYS)if(Object.hasOwn(params,key)&&params[key]!==undefined)given[key]=params[key];
 const breakdown=cleanBreakdown(given);
 if(!breakdown)return {ok:false,why:"invalid"};
 if(!isRecordsArea(area))return {ok:false,why:"unavailable"};
 return {ok:true,request:{area,indicator,breakdown,from,to}};
}

/** @param {unknown} v */
const text=v=>typeof v==="string"?v:"";
/**
 * One line of the list from one row of the service, or null when it is not a row. The internal identifiers of the person and of the record stay behind.
 * An age that was not sent stays unknown (null); it is never read as 0.
 * @param {unknown} raw @returns {PatientRecord|null}
 */
export function toRecord(raw){
 if(raw===null||typeof raw!=="object"||Array.isArray(raw))return null;
 const r=/** @type {Record<string,unknown>} */(raw);
 const age=typeof r.ageYears==="number"&&Number.isFinite(r.ageYears)&&r.ageYears>=0?r.ageYears:null;
 return {type:text(r.recordType),when:text(r.occurredAt),healthId:text(r.healthId),name:text(r.patientName),sex:text(r.sex),age,place:text(r.place),status:text(r.status)};
}

/** @param {RecordsFailureKind} kind @param {number} status @param {string} code @returns {RecordsFailure} */
const failure=(kind,status,code)=>({ok:false,kind,status,code});

/**
 * One page of the records behind a figure, through the same-origin proxy. Never throws. Nothing is asked without a valid reason.
 * A refusal, a figure without records and a failure are different answers; none of them carries rows.
 * @param {RecordsRequest} request
 * @param {{reason:unknown,zone?:string|null,cursor?:string|null,signal?:AbortSignal,fetch?:typeof fetch}} opts
 * @returns {Promise<RecordsPage|RecordsFailure>}
 */
export async function loadRecords(request,opts){
 const reason=cleanReason(opts.reason);
 if(!reason)return failure("reason",0,"reason_required");
 if(!isRecordsArea(request.area))return failure("unavailable",404,"unknown_area");
 const query=new URLSearchParams({indicator:request.indicator});
 if(Object.keys(request.breakdown??{}).length>0)query.set("breakdown",JSON.stringify(request.breakdown));
 query.set("from",request.from);query.set("to",request.to);
 if(opts.zone)query.set("zone",opts.zone);
 query.set("reason",reason);
 if(opts.cursor)query.set("cursor",opts.cursor);
 query.set("limit",String(PAGE_SIZE));
 try{
  const res=await (opts.fetch??fetch)("/api/statistics/"+request.area+"/records?"+query.toString(),
   {method:"GET",headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",signal:opts.signal});
  /** @type {any} */
  let json=null;
  try{json=await res.json();}catch{/* a body that is not JSON is a failure below */}
  if(res.ok){
   if(!json||typeof json!=="object"||!Array.isArray(json.rows)||!Number.isInteger(json.total)||json.total<0)return failure("failed",res.status,"statistics_unavailable");
   /** @type {PatientRecord[]} */
   const rows=[];
   for(const raw of json.rows){const row=toRecord(raw);if(!row)return failure("failed",res.status,"statistics_unavailable");rows.push(row);}
   return {ok:true,total:json.total,rows,nextCursor:typeof json.nextCursor==="string"&&json.nextCursor?json.nextCursor:null};
  }
  const code=typeof json?.error==="string"?json.error:"statistics_unavailable";
  if(res.status===403)return failure("refused",403,code);
  if(res.status===404)return failure("unavailable",404,code);
  if(res.status===401)return failure("signin",401,code);
  if(res.status===400&&code==="reason_required")return failure("reason",400,code);
  return failure("failed",res.status,code);
 }catch{
  return failure("failed",0,"statistics_unavailable");
 }
}
