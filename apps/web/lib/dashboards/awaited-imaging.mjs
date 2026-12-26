/** The imaging a doctor still waits for, for the doctor's handover (GET /api/imaging/proxy/worklists/requests). */
import {camelKeys} from "./doctor.mjs";
const WAITING=["REQUESTED","SCHEDULED","ACQUIRED","REPORTED"];
/** The caller's own requests without a verified report; null when the answer is not a list, so that an unread list never looks empty. */
export function parseAwaitedImaging(body){
 const rows=Array.isArray(body)?body:Array.isArray(body?.items)?body.items:null;
 if(!rows)return null;
 return rows.filter(Boolean).map(camelKeys).filter(r=>r.requestedByMe===true&&!r.cancelledAt&&WAITING.includes(String(r.lifecycleState??"").toUpperCase())&&r.encounterId&&r.procedureDisplay)
  .map(r=>({encounterId:String(r.encounterId).toLowerCase(),study:String(r.procedureDisplay).trim()}));
}
/** The studies that the text does not name yet. */
export const notNamed=(text,studies)=>[...new Set(studies)].filter(x=>!text.toLowerCase().includes(x.toLowerCase()));
/** The text with the studies it does not name yet. What does not fit is counted ("+2"); null when there is no room at all. */
export function withAwaitedImaging(text,studies,max){
 const missing=notNamed(text,studies),own=text.trim();
 if(!missing.length)return text;
 for(let n=missing.length;n>0;n--){
  const left=missing.length-n,out=(own?own+"; ":"")+missing.slice(0,n).join(", ")+(left?", +"+left:"");
  if(out.length<=max)return out;
 }
 return null;
}
