// Authority-evidence issuers of M16, M27 and M32: one person records a claim, a different person issues (signs) or rejects it, and an issue holder may revoke.
// The service decides every permission and the two-person rule; this file only shapes the request. Nothing here mints or signs evidence.
export type Lang="en"|"fr";
export type Module="M16"|"M27"|"M32";
export type FieldKind="uuid"|"code"|"ref"|"choice"|"instant"|"sha256"|"integer";
export type FieldSpec={key:string;kind:FieldKind;optional?:boolean;choices?:readonly string[];en:string;fr:string};
export type EvidenceRow={request_id:string;kind:string;subject_ref:string;claim:Record<string,unknown>;state:"PENDING"|"ISSUED"|"REJECTED"|"REVOKED";
 requested_by:string;requested_at:string;decided_by?:string|null;decided_at?:string|null;decision_reason?:string|null;proof_id?:string|null;
 signature_key_id?:string|null;revoked_by?:string|null;revoked_at?:string|null;revocation_reason?:string|null};
export type Outcome<T>={ok:true;value:T}|{ok:false;status:number;code:string};

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CODE=/^[A-Za-z0-9_.:/-]{1,120}$/;
const REF=/^[A-Za-z0-9_.:/-]{1,160}$/;
const UPPER=/^[A-Z][A-Z0-9_]{1,63}$/;
const SHA=/^[0-9a-f]{64}$/;
const window_={valid_from:{en:"Valid from",fr:"Valide à partir du"},valid_until:{en:"Valid until",fr:"Valide jusqu'au"}};
const common=(issuerKey:string):FieldSpec[]=>[
 {key:issuerKey,kind:"code",en:"Issuing authority code",fr:"Code de l'autorité émettrice"},
 {key:"valid_from",kind:"instant",...window_.valid_from},
 {key:"valid_until",kind:"instant",...window_.valid_until},
 {key:"digest_sha256",kind:"sha256",en:"Source document",fr:"Document source"}];

/** The claim fields of each issuer, exactly the keys its service accepts. */
export const SPECS:Record<Module,{base:string;fields:FieldSpec[]}>={
 M16:{base:"/api/referrals/proxy/evidence",fields:[
  {key:"kind",kind:"choice",choices:["PATIENT_CONSENT","RECEIVING_DECISION","HANDOVER_RECEIPT","FOLLOWUP_VERIFICATION"],en:"Evidence type",fr:"Type de preuve"},
  {key:"patient_ref",kind:"uuid",en:"Patient reference",fr:"Référence du patient"},
  {key:"referral_id",kind:"uuid",optional:true,en:"Referral (empty for patient consent)",fr:"Référence (vide pour le consentement du patient)"},
  {key:"recipient_facility",kind:"uuid",en:"Receiving facility",fr:"Établissement destinataire"},
  ...common("issuer")]},
 M27:{base:"/api/operations/proxy/M27/authority-evidence",fields:[
  {key:"for_action",kind:"choice",choices:["RECEIVE","IDENTIFY","STORE","TRANSFER","REVIEW_RELEASE","AUTHORIZE_RELEASE","HANDOVER"],en:"For step",fr:"Pour l'étape"},
  {key:"proof_kind",kind:"choice",choices:["DEATH_CONFIRMED","IDENTITY_ATTESTED","INTAKE_AUTHORIZED","BELONGINGS_SEALED","IDENTITY_VERIFIED","STORAGE_SAFE",
   "CUSTODY_ACCEPTED","LEGAL_RELEASE","RECIPIENT_VERIFIED","RELEASE_AUTHORIZATION","HANDOVER_RECEIPT","BELONGINGS_RELEASED"],en:"Evidence type",fr:"Type de preuve"},
  {key:"decedent_ref",kind:"uuid",en:"Deceased person reference",fr:"Référence du défunt"},
  {key:"case_id",kind:"uuid",optional:true,en:"Mortuary case (empty for intake)",fr:"Dossier mortuaire (vide pour l'admission)"},
  {key:"expected_version",kind:"integer",en:"Case version (0 for intake)",fr:"Version du dossier (0 pour l'admission)"},
  {key:"external_ref",kind:"ref",en:"Document reference",fr:"Référence du document"},
  {key:"storage_code",kind:"ref",optional:true,en:"Storage place",fr:"Emplacement de conservation"},
  {key:"receiving_staff_id",kind:"uuid",optional:true,en:"Receiving staff member",fr:"Agent qui reçoit"},
  {key:"witness_staff_id",kind:"uuid",optional:true,en:"Witness",fr:"Témoin"},
  {key:"recipient_ref",kind:"ref",optional:true,en:"Release recipient reference",fr:"Référence du destinataire de la remise"},
  ...common("authority_issuer")]},
 M32:{base:"/api/privacy/proxy/evidence",fields:[
  {key:"subject_ref",kind:"uuid",en:"Patient reference",fr:"Référence du patient"},
  {key:"purpose",kind:"code",en:"Purpose code",fr:"Code de finalité"},
  {key:"recipient",kind:"code",en:"Recipient code",fr:"Code du destinataire"},
  {key:"operation",kind:"code",en:"Operation code",fr:"Code de l'opération"},
  {key:"source_ref",kind:"ref",en:"Source document reference",fr:"Référence du document source"},
  ...common("issuer")]}
};
// M32 purpose/recipient/operation follow the privacy service's upper-case code pattern, not the issuer code pattern.
const upperKeys=new Set(["purpose","recipient","operation"]);

