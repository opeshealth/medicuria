import {facilityDayOf} from "../facility-profile";
/** Whether a moment lies on today's day of the hospital. Without the hospital's time zone nothing is called old. */
export function isHospitalToday(at:string|null|undefined,now:Date|number=Date.now()):boolean{
 const day=at&&Number.isFinite(Date.parse(at))?facilityDayOf(at):null;
 return day===null||day===facilityDayOf(now);
}
