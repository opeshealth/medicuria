/**
 * "Dispense" as one action (owner, 2026-12-10: shortest real path; extra steps are a hospital's choice, not fixed gates).
 * The pharmacist fills one form; this runs the pharmacy service's own commands in order, from wherever the dispense stands:
 *   reserve stock -> record the interaction review -> ask the medication service for the release -> record the preparation checks -> take the release decision -> hand over.
 * Nothing is skipped or decided here. Each step is the service's command and the service may refuse it (stock, checks, a denied release,
 * a witness, a stop by the prescriber); the run stops at that step and the dispense stays where it is, to be continued on its own screen.
 *
 * `io.review()` (optional) records the pharmacist's interaction review before the release is requested; false stops the run.
 * `x.witness` ({witnessStaffId,witnessPin}, typed by the second person) goes beside the hand-over as `io.post`'s third value and is never kept.
 * `io.get(route)` returns the data or null; `io.post(route,body,secret)` returns true when the service accepted the command.
 * Returns {done:true,dispenseId} or {done:false,dispenseId,stoppedAt,reason}.
 */
const STEP={RESERVED:"release-request",RELEASE_REQUESTED:"preparation",PREPARED:"release-consumption",AUTHORIZED:"handover"};
/**
 * Runs a dispense from reservation to handover, reading the state before each step. It stops at the first refusal and says at which step.
 * A controlled medicine stops until a witness has signed. Calling it again with the dispense number continues where it stopped.
 */
export async function dispenseInOne(io,x){
 let id=String(x.dispenseId||"").toLowerCase();
 const stop=(stoppedAt,reason)=>({done:false,dispenseId:id,stoppedAt,reason});
 if(!id){
  if(!await io.post("dispenses",{orderRef:x.orderRef,productCode:x.productCode,quantity:x.quantity,unit:x.unit,locationCode:x.locationCode,substitutionId:null,partialReasonCode:x.partialReasonCode?String(x.partialReasonCode):null}))return stop("dispenses","refused");
  const list=await io.get("orders/"+x.orderRef+"/dispenses");
  // Newest first: the reservation just made.
  id=String((Array.isArray(list)?list:[]).find(d=>d.status==="RESERVED")?.dispenseId??"").toLowerCase();
  if(!id)return stop("read","unavailable");
 }
 // At most one pass per state: a service that does not move the dispense forward ends the run instead of repeating a command.
 for(let turn=0;turn<5;turn++){
  const d=await io.get("dispenses/"+id);
  if(!d||typeof d.status!=="string")return stop("read","unavailable");
  if(d.status==="HANDED_OVER"||d.status==="RECONCILED")return {done:true,dispenseId:id};
  const step=STEP[d.status];
  // DENIED, CONSUME_PENDING and any state this screen does not know belong to the exceptions screen.
  if(!step)return stop(turn?"release-consumption":"read",d.status);
  let body={};
  if(step==="preparation")body={checks:x.checks};
  if(step==="handover"){
   if(d.stopRequested)return stop(step,"stop_requested");
   if(d.witnessRequired&&!(x.witness?.witnessStaffId&&x.witness?.witnessPin))return stop(step,"witness_required");
   body={recipientRef:x.recipientRef,recipientCheckCode:x.recipientCheckCode,quantity:x.quantity,instructionsAcknowledged:x.instructionsAcknowledged,witnessId:null};
  }
  // The medication service releases only after the pharmacist reviewed the interaction screening of this prescription version.
  if(step==="release-request"&&io.review&&!await io.review())return stop("interaction-review","refused");
  if(!await io.post("dispenses/"+id+"/"+step,body,step==="handover"&&d.witnessRequired?x.witness:undefined))return stop(step,"refused");
 }
 return stop("read","unavailable");
}
