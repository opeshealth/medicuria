/**
 * Expired batches out of the stock, many at once (22 December 2026). The pharmacy service takes one movement for each batch and place, and a different
 * person decides each one; these helpers only choose the lines and send them one after the other, so every batch keeps its own audit record.
 */
const s=v=>v==null?"":String(v),num=v=>{const x=Number(s(v)||"0");return Number.isFinite(x)?x:0;};
const key=r=>s(r.batchId).toLowerCase()+"|"+s(r.locationCode);
/** The service gives the 200 newest movements, those waiting first (StockService.movements). */
export const MOVES_READ=200;
/** How many are proposed or approved with one press. */
export const AT_ONCE=50;
/** Expired as the service counts it: the last day itself is already too late (a batch is given only while its expiry is after today). */
export const isExpired=(b,today)=>/^\d{4}-\d{2}-\d{2}/.test(s(b.expiryDate))&&s(b.expiryDate).slice(0,10)<=today;
/** Still usable today, and its last day is within `days`, the hospital's own warning (expiry-warning.ts); not read: nothing is called "expires soon".
 * Both days are calendar days of the hospital (YYYY-MM-DD). */
export const expiresSoon=(day,today,days)=>{if(typeof days!=="number")return false;const left=(Date.parse(s(day).slice(0,10)+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/864e5;return left>0&&left<=days;};
/** The expired lines with something left to remove, the oldest first; a line whose removal already waits is left out. */
export function expiredLines(stock,moves,today){
 const waiting=new Set(moves.filter(m=>s(m.status)==="PROPOSED"&&s(m.movementType)==="ADJUST_OUT").map(key));
 return stock.filter(b=>isExpired(b,today)&&s(b.locationCode)&&num(b.available)>0&&!waiting.has(key(b))).sort((a,b)=>s(a.expiryDate).localeCompare(s(b.expiryDate)));
}
/** How many may be proposed now: beyond the movements the service lists, a line already waiting could not be recognised and would be proposed twice. */
export const roomFor=moves=>Math.max(0,Math.min(AT_ONCE,MOVES_READ-moves.filter(m=>s(m.status)==="PROPOSED").length));
/** The removals another person proposed for expired batches: what `me` may approve together. A line for more than what is left is decided on its own, and so is a
 * controlled medicine: its witness confirms each destruction with their own PIN (witnessNeeded, from the service). */
export function expiredToApprove(moves,stock,today,me){
 const held=new Map(stock.map(b=>[key(b),b]));
 return moves.filter(m=>{const b=held.get(key(m));
  return s(m.status)==="PROPOSED"&&s(m.movementType)==="ADJUST_OUT"&&m.witnessNeeded!==true&&me!==null&&s(m.proposedBy).toLowerCase()!==s(me).toLowerCase()&&b&&isExpired(b,today)&&num(m.quantity)<=num(b.available);});
}
/** A failure that every next line would meet too. */
const STOPS=new Set(["permission_denied","busy","signed_out","module_not_authorized","cell_not_integrated","reason_not_configured","movement_reasons_not_configured","facility_zone_not_configured"]);
/** Sends the commands one by one. A refused line is named and the rest goes on; an answer that would refuse all, or no answer, stops. */
export async function sendEach(post,items,commandOf,onStep){
 const failed=[];let done=0;
 for(const it of items){
  const [route,body]=commandOf(it);const r=await post(route,body);
  if(r.ok)done++;else{failed.push({item:it,error:r.error});if(STOPS.has(r.error)||/unavailable|network|timeout|protocol/.test(r.error)||!r.error)return {done,failed,stopped:true};}
  onStep?.(done+failed.length);
 }
 return {done,failed,stopped:false};
}
export const removalOf=(b,reasonCode,source)=>["movements",{movementType:"ADJUST_OUT",batchId:s(b.batchId).toLowerCase(),locationCode:s(b.locationCode),quantity:String(+num(b.available).toFixed(4)),sourceRef:source,reasonCode}];
/** The waiting destructions that need a witness, one at a time. */
export const waitingForWitness=moves=>moves.filter(m=>s(m.status)==="PROPOSED"&&m.witnessNeeded===true);
export const approvalOf=m=>["movements/"+s(m.movementId).toLowerCase()+"/decision",{approve:true,note:null}];
