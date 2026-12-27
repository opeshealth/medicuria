import {showsEmergency} from "./waiting-arrivals.mjs";
/** Who "Take next" takes, and the words of a priority code. Display only: the triage service decides who may be called. */
/** A routine patient whose fee is asked first and not yet paid. The service says so only while the hospital's rule asks for it; an emergency never waits. */
export const waitsForPayment=r=>r.paymentCleared===false&&!showsEmergency(r)&&["ARRIVED","WAITING"].includes(r.stage);
/**
 * The patient the triage nurse takes next: an emergency first, then who has waited longest today. Patients left over from an earlier day come after
 * today's, so an old forgotten visit never stands before a person in the room. A visit on hold or paused is not taken, nor one that waits for payment.
 */
export function nextForTriage(rows,today,dayOf){
 const rank=r=>showsEmergency(r)?0:dayOf(r.arrivedAt)===today?1:2;
 return [...rows].filter(r=>!r.safetyHold&&!r.paused&&!waitsForPayment(r)).sort((a,b)=>rank(a)-rank(b)||String(a.arrivedAt).localeCompare(String(b.arrivedAt)))[0]??null;
}
/**
 * The levels of the hospital's own priority list (highest first) that count as an emergency: down to the one called emergency ("Resuscitation" and
 * "Emergency" are both), or the highest level when none has that word ("Immediate", "Red", "Level 1"). Without a list: the built-in EMERGENCY.
 */
export function emergencyCodes(labels){
 const all=labels??[];if(!all.length)return ["EMERGENCY"];
 const at=all.findIndex(l=>{const w=l.labelEn+" "+l.code;return /emerg|urgence$/i.test(w)&&!/non[\s_-]*emerg|less/i.test(w);});
 return all.slice(0,Math.max(at,0)+1).map(l=>l.code);
}
/** The levels too low for abnormal readings: from the first one called routine, standard or non-urgent down, or the lowest level when none is. Never an emergency level. */
export function routineCodes(labels){
 const all=labels??[];if(!all.length)return ["ROUTINE"];
 const urgent=emergencyCodes(all),at=all.findIndex(l=>/routine|non.?urgent|standard/i.test(l.labelEn+" "+l.code));
 return all.slice(at<0?-1:at).map(l=>l.code).filter(c=>!urgent.includes(c));
}
/**
 * "Most urgent first" for the lists of the emergency department, in the hospital's own order of priorities (labels, highest first): an open
 * escalation (the patient got worse, whatever the older priority says), who waits for triage as an emergency, then the priority given at triage, then the longest wait. A priority that is not known (not triaged yet, or a code that is
 * not in the hospital's list) stands above every level that is not urgent: nobody has said that this patient can wait. That is the place its colour
 * has in the lists: below the two highest levels, and always above the first routine one. When the hospital's order was not read, every priority is
 * unknown: emergencies first, then the longest wait. Who has left the department comes last.
 * Who is being treated already takes the place of the priority code: an escalation or an emergency mark never keeps somebody waiting behind them.
 */
export function byUrgency(rows,labels,gone=()=>false,treated=()=>false){
 const all=labels??[],codes=all.map(l=>l.code),low=codes.indexOf(routineCodes(all.map(l=>({code:l.code,labelEn:l.en})))[0]);
 const unknown=(all.length?Math.min(2,low<0?codes.length:low):0)-.5;
 const place=r=>{if(gone(r))return Infinity;const care=treated(r);if(r.manualEscalation===true&&!care)return -2;const at=codes.indexOf(r.priorityCode);return at>=0?at:showsEmergency(r)&&!care?-1:unknown;};
 return rows.map(r=>({r,at:place(r),since:Date.parse(r.arrivedAt)||0})).sort((a,b)=>a.at===b.at?a.since-b.since:a.at-b.at).map(x=>x.r);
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
