// Dates in the hospital's format (M29 facility profile). Pure, so it is unit tested without a browser.
export type DateStyle={utc?:boolean;seconds?:boolean};
const two=(n:number)=>String(n).padStart(2,"0");
/** In the browser's time zone, as before; with utc the zone is written out. */
export function showDateTime(value:string|number|Date,format:{dateFormat:string;timeFormat:string},style:DateStyle={}):string{
 const d=new Date(value);
 if(Number.isNaN(d.getTime()))return "—";
 const at=style.utc?new Date(d.getTime()):new Date(d.getTime()-d.getTimezoneOffset()*60000);
 const day=two(at.getUTCDate()),month=two(at.getUTCMonth()+1),year=String(at.getUTCFullYear()).padStart(4,"0"),hour=at.getUTCHours();
 const date=format.dateFormat==="MM/DD/YYYY"?month+"/"+day+"/"+year:format.dateFormat==="YYYY-MM-DD"?year+"-"+month+"-"+day:day+"/"+month+"/"+year;
 const rest=":"+two(at.getUTCMinutes())+(style.seconds?":"+two(at.getUTCSeconds()):"");
 const time=format.timeFormat==="12H"?(hour%12||12)+rest+(hour<12?" AM":" PM"):two(hour)+rest;
 return date+" "+time+(style.utc?" UTC":"");
}
