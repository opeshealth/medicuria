// The latest vital signs of a stay in one line.
// Types only: the code and the reasons are in vitals-line.mjs; a change there is made here too.
export type VitalRead={ok:false}|{ok:true;v:string|null;u:string;/** When it was measured; absent when there is no reading. */at?:string;/** An oxygen reading taken while the patient was given oxygen. */o2?:true};
/** One reading as the service sends it. */
export type PagedReading={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;interpretation?:string};
export const MOST_PAGES:number;
export function comesInPages(address:string):boolean;
export function everyPage<R=Record<string,unknown>>(address:string,get:(address:string)=>Promise<unknown>,kind?:"observations"|"note-index"|"audit"):Promise<R[]|null>;
export function allReadings(base:string,code:string,get:(address:string)=>Promise<unknown>):Promise<PagedReading[]|null>;
/** Several codes of one visit in one read; null for a code that was not read in full. */
export function readingsOfCodes(base:string,codes:readonly string[],ask:(address:string)=>Promise<{status:number;body:unknown}>):Promise<Record<string,PagedReading[]|null>>;
export function latestReading(base:string,codes:readonly string[],get:(address:string)=>Promise<unknown>):Promise<VitalRead>;
export function vitalsLine(reads:readonly VitalRead[],lang:"en"|"fr"):string;
