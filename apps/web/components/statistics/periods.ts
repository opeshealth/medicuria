// Reporting periods as local days (YYYY-MM-DD) of the facility. Pure functions, no imports (tests/statistics_screens.test.mjs).
export type Range={from:string;to:string};
export type Preset="today"|"yesterday"|"thisWeek"|"lastWeek"|"thisMonth"|"lastMonth"|"thisQuarter"|"thisYear"|"custom";
export type Frequency="DAILY"|"WEEKLY"|"MONTHLY"|"QUARTERLY"|"ANNUAL";
export const PRESETS:readonly Preset[]=["today","yesterday","thisWeek","lastWeek","thisMonth","lastMonth","thisQuarter","thisYear","custom"];
/** The longest period a statistics endpoint accepts, in days, both ends included. */
export const MAX_DAYS=366;

const DAY=/^\d{4}-\d{2}-\d{2}$/;
const utc=(day:string)=>new Date(day+"T00:00:00Z");
const iso=(d:Date)=>d.toISOString().slice(0,10);
export function isDay(day:unknown):day is string{return typeof day==="string"&&DAY.test(day)&&!Number.isNaN(utc(day).getTime())&&iso(utc(day))===day;}

/** Today's date in a time zone (an IANA id); the browser's own zone when none is given or the id is not known. */
export function todayIn(zone?:string|null,now:Date=new Date()):string{
 const parts=(timeZone?:string)=>{
  const p=new Intl.DateTimeFormat("en-GB",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const get=(type:string)=>p.find(x=>x.type===type)?.value??"";
  return get("year")+"-"+get("month")+"-"+get("day");
 };
 try{return parts(zone||undefined);}catch{return parts();}
}
export function addDays(day:string,n:number):string{const d=utc(day);d.setUTCDate(d.getUTCDate()+n);return iso(d);}
function monthStart(day:string,offset:number):string{const d=utc(day);return iso(new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+offset,1)));}
function monthEnd(day:string,offset:number):string{const d=utc(day);return iso(new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+offset+1,0)));}
/** Monday of the ISO week of a day. */
export function weekStart(day:string):string{return addDays(day,-((utc(day).getUTCDay()+6)%7));}
/** A whole calendar month: the month of `day`, moved by `offset` months. */
export function monthOf(day:string,offset=0):Range{return {from:monthStart(day,offset),to:monthEnd(day,offset)};}

/** Days in a period, both ends included; 0 when either end is not a date. */
export function daysIn(r:Range):number{
 if(!isDay(r.from)||!isDay(r.to))return 0;
 return Math.round((utc(r.to).getTime()-utc(r.from).getTime())/86400000)+1;
}
/** Why a period cannot be used, or null. */
export function rangeError(r:Range):"invalid"|"order"|"long"|null{
 if(!isDay(r.from)||!isDay(r.to))return "invalid";
 const n=daysIn(r);
 return n<1?"order":n>MAX_DAYS?"long":null;
}
/** The period of a preset. A period that is still running ends today. Custom has no period of its own. */
export function presetRange(preset:Preset,today:string):Range|null{
 if(!isDay(today))return null;
 const d=utc(today);
 switch(preset){
  case "today":return {from:today,to:today};
  case "yesterday":return {from:addDays(today,-1),to:addDays(today,-1)};
  case "thisWeek":return {from:weekStart(today),to:today};
  case "lastWeek":{const from=addDays(weekStart(today),-7);return {from,to:addDays(from,6)};}
  case "thisMonth":return {from:monthStart(today,0),to:today};
  case "lastMonth":return monthOf(today,-1);
  case "thisQuarter":return {from:iso(new Date(Date.UTC(d.getUTCFullYear(),Math.floor(d.getUTCMonth()/3)*3,1))),to:today};
  case "thisYear":return {from:d.getUTCFullYear()+"-01-01",to:today};
  default:return null;
 }
}
/** The whole period of a frequency that holds a day (a day, an ISO week, a month, a quarter, a year). */
export function periodOf(frequency:Frequency,day:string):Range{
 const d=utc(day);
 switch(frequency){
  case "DAILY":return {from:day,to:day};
  case "WEEKLY":{const from=weekStart(day);return {from,to:addDays(from,6)};}
  case "MONTHLY":return monthOf(day,0);
  case "QUARTERLY":{const first=iso(new Date(Date.UTC(d.getUTCFullYear(),Math.floor(d.getUTCMonth()/3)*3,1)));return {from:first,to:monthEnd(first,2)};}
  default:return {from:d.getUTCFullYear()+"-01-01",to:d.getUTCFullYear()+"-12-31"};
 }
}
/** The last period of a frequency that has ended before today. */
export function lastCompleted(frequency:Frequency,today:string):Range{
 return periodOf(frequency,addDays(periodOf(frequency,today).from,-1));
}
/** True when a period is exactly one period of the frequency. */
export function fitsFrequency(frequency:Frequency,r:Range):boolean{
 if(rangeError(r))return false;
 const whole=periodOf(frequency,r.from);
 return whole.from===r.from&&whole.to===r.to;
}
