/**
 * M03-S02 emergency intake BFF (POST). Strict allowlist mirroring EmergencyIntakeHttpHandler; scope (tenant, facility, actor, time)
 * is never read from the browser. There is no acuity, priority, presenting-concern or disposition member. Fails closed
 * (503 cell_not_integrated) until a trusted clinical cell is configured; the backend remains authoritative.
 */
import {csrfMatches} from "./clinical-csrf.mjs";
import {admission,safeFetch,validUuid,reject,ok} from "./clinical-cell.mjs";
export const ARRIVAL_MODES=Object.freeze(["WALK_IN","AMBULANCE","APPOINTMENT","REFERRAL","TRANSFER","PRIVATE_VEHICLE","POLICE","OTHER"]);
/** A way of arriving: one above, or one the hospital added in the control panel. The service asks the hospital's settings whether it is used. */
const wayOfArriving=v=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9 _./-]{0,39}$/.test(v);
export const BIRTH_INFORMATION=Object.freeze(["KNOWN","ESTIMATED_AGE","UNKNOWN"]);
// language is optional, as in EmergencyIntakeHttpHandler: the drawn arrival form has no patient-language field (absent = not recorded).
const required=["arrivalMode","birthInformation","commandId"];
const optional=["language","dateOfBirth","estimatedAgeYears","legalName","sex","companionName","companionRelationship","companionPhone"];
const KNOWN_REQUIRED=["arrivalMode","caseId","commandId","patientId"];
const KNOWN_OPTIONAL=["companionName","companionRelationship","companionPhone"];
/** V740 accompanying person: name required when any part is sent. Writes into out; false when invalid. */
function companion(v,out){
 for(const [k,max] of [["companionName",200],["companionRelationship",64],["companionPhone",20]]){
  if(!(k in v)||v[k]===null)continue;
  if(typeof v[k]!=="string"||v[k].trim().length===0||v[k].length>max||/[\u0000-\u001f]/.test(v[k]))return false;
  out[k]=v[k].trim();
 }
 if(!out.companionName&&(out.companionRelationship||out.companionPhone))return false;
 if(out.companionPhone&&!/^\+?[0-9 ]{6,20}$/.test(out.companionPhone))return false;
 return true;
}
/** Emergency arrival of a patient already on file (intakeKind=EMERGENCY_KNOWN on the backend). */
export function parseKnownEmergencyIntake(v){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const keys=Object.keys(v);
 if(!KNOWN_REQUIRED.every(k=>keys.includes(k))||!keys.every(k=>KNOWN_REQUIRED.includes(k)||KNOWN_OPTIONAL.includes(k)))return null;
 if(![v.commandId,v.caseId,v.patientId].every(x=>validUuid(x)&&x===x.toLowerCase()))return null;
 if(!wayOfArriving(v.arrivalMode))return null;
 const out={commandId:v.commandId,arrivalMode:v.arrivalMode,patientId:v.patientId,caseId:v.caseId};
 return companion(v,out)?Object.freeze(out):null;
}
async function readBounded(request,max){
 if(!request.body)return null;
 const len=request.headers.get("content-length");
 if(len!==null&&(!/^\d{1,5}$/.test(len)||Number(len)>max))return null;
 const reader=request.body.getReader(),chunks=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>max){await reader.cancel();return null;}chunks.push(r.value);}}
 catch{return null;}finally{reader.releaseLock();}
 const all=new Uint8Array(size);let o=0;for(const c of chunks){all.set(c,o);o+=c.length;}
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));}catch{return null;}
}
/** Returns a frozen request body or null. Unknown members (scope, acuity, disposition, ...) are refused. */
export function parseEmergencyIntake(v){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const keys=Object.keys(v);
 if(!required.every(k=>keys.includes(k))||!keys.every(k=>required.includes(k)||optional.includes(k)))return null;
 if(!validUuid(v.commandId)||v.commandId!==v.commandId.toLowerCase())return null;
 if(!wayOfArriving(v.arrivalMode)||!BIRTH_INFORMATION.includes(v.birthInformation))return null;
 if("language" in v&&v.language!=="en"&&v.language!=="fr")return null;
 const out={commandId:v.commandId,arrivalMode:v.arrivalMode,birthInformation:v.birthInformation};
 if("language" in v)out.language=v.language;
 // Sex is male or female; absent means not recorded. No other value is accepted.
 if("sex" in v&&v.sex!==null){if(v.sex!=="male"&&v.sex!=="female")return null;out.sex=v.sex;}
 if(!companion(v,out))return null;
 if("legalName" in v&&v.legalName!==null){
  if(typeof v.legalName!=="string"||v.legalName.trim().length===0||v.legalName.length>200||/[\u0000-\u001f]/.test(v.legalName))return null;
  out.legalName=v.legalName;
 }
 if("dateOfBirth" in v&&v.dateOfBirth!==null){
  if(typeof v.dateOfBirth!=="string"||!/^\d{4}-\d\d-\d\d$/.test(v.dateOfBirth))return null;
  const day=new Date(v.dateOfBirth+"T00:00:00Z");
  if(!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==v.dateOfBirth)return null;
  out.dateOfBirth=v.dateOfBirth;
 }
 if("estimatedAgeYears" in v&&v.estimatedAgeYears!==null){
  if(!Number.isSafeInteger(v.estimatedAgeYears)||v.estimatedAgeYears<0||v.estimatedAgeYears>130)return null;
  out.estimatedAgeYears=v.estimatedAgeYears;
 }
 if((v.birthInformation==="KNOWN")!==("dateOfBirth" in out))return null;
 if((v.birthInformation==="ESTIMATED_AGE")!==("estimatedAgeYears" in out))return null;
 return Object.freeze(out);
}
/**
 * Registers an emergency arrival, for a new provisional patient or one with a record. Needs triage:emergency-intake and triage:intake,
 * and patient:register for a new patient. The command number makes a retry the same arrival.
 */
