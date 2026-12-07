/**
 * M03-S03 acuity policy governance BFF (maker-checker). The facility's own clinical owners propose the priority labels (triage:policy_propose) and a different
 * person activates or rejects them (triage:policy_review). Nothing here supplies a label, rank or interval: the browser sends them and the service validates and
 * enforces the second person. Scope never comes from the browser. Mirrors TriageAcuityPolicyHttpHandler.
 */
import {csrfMatches} from "./clinical-csrf.mjs";
import {admission,safeFetch,validUuid,reject,ok} from "./clinical-cell.mjs";

const UPSTREAM="/api/v1/triage/acuity-policy";
const CODE=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const text=(v,max)=>typeof v==="string"&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
async function readBounded(request,max){
 if(!request.body)return null;
 const len=request.headers.get("content-length");
 if(len!==null&&(!/^\d{1,6}$/.test(len)||Number(len)>max))return null;
 const reader=request.body.getReader(),chunks=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>max){await reader.cancel();return null;}chunks.push(r.value);}}
 catch{return null;}finally{reader.releaseLock();}
 const all=new Uint8Array(size);let o=0;for(const c of chunks){all.set(c,o);o+=c.length;}
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));}catch{return null;}
}
function originOk(request,env){
 try{
  const u=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??new URL(request.url).origin);
  if(u.username||u.password||u.search||u.hash||u.pathname!=="/"||(u.protocol!=="https:"&&!(u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname))))return reject(503,"web_origin_not_configured");
  if(request.headers.get("origin")!==u.origin)return reject(403,"origin_denied");
 }catch{return reject(503,"web_origin_not_configured");}
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return reject(415,"unsupported_media_type");
 return null;
}
/** Closed proposal body, or null. */
export function parseProposal(v){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 if(Object.keys(v).some(k=>!["commandId","sourceRef","labels"].includes(k))||!validUuid(v.commandId)||v.commandId!==v.commandId.toLowerCase()||!text(v.sourceRef,300)||v.sourceRef.trim().length<3)return null;
 if(!Array.isArray(v.labels)||v.labels.length<1||v.labels.length>32)return null;
 const labels=[];
 for(const l of v.labels){
  if(!l||typeof l!=="object"||Array.isArray(l)||Object.keys(l).some(k=>!["code","rank","labelEn","labelFr","reassessAfterSeconds"].includes(k)))return null;
  if(typeof l.code!=="string"||!CODE.test(l.code)||!Number.isSafeInteger(l.rank)||l.rank<1||!text(l.labelEn,80)||!text(l.labelFr,80))return null;
  const o={code:l.code,rank:l.rank,labelEn:l.labelEn,labelFr:l.labelFr};
  if(l.reassessAfterSeconds!==undefined&&l.reassessAfterSeconds!==null){
   if(!Number.isSafeInteger(l.reassessAfterSeconds)||l.reassessAfterSeconds<1||l.reassessAfterSeconds>604800)return null;
   o.reassessAfterSeconds=l.reassessAfterSeconds;
  }
  labels.push(o);
 }
 return {commandId:v.commandId,sourceRef:v.sourceRef,labels};
}
/** Closed decision body ({note?}), or null. A rejection must carry a note (the service also requires it). */
export function parseDecision(v,action){
 if(v===null||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>k!=="note"))return null;
 if(v.note!==undefined&&!text(v.note,300))return null;
 if(action==="reject"&&v.note===undefined)return null;
 return v.note===undefined?{}:{note:v.note};
}
/** GET: the active policy and, for a reviewer, the version history. */
export async function readAcuityPolicy(request,options={}){
 const scope=await admission(request,{...options,capability:"triage:policy_read"});
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,UPSTREAM,scope.staff.bearer,scope.fetcher,{maxBytes:16384});
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"policy_unavailable");
 return ok(r.body);
}
/** POST /acuity-policy (propose) */
export async function proposeAcuityPolicy(request,options={}){
 const env=options.env??process.env;
 const bad=originOk(request,env);if(bad)return bad;
 if(!csrfMatches(request))return reject(403,"csrf_denied");
 const body=parseProposal(await readBounded(request,8192));
 if(!body)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"triage:policy_propose"});
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,UPSTREAM,scope.staff.bearer,scope.fetcher,{method:"POST",body,maxBytes:1024,acceptStatus:[200,201],passthroughStatuses:[409,422]});
 if(r.status===409)return reject(409,"policy_conflict");
 if(r.status===422)return reject(422,"invalid_policy");
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"policy_unavailable");
 if(!validUuid(r.body.policyId))return reject(503,"invalid_source_record");
 return ok({policyId:r.body.policyId,replay:r.body.replay===true});
}
/** POST /acuity-policy/{policyId}/{activate|reject} */
export async function decideAcuityPolicy(request,policyId,action,options={}){
 if(!validUuid(policyId)||!["activate","reject"].includes(action))return reject(404,"not_found");
 const env=options.env??process.env;
 const bad=originOk(request,env);if(bad)return bad;
 if(!csrfMatches(request))return reject(403,"csrf_denied");
 const body=parseDecision(await readBounded(request,2048),action);
 if(!body)return reject(400,"invalid_request");
 const scope=await admission(request,{...options,capability:"triage:policy_review"});
 if(scope.error)return scope.error;
 const r=await safeFetch(scope.origin,UPSTREAM+"/"+policyId.toLowerCase()+"/"+action,scope.staff.bearer,scope.fetcher,{method:"POST",body,maxBytes:1024,passthroughStatuses:[409,422]});
 if(r.status===409)return reject(409,"policy_conflict");
 if(r.status===422)return reject(422,"invalid_policy");
 if(r.status!==200)return reject(r.status===401?401:r.status===404?404:503,"policy_unavailable");
 return ok({policyId,status:r.body.status==="ACTIVE"?"ACTIVE":"REJECTED"});
}
