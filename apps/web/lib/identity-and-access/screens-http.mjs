/**
 * M33 screens HTTP core (framework-free, fail closed). Identity comes ONLY from the verified staff
 * session (resolveAdminIdentity -> verifiedOperationsSession). Bodies carrying identity/scope fields
 * are rejected. Reuses the strictness conventions of grant-admin-http.mjs.
 */
import {GrantAdminError} from "./grant-admin-service.mjs";
export {resolveAdminIdentity} from "./grant-admin-http.mjs";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CODE=/^[a-z][a-z0-9_.:-]{1,63}$/;
const FORBIDDEN=["adminId","admin_id","cell","cellId","cell_id","facility","facilityId","facility_id","scope","requestedBy",
 "submittedBy","verifiedBy","decidedBy","reviewedBy","reviewer","checker","maker","actorId"];
const bad=(code="invalid_request")=>new GrantAdminError(code,422);
function strict(body,allowed){
 if(!body||typeof body!=="object"||Array.isArray(body))throw new GrantAdminError("malformed_request",400);
 for(const k of Object.keys(body)){
  if(FORBIDDEN.includes(k))throw new GrantAdminError("forbidden_field",400);
  if(!allowed.includes(k))throw new GrantAdminError("unknown_field",400);
 }
 return body;
}
const ts=v=>{
 if(typeof v!=="string"||v.length>40||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v)||
  Number.isNaN(Date.parse(v)))throw bad();
 return v;
};
const ref=(v,max=160)=>{
 if(typeof v!=="string"||v.trim().length<1||v.length>max||/[\u0000-\u001f]/.test(v))throw bad();
 return v.trim();
};
const uuid=v=>{if(typeof v!=="string"||!UUID.test(v))throw bad();return v.toLowerCase();};
const idem=key=>{if(!UUID.test(key||""))throw new GrantAdminError("idempotency_key_required",422);return key.toLowerCase();};

export function parseAccount(body,key){
 const id=idem(key);
 const b=strict(body,["subjectId","organization","evidenceRef","contactRef","employmentRef","roles","expiresAt"]);
 const roles=b.roles??[];
 if(!Array.isArray(roles)||roles.length>32||!roles.every(r=>typeof r==="string"&&CODE.test(r))||new Set(roles).size!==roles.length)throw bad();
 return {accountId:id,subjectId:uuid(b.subjectId),organization:ref(b.organization,120),evidenceRef:ref(b.evidenceRef),
  contactRef:ref(b.contactRef),employmentRef:ref(b.employmentRef),roles,expiresAt:ts(b.expiresAt)};
}
export function parsePrivilege(body,key){
 const id=idem(key);
 const b=strict(body,["subjectId","procedureCode","credentialRef","evidenceRef","validFrom","validUntil"]);
 if(typeof b.procedureCode!=="string"||!CODE.test(b.procedureCode))throw bad();
 const out={privilegeId:id,subjectId:uuid(b.subjectId),procedureCode:b.procedureCode,credentialRef:ref(b.credentialRef),
  evidenceRef:ref(b.evidenceRef),validFrom:ts(b.validFrom),validUntil:ts(b.validUntil)};
 if(!(Date.parse(out.validUntil)>Date.parse(out.validFrom)))throw bad();
 return out;
}
const note=(v,min,max=1000)=>{
 if(typeof v!=="string"||v.trim().length<min||v.length>max)throw bad("note_required");
 return v.trim();
};

/** @returns {Promise<{status:number,body:object}>} */
export async function handleScreens({method,segments,body,idempotencyKey,identity,service}){
 try{
  if(!identity)throw new GrantAdminError("identity_denied",401);
  if(!service)throw new GrantAdminError("m33_not_configured",503);
  const route=segments.join("/");
  if(method==="GET"){
   const lists={accounts:"listAccounts",privileges:"listPrivileges",sessions:"listSessions",audit:"listAudit",
    "break-glass":"listBreakGlass","break-glass-eligible":"listBgEligible",procedures:"listProcedures",roles:"listRoles"};
   if(Object.hasOwn(lists,route))return {status:200,body:{items:await service[lists[route]](identity)}};
   if(route==="break-glass-audit")return {status:200,body:await service.readBreakGlassAudit(identity)};
   throw new GrantAdminError("route_denied",404);
  }
  if(method==="POST"){
   if(route==="accounts")return {status:201,body:await service.submitAccount(identity,parseAccount(body,idempotencyKey))};
   if(route==="privileges")return {status:201,body:await service.requestPrivilege(identity,parsePrivilege(body,idempotencyKey))};
   if(route==="break-glass"){
    const b=strict(body,["permissions","reason","resourceRef","acknowledged"]);
    if(b.acknowledged!==true)throw bad("acknowledgement_required");
    if(!Array.isArray(b.permissions)||!b.permissions.length||b.permissions.length>32||
     !b.permissions.every(p=>typeof p==="string"&&/^[a-z][a-z0-9_.:-]{1,95}$/.test(p))||new Set(b.permissions).size!==b.permissions.length)throw bad();
    return {status:201,body:await service.requestBreakGlass(identity,{grantId:idem(idempotencyKey),permissions:b.permissions,
     reason:note(b.reason,10),resourceRef:b.resourceRef===undefined||b.resourceRef===""?null:ref(b.resourceRef)})};
   }
   let m=/^accounts\/([^/]+)\/verify$/.exec(route);
   if(m){
    const b=strict(body,["decision"]);
    if(b.decision!=="approve"&&b.decision!=="reject")throw bad();
    return {status:200,body:await service.verifyAccount(identity,uuid(m[1]),b.decision==="approve")};
   }
   m=/^privileges\/([^/]+)\/decision$/.exec(route);
   if(m){
    const b=strict(body,["decision","note"]);
    if(b.decision!=="approve"&&b.decision!=="reject")throw bad();
    const n=b.note===undefined?null:note(b.note,1);
    if(b.decision==="reject"&&!n)throw bad("reason_required");
    return {status:200,body:await service.decidePrivilege(identity,uuid(m[1]),b.decision==="approve",n)};
   }
   m=/^sessions\/([^/]+)\/revoke$/.exec(route);
   if(m){
    const b=strict(body,["reason"]);
    return {status:200,body:await service.revokeSession(identity,uuid(m[1]),note(b.reason,5,500))};
   }
   m=/^break-glass\/([^/]+)\/review$/.exec(route);
   if(m){
    const b=strict(body,["decision","note"]);
    if(b.decision!=="ACCEPTED"&&b.decision!=="ESCALATED")throw bad();
    const n=b.note===undefined?null:note(b.note,1);
    if(b.decision==="ESCALATED"&&!n)throw bad("note_required");
    return {status:200,body:await service.reviewBreakGlass(identity,uuid(m[1]),b.decision,n)};
   }
   m=/^break-glass\/([^/]+)\/revoke$/.exec(route);
   if(m){strict(body,[]);return {status:200,body:await service.revokeBreakGlass(identity,uuid(m[1]))};}
   throw new GrantAdminError("route_denied",404);
  }
  throw new GrantAdminError("method_denied",405);
 }catch(e){
  const g=e instanceof GrantAdminError?e:new GrantAdminError("m33_unavailable",503);
  return {status:g.status,body:{error:g.code}};
 }
}