export async function writeEmergencyIntake(request,options={}){
 const env=options.env??process.env;
 const originHeader=request.headers.get("origin");
 let web;
 try{
  const u=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin);
  if(u.username||u.password||u.search||u.hash||u.pathname!=="/"||(u.protocol!=="https:"&&!(u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname))))return reject(503,"web_origin_not_configured");
  web=u.origin;
 }catch{return reject(503,"web_origin_not_configured");}
 if(!originHeader||originHeader!==web)return reject(403,"origin_denied");
 if(!csrfMatches(request))return reject(403,"csrf_denied");
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
 const length=request.headers.get("content-length");
 if(length!==null&&(!/^\d{1,6}$/.test(length)||Number(length)>4096))return reject(413,"payload_too_large");
 const raw=await readBounded(request,4096);
 const known=!!raw&&typeof raw==="object"&&"patientId" in raw;
 const cmd=known?parseKnownEmergencyIntake(raw):parseEmergencyIntake(raw);
 if(!cmd)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"triage:emergency-intake",additionalCapabilities:known?["triage:intake"]:["triage:intake","patient:register"]});
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,"/api/v1/triage/emergency-intake",scope.staff.bearer,scope.fetcher,{method:"POST",body:cmd,maxBytes:2048,acceptStatus:[200,201],passthroughStatuses:[400,422],refusalCodes:["patient_deceased"]});
 // A known patient marked as deceased gets no new arrival. Asking again changes nothing, so the reason goes to the screen.
 if(r.code)return reject(r.status,r.code);
 if(r.status===400||r.status===422)return reject(r.status,"invalid_request");
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"emergency_intake_unavailable");
 const b=r.body;
 if(Object.keys(b).sort().join(",")!=="caseId,eventDigest,identityStatus,patientId,replay,revision,stage"||!validUuid(b.patientId)||!validUuid(b.caseId)||
    b.identityStatus!==(known?"ON_FILE":"PROVISIONAL")||b.stage!=="ARRIVED"||!Number.isSafeInteger(b.revision)||b.revision<1||typeof b.replay!=="boolean"||
    typeof b.eventDigest!=="string"||!/^[0-9a-f]{64}$/.test(b.eventDigest))return reject(503,"invalid_source_record");
 return ok({patientId:b.patientId,caseId:b.caseId,identityStatus:known?"ON_FILE":"PROVISIONAL",stage:"ARRIVED",revision:b.revision,replay:b.replay,facilityId:scope.staff.facilityId});
}
