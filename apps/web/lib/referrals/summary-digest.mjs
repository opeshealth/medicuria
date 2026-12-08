/**
 * M16 referral clinical content (W2-02). Staff no longer type or compute a fingerprint: they choose the signed clinical summary and any
 * further signed notes from the patient's record, and this server-side step reads each note through the authorized longitudinal read
 * (the caller's own session, care scope and audit) and computes its SHA-256 here. The referral service keeps only the digests and the
 * note identifiers (its design keeps clinical text out of the referral store); the receiving side reads the notes under its own authority.
 *
 * Client body for "create": { ...referral fields, summary:{encounterId,noteId}, documents:[{encounterId,noteId,kindCode}] }.
 * Client body for "action/<id>/close": { expectedVersion, proofId, returnedAdvice:{patientRef,encounterId,noteId} }.
 * A client-supplied summarySha256, attachments or returnedAdviceSha256 is refused: digests are never accepted from the browser.
 */
import {createHash} from "node:crypto";

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const KIND=/^[A-Z][A-Z0-9_]{1,63}$/;
/** Document kinds staff may attach (administrative categories; the note itself carries the clinical content). */
export const DOCUMENT_KINDS=["CLINICAL_SUMMARY","CONSULTATION_NOTE","DISCHARGE_SUMMARY","PROCEDURE_NOTE","RESULTS_SUMMARY","OTHER_NOTE"];
const SIGNED=new Set(["SIGNED","AMENDED"]);
const isObj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const id=v=>typeof v==="string"&&UUID.test(v)?v:null;

/** Canonical form of a signed note: fixed field order, sections sorted by name. Changing it changes every digest, so it is versioned. */
export function noteDigest(note){
 const sections=isObj(note.sections)?Object.keys(note.sections).sort().map(k=>[k,String(note.sections[k])]):[];
 const canonical=JSON.stringify(["medicuria.referral.note.v1",note.id,note.status,note.title,note.body,sections,note.signer??null,note.signedAt??null]);
 return createHash("sha256").update(canonical,"utf8").digest("hex");
}

/**
 * Reads one note and returns its digest, or an error code. readNote(patientId,encounterId,noteId) resolves to {status,body} where body is
 * the longitudinal read envelope ({patientId,encounterId,data:note}).
 */
export async function digestFor(readNote,patientId,encounterId,noteId){
 if(!id(patientId)||!id(encounterId)||!id(noteId))return {error:"invalid_document",status:422};
 let r;
 try{r=await readNote(patientId,encounterId,noteId);}catch{return {error:"document_unavailable",status:503};}
 if(r.status===401)return {error:"authentication_required",status:401};
 if(r.status===403||r.status===404)return {error:"document_not_found",status:404};
 if(r.status!==200||!isObj(r.body)||!isObj(r.body.data))return {error:"document_unavailable",status:503};
 const note=r.body.data;
 if(r.body.patientId!==patientId||r.body.encounterId!==encounterId||note.id!==noteId)return {error:"document_unavailable",status:503};
 if(!SIGNED.has(note.status))return {error:"document_not_signed",status:409};
 return {sha256:noteDigest(note)};
}

/** Rewrites a create body: the summary and documents become summarySha256 and attachments computed here. */
export async function resolveCreate(body,readNote){
 if(!isObj(body))return {error:"invalid_json",status:400};
 if("summarySha256" in body||"attachments" in body)return {error:"digest_from_browser_refused",status:422};
 const patient=id(body.patientRef);
 const summary=body.summary,documents=body.documents===undefined?[]:body.documents;
 if(!patient||!isObj(summary)||!Array.isArray(documents)||documents.length>19)return {error:"invalid_referral",status:422};
 const wanted=[{encounterId:summary.encounterId,noteId:summary.noteId,kindCode:"CLINICAL_SUMMARY"},...documents];
 const seen=new Set();
 for(const d of wanted){
  if(!isObj(d)||!id(d.encounterId)||!id(d.noteId)||typeof d.kindCode!=="string"||!KIND.test(d.kindCode)||!DOCUMENT_KINDS.includes(d.kindCode)||seen.has(d.noteId))return {error:"invalid_attachment",status:422};
  seen.add(d.noteId);
 }
 const attachments=[];
 for(const d of wanted){
  const r=await digestFor(readNote,patient,d.encounterId,d.noteId);
  if(r.error)return r;
  attachments.push({documentRef:d.noteId,kindCode:d.kindCode,sha256:r.sha256});
 }
 const {summary:_s,documents:_d,...rest}=body;
 return {body:{...rest,summarySha256:attachments[0].sha256,attachments}};
}

/** Rewrites a close body: the returned advice note becomes returnedAdviceSha256 computed here. */
export async function resolveClose(body,readNote){
 if(!isObj(body))return {error:"invalid_json",status:400};
 if("returnedAdviceSha256" in body)return {error:"digest_from_browser_refused",status:422};
 const advice=body.returnedAdvice;
 if(!isObj(advice))return {error:"invalid_advice",status:422};
 const r=await digestFor(readNote,advice.patientRef,advice.encounterId,advice.noteId);
 if(r.error)return r;
 const {returnedAdvice:_a,...rest}=body;
 return {body:{...rest,returnedAdviceSha256:r.sha256}};
}
