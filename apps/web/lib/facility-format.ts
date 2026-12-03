// Dates in the hospital's format (M29 facility profile). Pure, so it is unit tested without a browser.
export type DateStyle={utc?:boolean;seconds?:boolean};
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
 const other=facility&&Math.floor(facility.getTime()/60000)!==Math.floor(browser.getTime()/60000)?" "+zone:"";
 const day=two(at.getUTCDate()),month=two(at.getUTCMonth()+1),year=String(at.getUTCFullYear()).padStart(4,"0"),hour=at.getUTCHours();
 const date=format.dateFormat==="MM/DD/YYYY"?month+"/"+day+"/"+year:format.dateFormat==="YYYY-MM-DD"?year+"-"+month+"-"+day:day+"/"+month+"/"+year;
 const rest=":"+two(at.getUTCMinutes())+(style.seconds?":"+two(at.getUTCSeconds()):"");
 const time=format.timeFormat==="12H"?(hour%12||12)+rest+(hour<12?" AM":" PM"):two(hour)+rest;
 return date+" "+time+(style.utc?" UTC":other);
}
