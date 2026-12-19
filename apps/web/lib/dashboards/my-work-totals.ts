/**
 * My reports (doctor): the period sent to GET /api/nursing/proxy/my-work-totals (clinical-core MyWorkTotalsJdbc, contract medicuria-m10-nursing-v1
 * getMyWorkTotals) and the parse of its answer. No rule lives here: the server counts only the caller's own work; this file turns "Today",
 * "This week" (Monday first) and "This month" into hospital-time instants and reads the body.
 */
export type WorkPeriod="today"|"week"|"month";
export const MY_WORK_TOTALS_API="/api/nursing/proxy/my-work-totals";
export type WorkTotals={patientsSeen:number|null;consultationsSigned:number|null;prescriptions:number|null;labRequests:number|null;imagingRequests:number|null;
 admissions:number|null;resultsReviewed:number|null;averageWaitMinutes:number|null};
export type MyWorkTotals={totals:WorkTotals;seenByDay:{date:string;patientsSeen:number}[];topDiagnoses:{codeSystem:string;code:string;count:number}[]};

/** Minutes the zone is ahead of UTC at an instant (Africa/Douala: 60). */
function offsetMinutes(zone:string,at:Date):number{
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:zone,hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"})
  .formatToParts(at).filter(x=>x.type!=="literal").map(x=>[x.type,Number(x.value)]));
 return Math.round((Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)-Math.floor(at.getTime()/1000)*1000)/60000);
}
/** The instant a hospital day (YYYY-MM-DD) starts in the zone. */
export function dayStart(day:string,zone:string):Date{
 const [y,m,d]=day.split("-").map(Number);
 const guess=new Date(Date.UTC(y,m-1,d));
 const first=new Date(guess.getTime()-offsetMinutes(zone,guess)*60000);
 return new Date(guess.getTime()-offsetMinutes(zone,first)*60000);
}
const iso=(d:Date)=>d.toISOString().replace(/\.\d{3}Z$/,"Z");
function shift(day:string,days:number):string{const [y,m,d]=day.split("-").map(Number);return new Date(Date.UTC(y,m-1,d+days)).toISOString().slice(0,10);}
/** from (inclusive) and to (the start of tomorrow, exclusive) for the period containing the hospital day `today`. */
export function periodBounds(period:WorkPeriod,today:string,zone:string):{from:string;to:string}{
 const [y,m,d]=today.split("-").map(Number);
 const weekday=(new Date(Date.UTC(y,m-1,d)).getUTCDay()+6)%7; // Monday 0
 const first=period==="today"?today:period==="week"?shift(today,-weekday):today.slice(0,8)+"01";
 return {from:iso(dayStart(first,zone)),to:iso(dayStart(shift(today,1),zone))};
}
export function myWorkTotalsUrl(period:WorkPeriod,today:string,zone:string|null|undefined):string|null{
 if(!zone||!/^\d{4}-\d{2}-\d{2}$/.test(today))return null;
 const b=periodBounds(period,today,zone);
 return MY_WORK_TOTALS_API+"?"+new URLSearchParams({from:b.from,to:b.to,zone}).toString();
}
const n=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>=0?v:null;
export function parseMyWorkTotals(body:unknown):MyWorkTotals|null{
 if(!body||typeof body!=="object")return null;
 const b=body as Record<string,unknown>,t=b.totals as Record<string,unknown>|undefined;
 if(!t||typeof t!=="object")return null;
 const keys=["patientsSeen","consultationsSigned","prescriptions","labRequests","imagingRequests","admissions","resultsReviewed","averageWaitMinutes"] as const;
 const totals=Object.fromEntries(keys.map(k=>[k,n(t[k])])) as WorkTotals;
 const arr=(v:unknown)=>Array.isArray(v)?v.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"):[];
 return {totals,
  seenByDay:arr(b.seenByDay).filter(x=>typeof x.date==="string"&&n(x.patientsSeen)!==null).map(x=>({date:String(x.date),patientsSeen:Number(x.patientsSeen)})),
  topDiagnoses:arr(b.topDiagnoses).filter(x=>typeof x.code==="string"&&n(x.count)!==null).slice(0,5).map(x=>({codeSystem:String(x.codeSystem??""),code:String(x.code),count:Number(x.count)}))};
}
