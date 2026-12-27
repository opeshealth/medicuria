// Dates in the hospital's format (M29 facility profile). Pure, so it is unit tested without a browser.
/** part: only the date, or only the time, of the moment. noZone: the zone name is left out. zone: read by showTime only, which leaves the name out unless it is asked for (printed documents, exports, activity log). */
export type DateStyle={utc?:boolean;seconds?:boolean;part?:"date"|"time";noZone?:boolean;zone?:boolean};
const two=(n:number)=>String(n).padStart(2,"0");
/** The clock of a time zone at one moment, as if it were UTC. Null for a zone this browser does not know. */
function clockIn(zone:string,d:Date):Date|null{
 try{
  const part:Record<string,number>={};
  for(const p of new Intl.DateTimeFormat("en-GB",{timeZone:zone,hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}).formatToParts(d))part[p.type]=Number(p.value);
  return new Date(Date.UTC(part.year,part.month-1,part.day,part.hour,part.minute,part.second));
 }catch{return null;}
}
/** In the facility time zone (M02), or in the browser's while that is not known. The zone is written out when the two clocks differ, and with utc. */
export function showDateTime(value:string|number|Date,format:{dateFormat:string;timeFormat:string},style:DateStyle={},zone?:string|null):string{
 const d=new Date(value);
 if(Number.isNaN(d.getTime()))return "—";
 const browser=new Date(d.getTime()-d.getTimezoneOffset()*60000),facility=zone&&!style.utc?clockIn(zone,d):null;
 const at=style.utc?d:facility??browser;
 const other=facility&&!style.noZone&&Math.floor(facility.getTime()/60000)!==Math.floor(browser.getTime()/60000)?" "+zone:"";
 const day=two(at.getUTCDate()),month=two(at.getUTCMonth()+1),year=String(at.getUTCFullYear()).padStart(4,"0"),hour=at.getUTCHours();
 const date=format.dateFormat==="MM/DD/YYYY"?month+"/"+day+"/"+year:format.dateFormat==="YYYY-MM-DD"?year+"-"+month+"-"+day:day+"/"+month+"/"+year;
 const rest=":"+two(at.getUTCMinutes())+(style.seconds?":"+two(at.getUTCSeconds()):"");
 const time=format.timeFormat==="12H"?(hour%12||12)+rest+(hour<12?" AM":" PM"):two(hour)+rest;
 if(style.part==="date")return date+(style.utc?" UTC":"");
 return (style.part==="time"?time:date+" "+time)+(style.utc?" UTC":other);
}
/** The calendar day (YYYY-MM-DD) of a moment at the hospital: in the facility time zone (M02), or on this device's clock while that is not known. Empty for no date. */
export function facilityDay(value:string|number|Date,zone?:string|null):string{
 const d=new Date(value);
 if(Number.isNaN(d.getTime()))return "";
 return ((zone?clockIn(zone,d):null)??new Date(d.getTime()-d.getTimezoneOffset()*60000)).toISOString().slice(0,10);
}
/** "HH:MM" (24 h) of a moment on the clock of `zone`, or of this browser while the zone is not known: the same zone as facilityDay, so a date and a time always describe one instant. */
export function facilityClockIn(value:string|number|Date,zone?:string|null):string{
 const d=new Date(value);
 if(Number.isNaN(d.getTime()))return "";
 return ((zone?clockIn(zone,d):null)??new Date(d.getTime()-d.getTimezoneOffset()*60000)).toISOString().slice(11,16);
}
/** The hospital's day of a moment written in words, in the reader's language: 3 August 2026, 3 août 2026. */
export function showLongDate(value:string|number|Date,lang:"en"|"fr",zone?:string|null):string{
 const day=facilityDay(value,zone);
 if(!day)return "—";
 return new Intl.DateTimeFormat(lang==="fr"?"fr":"en-GB",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric"}).format(new Date(day+"T00:00:00Z"));
}
let hospitalZone:string|null=null;
/** Told by facility-profile.ts when the profile is read, so code that cannot use the profile itself still knows the hospital's clock. One installation is one hospital. */
export function keepHospitalZone(zone:string|null|undefined):void{if(zone)hospitalZone=zone;}
/** The hospital's day of a moment, today by default: for an age. This device's day only while the hospital's zone is not known. */
export function hospitalDay(moment:string|number|Date=Date.now()):string{return facilityDay(moment,hospitalZone);}
const DAY=/^\d{4}-\d{2}-\d{2}$/;
/** Whole years from a birth date to a day (both YYYY-MM-DD; the day is the hospital's today). Null for a date that is not one, or a birth after the day. */
export function yearsOld(birthDate:string,today:string):number|null{
 if(!DAY.test(birthDate)||!DAY.test(today)||Number.isNaN(Date.parse(birthDate+"T00:00:00Z"))||birthDate>today)return null;
 return Number(today.slice(0,4))-Number(birthDate.slice(0,4))-(today.slice(5)<birthDate.slice(5)?1:0);
}
