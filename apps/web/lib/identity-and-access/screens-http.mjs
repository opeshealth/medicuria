/**
 * M33 screens HTTP core (framework-free, fail closed). Identity comes ONLY from the verified staff
 * session (resolveAdminIdentity -> verifiedOperationsSession). Bodies carrying identity/scope fields
 * are rejected. Reuses the strictness conventions of grant-admin-http.mjs. Every read is refused (403)
 * unless the person holds an authority that works with that list; writes are decided by the database.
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
/** An emergency access is for one patient, named as the care service reads it: "patient:" and the patient's identifier. */
const patientRef=v=>{
 if(typeof v!=="string"||!/^patient:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v))throw bad("patient_required");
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

// Every read lists other people's accounts, privileges, sessions or emergency access: a signed-in member of
// staff is not enough. Each needs one of the authorities the write functions already check, by the same
// names: m33s_authority (m33_authorities) for the screens, bg_assert_authority (bg_authorities) for emergency access.
const SCREENS_ANY=["ONBOARD","VERIFY","PRIV_REQUEST","PRIV_APPROVE","SESSION_REVOKE"];
const RECOVERY_ANY=["VERIFY","SESSION_REVOKE"];
const READS={
 accounts:{list:"listAccounts",ask:"screensAuthority",any:["ONBOARD","VERIFY","PRIV_REQUEST"]},
 roles:{list:"listRoles",ask:"screensAuthority",any:["ONBOARD","VERIFY"]},
 privileges:{list:"listPrivileges",ask:"screensAuthority",any:["PRIV_REQUEST","PRIV_APPROVE"]},
 procedures:{list:"listProcedures",ask:"screensAuthority",any:["PRIV_REQUEST","PRIV_APPROVE"]},
 // SESSION_VIEW: the privacy and audit officer sees the list and can end no session.
 sessions:{list:"listSessions",ask:"screensAuthority",any:["SESSION_REVOKE","SESSION_VIEW"]},
 audit:{list:"listAudit",ask:"screensAuthority",any:SCREENS_ANY},
 // VIEW: the system administrator sees the emergency accesses, as drawn, and can neither ask for one nor review it.
 "break-glass":{list:"listBreakGlass",ask:"breakGlassAuthority",any:["REQUEST","REVIEW","VIEW"]},
 "break-glass-eligible":{list:"listBgEligible",ask:"breakGlassAuthority",any:["REQUEST","REVIEW"]},
 "break-glass-audit":{ask:"breakGlassAuthority",any:["REVIEW"]},
};
/** The authorities this person holds, as answered by the service. Denied unless the service positively answers a list of names. */
async function held(service,ask,identity){
 if(typeof service[ask]!=="function")throw new GrantAdminError("authority_denied",403);
 const names=await service[ask](identity);
 if(!Array.isArray(names))throw new GrantAdminError("authority_denied",403);
 return names;
}

/** @returns {Promise<{status:number,body:object}>} */
export async function handleScreens({method,segments,body,idempotencyKey,identity,service,recovery}){
 try{
  if(!identity)throw new GrantAdminError("identity_denied",401);
  if(!service)throw new GrantAdminError("m33_not_configured",503);
  const route=segments.join("/");
  if(method==="GET"){
   // What the signed-in person themselves may do here, so that a page does not ask for a list it would be refused. Names only, no one else's data.
   if(route==="my-authorities")return {status:200,body:{screens:await held(service,"screensAuthority",identity),emergencyAccess:await held(service,"breakGlassAuthority",identity),...await service.accessFacts?.(identity)}};
   if(!Object.hasOwn(READS,route))throw new GrantAdminError("route_denied",404);
   const read=READS[route];
   const names=await held(service,read.ask,identity);
   if(!read.any.some(name=>names.includes(name)))throw new GrantAdminError("authority_denied",403);
   if(route==="break-glass-audit")return {status:200,body:await service.readBreakGlassAudit(identity)};
   // A reviewer reads the whole queue. A person who may only request emergency access reads their own grants, to follow or end them.
   if(route==="break-glass")return {status:200,body:{items:await service.listBreakGlass(identity,{everyone:names.includes("REVIEW")||names.includes("VIEW")})}};
   return {status:200,body:{items:await service[read.list](identity)}};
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
     reason:note(b.reason,10),resourceRef:patientRef(b.resourceRef)})};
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
   m=/^accounts\/([^/]+)\/recovery-code$/.exec(route);
   if(m){
    // Drawing 22 (G-S02): a supervisor or the IT desk hands a one-time code to a person who lost their PIN or password.
    // Same authorities as verifying an account or ending a session; nobody issues a code for their own account.
    const b=strict(body,["kind","reason"]);
    if(b.kind!=="SUPERVISOR"&&b.kind!=="IT_DESK")throw bad();
    const reason=note(b.reason,5,300);
    const names=await held(service,"screensAuthority",identity);
    if(!RECOVERY_ANY.some(name=>names.includes(name)))throw new GrantAdminError("authority_denied",403);
    if(typeof service.accountSubject!=="function"||!recovery)throw new GrantAdminError("recovery_unavailable",503);
    const subject=await service.accountSubject(identity,uuid(m[1]));
    if(!subject)throw new GrantAdminError("account_not_found",404);
    if(String(subject).toLowerCase()===String(identity.adminId).toLowerCase())throw new GrantAdminError("not_for_yourself",403);
    return {status:200,body:await recovery.issue({userRef:String(subject).toLowerCase(),issuedBy:String(identity.adminId).toLowerCase(),kind:b.kind,reason})};
   }
   throw new GrantAdminError("route_denied",404);
  }
  throw new GrantAdminError("method_denied",405);
 }catch(e){
  const g=e instanceof GrantAdminError?e:new GrantAdminError("m33_unavailable",503);
  return {status:g.status,body:{error:g.code}};
 }
}