/** Builds the claim from typed text. Returns the keys that are not usable, or the claim. A local date/time is converted to an instant. */
export function buildClaim(module:Module,values:Record<string,string>):{ok:true;claim:Record<string,unknown>}|{ok:false;invalid:string[]}{
 const claim:Record<string,unknown>={},invalid:string[]=[];
 for(const f of SPECS[module].fields){
  const raw=(values[f.key]??"").trim();
  if(!raw){if(f.optional)claim[f.key]=null;else invalid.push(f.key);continue;}
  let v:unknown=raw;
  if(f.kind==="uuid")v=raw.toLowerCase(),UUID.test(v as string)||invalid.push(f.key);
  else if(f.kind==="code")(module==="M32"&&upperKeys.has(f.key)?UPPER:CODE).test(raw)||invalid.push(f.key);
  else if(f.kind==="ref")REF.test(raw)||invalid.push(f.key);
  else if(f.kind==="choice")f.choices!.includes(raw)||invalid.push(f.key);
  else if(f.kind==="sha256")v=raw.toLowerCase(),SHA.test(v as string)||invalid.push(f.key);
  else if(f.kind==="integer"){if(/^\d{1,9}$/.test(raw))v=Number(raw);else invalid.push(f.key);}
  else if(f.kind==="instant"){const d=new Date(raw);if(Number.isNaN(d.getTime()))invalid.push(f.key);else v=d.toISOString();}
  claim[f.key]=v;
 }
 if(!invalid.length&&Date.parse(claim.valid_until as string)<=Date.parse(claim.valid_from as string))invalid.push("valid_until");
 if(module==="M16"&&!invalid.length&&(claim.kind==="PATIENT_CONSENT")!==(claim.referral_id===null))invalid.push("referral_id");
 return invalid.length?{ok:false,invalid}:{ok:true,claim};
}

