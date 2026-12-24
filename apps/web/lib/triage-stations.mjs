import {admission,ok,reject} from "./clinical-cell.mjs";

// Triage stations come from deploy configuration (MEDICURIA_M03_TRIAGE_STATIONS), one hospital per deployment.
// Format: "uuid|Name EN|Nom FR;uuid|Name EN|Nom FR". Any malformed entry rejects the whole list (fail closed).
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const NAME=/^[^\u0000-\u001f\u007f|;<>]{1,80}$/u;
export const MAX_STATIONS=64;
/** The station of a hospital that has named none: every hospital triages somewhere, and the queue step needs a station. `configured` still says none was set. */
export const DEFAULT_STATION=Object.freeze({id:"7a3e0c10-0000-4e00-8a00-000000000000",nameEn:"Triage",nameFr:"Triage",active:true});

/** Reads the triage stations from the settings ("id|English|French;..."). One wrong entry makes the whole list invalid. */
export function parseTriageStations(raw){
 if(typeof raw!=="string"||raw.trim()==="")return {configured:false,stations:[]};
 const entries=raw.split(";").map(s=>s.trim()).filter(Boolean);
 if(entries.length===0||entries.length>MAX_STATIONS)return {configured:false,invalid:true,stations:[]};
 const stations=[],ids=new Set();
 for(const entry of entries){
  const parts=entry.split("|").map(s=>s.trim());
  if(parts.length!==3)return {configured:false,invalid:true,stations:[]};
  const [id,nameEn,nameFr]=[parts[0].toLowerCase(),parts[1],parts[2]];
  if(!UUID.test(id)||ids.has(id)||!NAME.test(nameEn)||!NAME.test(nameFr))return {configured:false,invalid:true,stations:[]};
  ids.add(id);stations.push({id,nameEn,nameFr,active:true});
 }
 return {configured:true,stations};
}

export async function readTriageStations(request,options={}){
 const scope=await admission(request,{...options,capability:"triage:read"});
 if(scope.error)return scope.error;
 const env=options.env??process.env;
 const parsed=parseTriageStations(env.MEDICURIA_M03_TRIAGE_STATIONS);
 if(parsed.invalid)return reject(503,"stations_misconfigured");
 return ok({configured:parsed.configured,stations:parsed.stations.length?parsed.stations:[DEFAULT_STATION]});
}
