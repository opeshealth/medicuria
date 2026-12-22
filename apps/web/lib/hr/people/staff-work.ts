/**
 * One person's work in a period (GET staff/{id}/work, contract medicuria-m24-hr-v1) and their task counts (GET staff-task-totals, contract
 * medicuria-m10-nursing-v1), for the staff file. Both services count; this file chooses the days asked for and puts the answer in words.
 */
import {dayStart} from "../../dashboards/my-work-totals.ts";
import {facilityClockIn,facilityDay,yearsOld} from "../../facility-format.ts";
import {call,classify,type FailureKind,type Result} from "../client.ts";

export type WorkShift={id:string;startsAt:string;endsAt:string;overtime:boolean;shiftCode:string;departmentName:string;arrivedAt?:string|null;minutesLate?:number|null;withoutClockRecord?:boolean};
export type WorkClock={id:string;workDate:string;clockIn:string;clockOut:string|null;source:string;status:string};
export type WorkLeave={id:string;leaveType:string;paid:boolean;fromDate:string;toDate:string;days:number|string;status:string};
export type WorkTotals={shiftsPlanned:number;minutesPlanned:number;leaveDays:number;minutesWorked?:number;clockRecordsOpen?:number;lateArrivals?:number;shiftsWithoutClockRecord?:number;absencesRecorded?:number};
/** attendance and absences are null for a head of department: the service keeps them for Human Resources, the administrator and the director. */
export type StaffWork={from:string;to:string;timeZone:string;asOf:string;accountLinked:boolean;accountRef:string|null;shifts:WorkShift[];leave:WorkLeave[];attendance:WorkClock[]|null;
 absences:{id:string;date:string;kind:string;status:string}[]|null;totals:WorkTotals};
export type TaskTotals={assigned:number;done:number;notDone:number;openNow:number;lateNow:number};
export type TaskRead={ok:true;data:TaskTotals}|{ok:false;kind:FailureKind};

export const loadStaffWork=(staffId:string,from:string,to:string,signal?:AbortSignal):Promise<Result<StaffWork>>=>
 call<StaffWork>("GET",`staff/${encodeURIComponent(staffId)}/work`,{signal,query:{from,to}});

const DAY=86_400_000,utc=(day:string)=>Date.parse(day+"T00:00:00Z");
export const addDays=(day:string,n:number)=>new Date(utc(day)+n*DAY).toISOString().slice(0,10);
/** The Monday of the week a day belongs to. */
export const mondayOf=(day:string)=>addDays(day,-((new Date(utc(day)).getUTCDay()+6)%7));
export const weekDays=(monday:string)=>Array.from({length:7},(_,i)=>addDays(monday,i));
/** First and last day of the month `n` months from the month of a day. */
export function monthOf(day:string,n=0):{from:string;to:string}{
 const y=Number(day.slice(0,4)),m=Number(day.slice(5,7))-1+n;
 return {from:new Date(Date.UTC(y,m,1)).toISOString().slice(0,10),to:new Date(Date.UTC(y,m+1,0)).toISOString().slice(0,10)};
}
export const clockOf=(at:string,zone:string)=>facilityClockIn(at,zone);
export const dayOf=(at:string,zone:string)=>facilityDay(at,zone);
/** Minutes as hours and minutes; a dash when the service did not send the figure (never a zero). */
export const hoursOf=(minutes:number|null|undefined)=>typeof minutes==="number"?`${Math.floor(minutes/60)} h ${String(minutes%60).padStart(2,"0")}`:"—";
export const shiftsOn=(w:StaffWork,day:string)=>w.shifts.filter(s=>dayOf(s.startsAt,w.timeZone)===day);
export const leaveOn=(w:StaffWork,day:string)=>w.leave.find(l=>l.status==="APPROVED"&&l.fromDate<=day&&l.toDate>=day)??null;

export function taskTotalsUrl(staffId:string,w:Pick<StaffWork,"from"|"to"|"timeZone"|"accountRef">):string{
 const iso=(day:string)=>dayStart(day,w.timeZone).toISOString().replace(/\.\d{3}Z$/,"Z");
 return "/api/nursing/proxy/staff-task-totals?"+new URLSearchParams({staffId,...(w.accountRef?{accountRef:w.accountRef}:{}),from:iso(w.from),to:iso(addDays(w.to,1))}).toString();
}
/** A body without every figure is an unread part, not a row of zeros. */
export function parseTaskTotals(body:unknown):TaskTotals|null{
 const b=body as Record<string,unknown>|null,keys=["assigned","done","notDone","openNow","lateNow"] as const;
 if(!b||typeof b!=="object"||keys.some(k=>typeof b[k]!=="number"))return null;
 return Object.fromEntries(keys.map(k=>[k,b[k] as number])) as TaskTotals;
}
export async function loadTaskTotals(staffId:string,w:StaffWork,signal?:AbortSignal):Promise<TaskRead>{
 try{
  const r=await fetch(taskTotalsUrl(staffId,w),{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});
  if(!r.ok)return {ok:false,kind:classify(r.status)};
  const data=parseTaskTotals(await r.json());
  return data?{ok:true,data}:{ok:false,kind:"unavailable"};
 }catch{return {ok:false,kind:"unavailable"};}
}

/** The verified or waiting licence or registration that ends first; null when none has an end date. */
export function nextExpiry<T extends {kind?:string;status?:string;expiresOn?:string|null}>(credentials:readonly T[]):T|null{
 return credentials.filter(c=>c.expiresOn&&["LICENCE","REGISTRATION"].includes(String(c.kind))&&["VERIFIED","PENDING"].includes(String(c.status)))
  .sort((a,b)=>String(a.expiresOn).localeCompare(String(b.expiresOn)))[0]??null;
}
/** Whole years of service, or null while Human Resources has not confirmed the hire date (hireDateKnown false: files loaded together carry the loading day). */
export const serviceYears=(hireDate:string,known:boolean|undefined,today:string)=>known===false?null:yearsOld(hireDate,today);