function csrf():string{
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.slice(pair.indexOf("=")+1)):"";
}
async function send<T>(url:string,init:RequestInit,accept:(b:unknown)=>b is T):Promise<Outcome<T>>{
 try{
  const res=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",...init});
  const body:unknown=await res.json().catch(()=>null);
  if(res.ok&&accept(body))return {ok:true,value:body};
  const code=(body as {error?:unknown}|null)?.error;
  return {ok:false,status:res.ok?502:res.status,code:typeof code==="string"?code:"evidence_unavailable"};
 }catch{return {ok:false,status:0,code:"evidence_unavailable"};}
}
const isRow=(b:unknown):b is EvidenceRow=>!!b&&typeof b==="object"&&typeof (b as EvidenceRow).request_id==="string";
const isRows=(b:unknown):b is EvidenceRow[]=>Array.isArray(b)&&b.every(isRow);
export const STATES=["PENDING","ISSUED","REJECTED","REVOKED"] as const;
export function listEvidence(module:Module,state?:string):Promise<Outcome<EvidenceRow[]>>{
 const q=state&&(STATES as readonly string[]).includes(state)?"?state="+state:"";
 return send(SPECS[module].base+"/requests"+q,{headers:{Accept:"application/json"}},isRows);
}
/** `attempt` is the identity of one action: a retry after a lost answer sends the same id, so the service answers once. */
function post(module:Module,path:string,body:Record<string,unknown>,attempt:string){
 return send(SPECS[module].base+path,{method:"POST",body:JSON.stringify({...body,commandId:attempt}),
  headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf(),"Idempotency-Key":attempt}},isRow);
}
export function requestEvidence(module:Module,claim:Record<string,unknown>,attempt:string){return post(module,"/requests",{claim},attempt);}
export function decideEvidence(module:Module,id:string,decision:"ISSUE"|"REJECT",reason:string,attempt:string){
 return post(module,"/requests/"+id+"/decision",{decision,reason:reason.trim()||null},attempt);
}
export function revokeEvidence(module:Module,id:string,reason:string,attempt:string){
 return post(module,"/requests/"+id+"/revocation",{decision:"REVOKE",reason:reason.trim()},attempt);
}

/**
 * Fingerprint (SHA-256) of the chosen source document, computed by the server from the file's bytes (/api/evidence/digest).
 * The browser never makes one up: no fingerprint is recorded unless the server read the actual file. The file is not kept.
 */
export async function digestFile(module:Module|"M21"|"M22"|"M23"|"M25"|"M29"|"M31",file:File):Promise<Outcome<{sha256:string;size:number}>>{
 const body=new FormData();body.append("file",file);
 return send("/api/evidence/digest?module="+module,{method:"POST",body,headers:{Accept:"application/json","x-synq-ops-csrf":csrf()}},
  (b:unknown):b is {sha256:string;size:number}=>!!b&&typeof b==="object"&&SHA.test(String((b as {sha256?:unknown}).sha256))&&Number.isInteger((b as {size?:unknown}).size));
}

/** PA-05: the module's evidence settings. Each key has the approved version in force and at most one open proposal. */
export type EvidenceSettingRow={key:"issuers"|"max_validity_days";
 approved:{version:number;value:unknown;proposed_by:string;decided_by:string;decided_at:string}|null;
 proposal:{version:number;value:unknown;reason:string;proposed_by:string;proposed_at:string}|null};
export type EvidenceSettings={module:Module;settings:EvidenceSettingRow[];canPropose:boolean};
const isSettings=(b:unknown):b is EvidenceSettings=>!!b&&typeof b==="object"&&Array.isArray((b as EvidenceSettings).settings);
export function readEvidenceSettings(module:Module){return send(SPECS[module].base+"/settings",{headers:{Accept:"application/json"}},isSettings);}
function postSettings(module:Module,path:string,body:Record<string,unknown>,attempt:string){
 return send(SPECS[module].base+path,{method:"POST",body:JSON.stringify({...body,commandId:attempt}),
  headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf(),"Idempotency-Key":attempt}},isSettings);
}
/** Issuer codes as the service accepts them: 1 to 50 distinct codes. Returns null when the list is not acceptable. */
export function parseIssuers(text:string):string[]|null{
 const list=text.split(/[\n,]/).map(x=>x.trim()).filter(Boolean);
 if(!list.length||list.length>50||new Set(list).size!==list.length||!list.every(x=>CODE.test(x)))return null;
 return list;
}
export function proposeEvidenceSetting(module:Module,key:EvidenceSettingRow["key"],value:unknown,reason:string,attempt:string){
 return postSettings(module,"/settings/"+key,{value,reason:reason.trim()},attempt);
}
export function decideEvidenceSetting(module:Module,key:EvidenceSettingRow["key"],version:number,decision:"APPROVE"|"REJECT",reason:string,attempt:string){
 return postSettings(module,"/settings/"+key+"/"+version+"/decision",{decision,reason:reason.trim()||null},attempt);
}
