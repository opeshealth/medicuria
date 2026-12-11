// M18 patient screens: times in the facility time zone (M02-S05 setting, read via GET /api/v1/portal/me/time-zone).
// Never the browser's zone and never a fixed zone: while the hospital has not set one, times are shown in UTC and say so.
const LOCALE={en:"en-GB",fr:"fr-FR"};
/** The zone from the portal answer ({configured,timeZone}); null when not set or unknown to this browser. */
export function portalZone(body){
 if(!body||body.configured!==true||typeof body.timeZone!=="string"||!body.timeZone)return null;
 try{new Intl.DateTimeFormat("en",{timeZone:body.timeZone});return body.timeZone;}catch{return null;}
}
/** A date and time for a patient: in the facility zone with its name, or in UTC marked "UTC" when no zone is known. "—" for no value. */
export function portalTime(value,lang,zone){
 if(value===null||value===undefined||value==="")return "—";
 const d=value instanceof Date?value:new Date(value);
 if(Number.isNaN(d.getTime()))return "—";
 const tz=zone||"UTC";
 return new Intl.DateTimeFormat(LOCALE[lang]??LOCALE.en,{timeZone:tz,dateStyle:"medium",timeStyle:"short"}).format(d)+" "+(zone?zone:"UTC");
}
function clockIn(zone,at){
 const part={};
 for(const p of new Intl.DateTimeFormat("en-GB",{timeZone:zone,hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}).formatToParts(at))part[p.type]=Number(p.value);
 return Date.UTC(part.year,part.month-1,part.day,part.hour,part.minute,part.second);
}
/** A datetime-local value ("YYYY-MM-DDTHH:mm") read as facility wall time (UTC when no zone). Null when malformed. */
export function wallToInstant(value,zone){
 const m=typeof value==="string"&&/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
 if(!m)return null;
 const wall=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0));
 if(Number.isNaN(wall))return null;
 if(!zone)return new Date(wall);
 let t=wall;
 try{for(let i=0;i<3;i++)t=wall-(clockIn(zone,new Date(t))-t);}catch{return null;}
 return new Date(t);
}
