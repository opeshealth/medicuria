import {facilityInstant} from "../facility-profile";
/** The first instant of a hospital day, in the hospital's time zone; `plus` moves whole days, so the end of a day is the start of the next one. Until the
 * hospital profile is read the zone is the shipped one (Africa/Douala, one hour ahead of UTC), never the one of the computer. */
export function dayAt(day:string,plus=0):string{
 const [y,m,d]=day.split("-").map(Number),x=new Date(Date.UTC(y,m-1,d+plus)).toISOString().slice(0,10);
 return facilityInstant(x,"00:00")??new Date(x+"T00:00:00+01:00").toISOString();
}
/** The last second of a hospital day: something valid until that day holds for the whole of it. */
export const lastSecondOf=(day:string):string=>new Date(Date.parse(dayAt(day,1))-1000).toISOString();
