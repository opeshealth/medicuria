/**
 * A write whose answer never came back. The service may well have saved it, so the page looks before it says anything:
 * 1. look: is the record there? Then it is saved;
 * 2. otherwise the same command is sent once more: with the same command id the service answers what it did the first time, never a second record;
 * 3. still no answer: "answer_lost". The page then says that it is not known, never "not sent".
 */
/** A 503 that is an answer: the module is off or not set up, so nothing was saved. */
const ANSWERED=/not_authorized|not_configured|not_enabled|not_deployed|not_integrated/;
/** Offline is not a lost answer: nothing left this device. */
export const lostReply=r=>!r.ok&&r.error!=="offline"&&(r.status===0||[502,503,504].includes(r.status)||r.error==="invalid_response")&&!ANSWERED.test(r.error);
// Software timing, not a hospital choice: how long a write that is still running gets before it is asked again.
const PAUSE_MS=1500;
/** put: sends the command, always with the same command id. look: the saved record, or null when it is not there or could not be read. */
export async function sendSurely(put,{look,pause=()=>new Promise(go=>setTimeout(go,PAUSE_MS))}={}){
 const saved=async()=>{const data=look?await look():null;return data?{ok:true,data,status:200}:null;};
 const first=await put();
 if(!lostReply(first))return first;
 const found=await saved();if(found)return found;
 await pause();
 const second=await put();
 if(!lostReply(second))return second;
 return await saved()??{...second,error:"answer_lost"};
}
const same=(a,b)=>String(a??"").trim()===String(b??"").trim();
/** The handover of a stay that still waits, when it is the one just written: same receiver (a person, or the next shift of a ward) and same words. One stay has at most one open handover. */
export function openHandoverLike(rows,body){
 const id=v=>String(v??"").toLowerCase();
 return (Array.isArray(rows)?rows:[]).find(h=>h?.status==="SUBMITTED"&&id(h.receiverId)===id(body.receiverId)&&id(h.receiverWardId)===id(body.receiverWardId)
  &&["situation","background","assessment","recommendation"].every(k=>same(h[k],body[k])))??null;
}
