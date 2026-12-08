// Allow-list and address building of the statistics browser proxy (app/api/statistics/[area]/route.ts).
// Pure functions: the route adds only the session exchange and the fetch. Tested in tests/statistics_data_layer.test.mjs.
import {areaOriginEnv,areaService,isArea,upstreamPath} from "./areas.mjs";

const DAY=/^(\d{4})-(\d{2})-(\d{2})$/;
// An IANA zone id: one to three parts of letters, digits, underscore, plus and hyphen, separated by a single slash.
const ZONE=/^[A-Za-z][A-Za-z0-9_+-]{0,31}(?:\/[A-Za-z0-9_+-]{1,31}){0,2}$/;
const MAX_DAYS=366;

/** @param {unknown} area @returns {boolean} */
export function isStatArea(area){return isArea(area);}

/** Milliseconds of a real calendar day, or null. @param {string} text */
function dayMs(text){
 const m=DAY.exec(text);
 if(!m)return null;
 const ms=Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]));
 return new Date(ms).toISOString().slice(0,10)===text?ms:null;
}

/**
 * The only query the proxy forwards: `from` and `to` (both required, real days, to >= from, at most 366 days) and an optional `zone`.
 * @param {URLSearchParams} search
 * @returns {{ok:true,query:URLSearchParams}|{ok:false,error:"invalid_period"|"invalid_zone"|"unsupported_filter"}}
 */
export function statQuery(search){
 for(const key of search.keys())if(key!=="from"&&key!=="to"&&key!=="zone")return {ok:false,error:"unsupported_filter"};
 const from=search.getAll("from"),to=search.getAll("to"),zone=search.getAll("zone");
 if(from.length!==1||to.length!==1)return {ok:false,error:"invalid_period"};
 const a=dayMs(from[0]),b=dayMs(to[0]);
 if(a===null||b===null||b<a||(b-a)/86400000+1>MAX_DAYS)return {ok:false,error:"invalid_period"};
 if(zone.length>1||(zone.length===1&&(zone[0].length>64||!ZONE.test(zone[0]))))return {ok:false,error:"invalid_zone"};
 const query=new URLSearchParams();
 query.set("from",from[0]);query.set("to",to[0]);
 if(zone.length===1)query.set("zone",zone[0]);
 return {ok:true,query};
}

/** The service-token name of the service that owns an area. @param {unknown} area @returns {import("./areas.mjs").StatService|null} */
export function statServiceName(area){return areaService(area);}

/**
 * The validated https origin of the service that owns an area, read from the given environment; null when absent or unsafe.
 * @param {unknown} area @param {Record<string,string|undefined>} env @returns {string|null}
 */
export function statOrigin(area,env){
 const name=areaOriginEnv(area);
 const raw=name?env[name]:undefined;
 if(!raw)return null;
 try{
  const url=new URL(raw);
  if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/")return null;
  return url.origin;
 }catch{return null;}
}

/** The full upstream address. @param {unknown} area @param {URLSearchParams} query a result of statQuery @param {string} origin a result of statOrigin @returns {string|null} */
export function statUpstream(area,query,origin){
 const path=upstreamPath(area);
 if(!path)return null;
 const url=new URL(path,origin);
 query.forEach((value,key)=>url.searchParams.set(key,value));
 return url.toString();
}

const PASS=new Set([200,400,401,403,404,503]);
/** Upstream statuses that reach the browser unchanged. A disabled module answers 503 and must be seen as such. @param {number} status */
export function statPassThrough(status){return PASS.has(status);}
