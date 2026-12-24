/** Who "Take next" takes, and the words of a priority code. Display only: the triage service decides who may be called. */
/** A routine patient whose fee is asked first and not yet paid. The service says so only while the hospital's rule asks for it; an emergency never waits. */
export const waitsForPayment=r=>r.paymentCleared===false&&!r.emergency&&r.firstLook!=="EMERGENCY"&&["ARRIVED","WAITING"].includes(r.stage);
/**
 * The patient the triage nurse takes next: an emergency first, then who has waited longest today. Patients left over from an earlier day come after
 * today's, so an old forgotten visit never stands before a person in the room. A visit on hold or paused is not taken, nor one that waits for payment.
 */
export function nextForTriage(rows,today,dayOf){
 const rank=r=>r.emergency||r.firstLook==="EMERGENCY"?0:dayOf(r.arrivedAt)===today?1:2;
 return [...rows].filter(r=>!r.safetyHold&&!r.paused&&!waitsForPayment(r)).sort((a,b)=>rank(a)-rank(b)||String(a.arrivedAt).localeCompare(String(b.arrivedAt)))[0]??null;
}
const KNOWN={ROUTINE:["Routine","Normal"],URGENT:["Urgent","Urgent"],EMERGENCY:["Emergency","Urgence"]};
/** A priority code in words when the hospital's own names cannot be read: "SYN_P2" is "Priority 2". */
export function priorityWords(code,lang){
 const at=lang==="fr"?1:0,raw=String(code??"").trim();if(!raw)return "";
 if(KNOWN[raw.toUpperCase()])return KNOWN[raw.toUpperCase()][at];
 const level=/(?:^|[_\s-])(?:P|LEVEL|PRIORITY)?[_\s-]?(\d)$/i.exec(raw);
 if(level)return ["Priority ","Priorité "][at]+level[1];
 const words=raw.replace(/_/g," ").toLowerCase();return words.charAt(0).toUpperCase()+words.slice(1);
}
