/**
 * What the person looking at one stock count may do with it (StockOfficeService.signCount and the review step decide again).
 * "decide": approve it or ask for a recount. "own": this person counted it and the hospital asks for another one. "job": the job does not decide counts.
 * "none": already signed or refused, nothing is left to decide.
 */
export type CountDecision="decide"|"own"|"job"|"none";
const text=(v:unknown)=>typeof v==="string"?v:"";
/** A count still waits while it is unsigned and was not refused. */
export const countWaits=(row:Record<string,unknown>)=>["PENDING","REVIEWED"].includes(text(row.state))&&!text(row.signedBy);
export function countDecision(row:Record<string,unknown>,person:{me:string|null;mayAdjust:boolean|null;oneMay:boolean}):CountDecision{
 if(!countWaits(row))return "none";
 if(person.mayAdjust===false)return "job";
 if(!person.oneMay&&!!person.me&&text(row.requestedBy).toLowerCase()===person.me.toLowerCase())return "own";
 return "decide";
}
