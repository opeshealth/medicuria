import {connectorOf,type Read} from "./connectors.ts";
/**
 * Which right of the programmes service a drawn list needs, where a job can hold the workspace without it: the coverage lists and the finance lists.
 * The service decides (DrawnSteps, KeyedSteps, Registers and Coverage require the same two permissions); this only spares a job a request that is
 * known to be refused. Any other list has no rule here and is asked as before.
 */
export type Right="programmeCoverage"|"programmeFinance";
const COVERAGE=/^(?:uhc\/(?!tariffs)|(?:drawn|keyed|registers)\/(?:renew|check|enrol|support|reserve|access|checkin|estimate|consume|complaint)(?:\?|$)|registers\/lookup(?:\?|$))/;
const FINANCE=/^(?:fin\/|uhc\/tariffs|(?:drawn|keyed|registers)\/(?:expend|receivables|remit|costs|credit|claims2|tariffs)(?:\?|$))/;
export function rightFor(read:Pick<Read,"path"|"via">):Right|null{
 if(read.via)return null; // billing and insurance answer for themselves
 return FINANCE.test(read.path)?"programmeFinance":COVERAGE.test(read.path)?"programmeCoverage":null;
}
/** What a page of several lists has to say about them: refused lists are not the job's (said once, calmly), the others failed (said with "Try again"). */
export function sortUnread(ids:readonly string[],phaseOf:(id:string)=>string|undefined):{denied:string[];off:string[];failed:string[]}{
 const out={denied:[] as string[],off:[] as string[],failed:[] as string[]};
 for(const id of ids){
  const p=connectorOf(id)?phaseOf(id):undefined;
  if(!p||p==="ready"||p==="loading"||p==="none")continue;
  (p==="denied"?out.denied:p==="off"?out.off:out.failed).push(id);
 }
 return out;
}
/** Of several refused or failed sources of one list, the reason to show: a failure before a refusal, so a fault is never told as "not your job". */
export function reasonOf<T extends {phase:string}>(all:readonly T[]):T{return all.find(x=>x.phase!=="denied")??all[0];}
