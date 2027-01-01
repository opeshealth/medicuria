/**
 * A clinic time cut into visits (launch test R13, 28 December 2026): reception published one slot per patient, so a four-hour clinic of 15-minute
 * visits meant filling in the form sixteen times. One entry now carries the length of each visit and the scheduling service makes every time
 * (SchedulingStore.visits, the same cut). Pure, unit-tested (tests/reception_clinic_visit_slots.test.mjs).
 */
const minutesOf=(hm:string)=>/^\d{2}:\d{2}$/.test(hm)?Number(hm.slice(0,2))*60+Number(hm.slice(3,5)):Number.NaN;
const clock=(m:number)=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");

/** The lengths the form offers, in minutes. The service accepts any length from 5 to 240 minutes. */
export const VISIT_LENGTHS=[10,15,20,30,45,60] as const;

/**
 * The start of each visit between two times of one day, on the hospital clock. A rest shorter than one visit at the end is left out, as the service
 * leaves it out. Empty when a time is not written, the end is not after the start, or the time is shorter than one visit.
 */
export function visitTimes(from:string,to:string,visitMinutes:number):string[]{
 const a=minutesOf(from),b=minutesOf(to);
 if(!Number.isFinite(a)||!Number.isFinite(b)||!Number.isInteger(visitMinutes)||visitMinutes<5||visitMinutes>240||b<=a)return [];
 const out:string[]=[];
 for(let at=a;at+visitMinutes<=b;at+=visitMinutes)out.push(clock(at));
 return out;
}

/**
 * What a publish command carries for the visits: nothing for one visit over the whole time ("0"), the length otherwise. Null when no length is chosen
 * or the time is shorter than one visit: nothing is sent then.
 */
export function visitPart(choice:string,from:string,to:string):{visitMinutes?:number}|null{
 if(choice==="0")return {};
 const n=Number(choice);
 return choice!==""&&visitTimes(from,to,n).length?{visitMinutes:n}:null;
}
