/**
 * M33 grant-admin HTTP core (framework-free, fail closed). The Next route adapts requests
 * to this. Identity (admin id, cell, facility) is derived ONLY from the verified staff
 * session; request bodies carrying admin/cell/facility/scope fields are rejected outright.
 */
import {verifiedOperationsSession} from "../operations-verified-session.mjs";
import {undecided} from "../verified-oidc-session.mjs";
import {GrantAdminError} from "./grant-admin-service.mjs";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PERM=/^[a-z][a-z0-9_.:-]{1,95}$/;
const FORBIDDEN_KEYS=["adminId","admin_id","cell","cellId","cell_id","facility","facilityId","facility_id","scope","requestedBy","requested_by","approvedBy","decidedBy","checker","maker"];

/** Verify the session cookie token via the existing P03 verifier and return identity or throw. */
export async function resolveAdminIdentity(token,{issuer,audience,verify=verifiedOperationsSession}={}){
 if(!token||!issuer||!audience)throw new GrantAdminError("identity_denied",401);
 let s;
 try{s=await verify(token,{issuer,audience});}
 catch(e){throw undecided(e)?new GrantAdminError("identity_unavailable",503):new GrantAdminError("identity_denied",401);}
 const [cell,facility]=String(s?.scope||"").split("/");
 if(!UUID.test(s?.userId||"")||!UUID.test(cell||"")||!UUID.test(facility||""))
  throw new GrantAdminError("identity_denied",401);
 return Object.freeze({adminId:s.userId.toLowerCase(),cell:cell.toLowerCase(),facility:facility.toLowerCase()});
}

function bad(code="invalid_request"){return new GrantAdminError(code,422);}
function strictBody(body,allowed){
 if(!body||typeof body!=="object"||Array.isArray(body))throw new GrantAdminError("malformed_request",400);
 for(const k of Object.keys(body)){
  if(FORBIDDEN_KEYS.includes(k))throw new GrantAdminError("forbidden_field",400);
  if(!allowed.includes(k))throw new GrantAdminError("unknown_field",400);
 }
 return body;
}
const ts=v=>{
 if(typeof v!=="string"||v.length>40||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v)||
  Number.isNaN(Date.parse(v)))throw bad();
 return v;
};
export function parseSubmit(body,key){
 if(!UUID.test(key||""))throw new GrantAdminError("idempotency_key_required",422);
 const b=strictBody(body,["actorId","permissions","shiftFrom","shiftUntil","validUntil","reason"]);
 if(!UUID.test(b.actorId||""))throw bad();
 if(!Array.isArray(b.permissions)||!b.permissions.length||b.permissions.length>512||
  !b.permissions.every(p=>typeof p==="string"&&PERM.test(p))||new Set(b.permissions).size!==b.permissions.length)throw bad();
 const out={requestId:key.toLowerCase(),actorId:b.actorId.toLowerCase(),permissions:b.permissions,
  shiftFrom:ts(b.shiftFrom),shiftUntil:ts(b.shiftUntil),validUntil:ts(b.validUntil)};
 // Why the access is asked for. Optional, because an older page does not send it.
 if(b.reason!==undefined){
  if(typeof b.reason!=="string"||b.reason.trim().length<5||b.reason.length>500)throw bad("reason_required");
  out.reason=b.reason.trim();
 }
 if(!(Date.parse(out.shiftUntil)>Date.parse(out.shiftFrom)&&Date.parse(out.validUntil)>Date.parse(out.shiftFrom)))throw bad();
 return out;
}

// Kept in step with role_profiles_audiences_allowed (services/identity/db/hospital_role_profiles_v2.sql).
const AUDIENCES=["clinical","operations","pharmacy","nutrition","audit","integration","offline","reliability","analytics","scheduling","referrals","programmes","specialty"];
export function parseProfile(body){
 const b=strictBody(body,["code","expectedVersion","category","nameEn","nameFr","audiences","permissions","active"]);
 const text=v=>typeof v==="string"&&v.trim().length>0&&v.length<=120;
 const list=(v,max,ok)=>Array.isArray(v)&&v.length>0&&v.length<=max&&v.every(ok)&&new Set(v).size===v.length;
 if(typeof b.code!=="string"||!/^[A-Z][A-Z0-9_]{2,47}$/.test(b.code)||!Number.isSafeInteger(b.expectedVersion)||b.expectedVersion<0||
  !["CLINICAL","OPERATIONS","ADMINISTRATION"].includes(b.category)||!text(b.nameEn)||!text(b.nameFr)||typeof b.active!=="boolean"||
  !list(b.audiences,16,a=>AUDIENCES.includes(a))||!list(b.permissions,512,p=>typeof p==="string"&&PERM.test(p)))throw bad();
 return {...b,nameEn:b.nameEn.trim(),nameFr:b.nameFr.trim()};
}
/** @returns {Promise<{status:number,body:object}>} */
export async function handleGrantAdmin({method,segments,search,body,idempotencyKey,identity,service}){
 try{
  if(!identity)throw new GrantAdminError("identity_denied",401);
  if(!service)throw new GrantAdminError("grant_admin_not_configured",503);
  const route=segments.join("/");
  if(method==="GET"){
   // Reads list every person's access in the facility: a signed-in member of staff is not enough.
   // Denied unless the service positively confirms a grant-administration authority.
   if(typeof service.canRead!=="function"||await service.canRead(identity)!==true)
    throw new GrantAdminError("authority_denied",403);
   if(route==="requests"){
    const status=search?.get?.("status")||undefined;
    if(status!==undefined&&!["PENDING","APPROVED","REJECTED"].includes(status))throw bad();
    return {status:200,body:{items:await service.listRequests(identity,{status})}};
   }
   if(route==="grants")return {status:200,body:{items:await service.listGrants(identity)}};
   if(route==="profiles")return {status:200,body:{items:await service.listProfiles(identity)}};
   if(route==="rights")return {status:200,body:{items:await service.listRights(identity)}};
   if(route==="audit")return {status:200,body:{items:await service.listAudit(identity)}};
   throw new GrantAdminError("route_denied",404);
  }
  if(method==="POST"){
   if(route==="requests")
    return {status:201,body:await service.submit(identity,parseSubmit(body,idempotencyKey))};
   const m=/^requests\/([^/]+)\/decision$/.exec(route);
   if(m){
    if(!UUID.test(m[1]))throw bad();
    const b=strictBody(body,["decision"]);
    if(b.decision!=="approve"&&b.decision!=="reject")throw bad();
    return {status:200,body:await service.decide(identity,m[1].toLowerCase(),b.decision==="approve")};
   }
   if(route==="profiles")return {status:200,body:await service.saveProfile(identity,parseProfile(body))};
   if(route==="profiles/standard"){strictBody(body,[]);return {status:200,body:await service.installProfiles(identity)};}
   if(route==="grants/revoke"){
    const b=strictBody(body,["actorId","reason"]);
    if(!UUID.test(b.actorId||"")||typeof b.reason!=="string"||b.reason.trim().length<5||b.reason.length>500)throw bad("reason_required");
    return {status:200,body:await service.revoke(identity,b.actorId.toLowerCase(),b.reason)};
   }
   throw new GrantAdminError("route_denied",404);
  }
  throw new GrantAdminError("method_denied",405);
 }catch(e){
  const g=e instanceof GrantAdminError?e:new GrantAdminError("grant_admin_unavailable",503);
  return {status:g.status,body:{error:g.code}};
 }
}
