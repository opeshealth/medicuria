import {classifyQuery} from "../registry/patient-search.ts";
import {patientNumberSearch} from "../registry/patient-number.mjs";
/**
 * What the patient search of the cashier, billing and insurance pages asks and how it reads the answer (pure, unit-tested). The registry answers with
 * references only, records every search and limits how often one person searches; the names are read apart, for the patients this person may see.
 */
export type SearchState="idle"|"busy"|"done"|"denied"|"signin"|"limited"|"short"|"failed";
/** What to ask for the words typed: the patient number (SPH-0000123, also 123), the short code of an older paper, a phone number or a name. Null when nothing can be searched yet. */
export function patientSearchBody(raw:string):Record<string,string>|null{
 const words=raw.trim();
 const numbered=patientNumberSearch(words);
 if(numbered)return numbered;
 if(/^[0-9a-f]{8}$/i.test(words))return {recordPrefix:words.toLowerCase()};
 const q=classifyQuery(words);
 return q.kind==="phone"?{phone:q.phone}:q.kind==="name"?{legalName:q.legalName}:null;
}
/** A refusal, an ended session and a limit are each said as what they are; only the rest is "not answering". Merged records are left out. */
export function searchState(r:{ok:boolean;status:number;data?:{items?:{patientId?:unknown;identityStatus?:unknown}[]}|null}):{state:SearchState;ids:string[]}{
 if(r.ok)return {state:"done",ids:(r.data?.items??[]).filter(x=>x.identityStatus!=="MERGED").map(x=>typeof x.patientId==="string"?x.patientId:"").filter(Boolean)};
 return {state:r.status===403?"denied":r.status===401?"signin":r.status===429?"limited":r.status===422?"short":"failed",ids:[]};
}
/** The words of each answer that is not a list (French in cx/words.ts). */
export const SEARCH_WORDS={
 none:"No patient matches",
 denied:"Your job may not search for patients. The IT administrator can give it this right.",
 signin:"Your session has ended. Sign in again.",
 limited:"Too many searches in one minute. Wait a moment, then try again.",
 short:"Type more of the name, the phone number or the record number.",
 failed:"The patient search is not answering",
} as const;
