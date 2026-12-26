"use client";
import {createContext,useContext,useEffect,useSyncExternalStore} from "react";
import {NEUTRAL_PROFILE,readFacilityProfile,type Profile} from "./facility-configuration/facility-settings.ts";
import {setFacilityLanguage} from "./app-shell/lang-sync.ts";
import {facilityDay,showDateTime,showLongDate,type DateStyle} from "./facility-format.ts";
import {dayStart} from "./dashboards/my-work-totals.ts";

// One read of the M29 hospital profile for the whole page. A failed read gives the neutral profile; it is tried again after two and after six seconds, and
// by the next screen. Without that, a paper opened while the service was slow stayed without the hospital's name until the page was opened again.
const AGAIN_MS=[2000,6000];
let missed=0;
let current:Profile=NEUTRAL_PROFILE;
let reading:Promise<void>|null=null;
const listeners=new Set<()=>void>();
function take(p:Profile):void{
 current=p;
 if(p.configured)setFacilityLanguage(p.values.defaultLanguage);
 listeners.forEach(f=>f());
}
/** Browser only: the profile the server read for this page counts as the page's read, so no screen asks for it again. */
export function adoptFacilityProfile(p:Profile):void{if(p!==current)take(p);}
function load():void{
 if(current!==NEUTRAL_PROFILE)return;
 reading??=readFacilityProfile().then(p=>{
  if(p===NEUTRAL_PROFILE){
   reading=null;
   if(missed<AGAIN_MS.length)setTimeout(load,AGAIN_MS[missed++]);
  }
  take(p);
 });
}
const subscribe=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);};};
/** What the server already knew when it made the page (name, address, seal: the public hospital identity), so the first picture carries the
 * hospital's own seal and name instead of the default ones. It is used only until the full profile is read. */
export const FacilitySeed=createContext<Profile>(NEUTRAL_PROFILE);
/** The profile of the signed-in facility. A screen that shows dates calls it once, so it renders again when the profile arrives. */
export function useFacilityProfile():Profile{
 useEffect(load,[]);
 const seed=useContext(FacilitySeed),read=useSyncExternalStore(subscribe,()=>current,()=>NEUTRAL_PROFILE);
 return read===NEUTRAL_PROFILE?seed:read;
}
/** Date and time in the hospital's format and on the hospital's clock. style.part gives the date alone, or the time alone. Staff pages do not name the
 * time zone; a printed document, an export and the activity log ask for it with style.zone (it is written when this device's clock differs). */
export function showTime(value:string|number|Date,style:DateStyle={}):string{return showDateTime(value,current.values,{...style,noZone:style.noZone??!style.zone},current.timeZone);}
/** The same on a home page: always the hospital's clock, without the name of its time zone. */
export function homeTime(value:string|number|Date,style:DateStyle={}):string{return showTime(value,{...style,noZone:true});}
/** The hospital's currency code from its profile, or null when the profile has none (never guessed). */
export function facilityCurrencyCode():string|null{return current.values.defaultCurrency;}
/** Today (YYYY-MM-DD) at the hospital: for "not after today" on a date field, and for an age. Text drawn with the page itself gives the zone of
 * useFacilityProfile(): the server does not keep the profile, so without it the server writes its own day and the browser another one around midnight. */
export function facilityToday(zone:string|null=current.timeZone??null):string{return facilityDay(Date.now(),zone);}
/** The hospital's day of a moment in words, in the reader's language: for printed documents. */
export function showDate(value:string|number|Date,lang:"en"|"fr",zone:string|null=current.timeZone??null):string{return showLongDate(value,lang,zone);}
/** The hospital time zone from the M29 profile (its default is chosen at installation); null until the profile is read. Never guessed. */
export function facilityZone():string|null{return current.timeZone||null;}
/** The hospital day (YYYY-MM-DD) of a moment, or null without the hospital time zone. */
export function facilityDayOf(value:string|number|Date):string|null{const z=facilityZone();return z?facilityDay(new Date(value).getTime(),z):null;}
/** "HH:MM" of a moment on the hospital clock, for time inputs ("" without the hospital time zone). */
export function facilityClock(value:string|number|Date):string{
 const z=facilityZone();if(!z)return "";
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:z,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(value)).map(x=>[x.type,x.value]));
 return `${p.hour}:${p.minute}`;
}
/** The instant of "HH:MM" on hospital day `day` in the hospital time zone, or null without it. */
export function facilityInstant(day:string,hhmm:string):string|null{
 const z=facilityZone();if(!z)return null;
 const [h,m]=hhmm.split(":").map(Number);
 return new Date(dayStart(day,z).getTime()+(h*60+m)*60000).toISOString();
}
