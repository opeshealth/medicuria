/**
 * The second person when a controlled medicine is handed over, or destroyed: they type their own staff ID and PIN beside the person who hands it over
 * or who approves its removal.
 * Server-side only. The PIN goes once to the sign-in service (POST /internal/step-up, purpose PHARMACY_WITNESS), which checks it and that the
 * person is a nurse, a pharmacist or a doctor. pharmacy-core receives who the witness is and the signed proof, never the PIN, and verifies the
 * proof again. The PIN is never logged or kept. Nothing is decided here.
 */
import {createHash} from "node:crypto";
import {signinBackChannel} from "../identity-and-access/pin-step-up.mjs";

const ID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const HANDOVER=/^dispenses\/([0-9a-fA-F-]{36})\/handover$/,MOVEMENT=/^movements\/([0-9a-fA-F-]{36})\/decision$/;
const bound=(words,id,actorId)=>createHash("sha256").update([words,String(id).toLowerCase(),String(actorId).toLowerCase()].join("|"),"utf8").digest("hex");
/** What the proof is bound to: this dispense and the person who hands it over (WitnessPin.requestHash in pharmacy-core). */
export const witnessRequestHash=(dispenseId,actorId)=>bound("m13-witness-v1",dispenseId,actorId);
/** The same for a medicine that is destroyed: this stock movement and the person who approves it (WitnessPin.destructionHash). */
export const destructionRequestHash=(movementId,actorId)=>bound("m13-destruction-witness-v1",movementId,actorId);

/** The subject of a token the web server itself obtained from the issuer; never a value from the browser. */
export function subjectOf(token){
 try{const sub=JSON.parse(Buffer.from(String(token).split(".")[1],"base64url").toString("utf8")).sub;return typeof sub==="string"&&ID.test(sub.toLowerCase())?sub.toLowerCase():"";}catch{return "";}
}

/**
 * The body to send to pharmacy-core. A route, a hand-over or the decision of a stock movement without witnessStaffId and witnessPin passes unchanged, except that a proof or a
 * witness is never taken from the browser. Returns {body} or {error,status}.
 */
export async function pharmacyWitnessBody(route,body,actorId,{env=process.env,fetcher=fetch}={}){
 const handover=HANDOVER.exec(route),m=handover??MOVEMENT.exec(route);
 if(!m)return {body};
 const {witnessStaffId,witnessPin,witnessProof:_proof,witnessId:_named,...rest}=body;
 if(witnessStaffId===undefined&&witnessPin===undefined)return {body:{...rest,witnessId:null}};
 if(typeof witnessStaffId!=="string"||!witnessStaffId.trim()||witnessStaffId.length>64||typeof witnessPin!=="string"||!witnessPin||witnessPin.length>256)return {error:"witness_required",status:422};
 const channel=signinBackChannel(env);
 if(!channel||!ID.test(actorId))return {error:"witness_pin_unavailable",status:503};
 try{
  const r=await fetcher(channel.url+"/internal/step-up",{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000),
   headers:{Accept:"application/json",Authorization:"Bearer "+channel.secret,"Content-Type":"application/x-www-form-urlencoded"},
   body:new URLSearchParams({staff_id:witnessStaffId.trim(),pin:witnessPin,purpose:"PHARMACY_WITNESS",request_hash:(handover?witnessRequestHash:destructionRequestHash)(m[1],actorId)}).toString()});
  if(r.status===403){const a=await r.json().catch(()=>null);return {error:a?.reason==="not_registered"?"witness_not_registered":a?.signOut===true?"witness_pin_locked":"witness_pin_refused",status:403};}
  if(r.status!==200)return {error:"witness_pin_unavailable",status:503};
  const a=await r.json();
  const witnessId=typeof a?.user_ref==="string"?a.user_ref.toLowerCase():"";
  if(!ID.test(witnessId)||typeof a.proof!=="string"||!a.proof||a.proof.length>1024)return {error:"witness_pin_unavailable",status:503};
  return {body:{...rest,witnessId,witnessProof:a.proof}};
 }catch{return {error:"witness_pin_unavailable",status:503};}
}
