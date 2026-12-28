/** What a birth and its newborn record say now: the details after a correction, and whether the mother still needs a look. */
type Sex="F"|"M";
type Details={bornAt:string;sex:Sex;weightGrams:number};
/** The details that stand: as corrected or confirmed, else as first written. */
export function newbornDetails(n:Details&{confirmedBornAt?:string|null;confirmedSex?:Sex|null;confirmedWeightGrams?:number|null}):Details{
 return {bornAt:n.confirmedBornAt??n.bornAt,sex:n.confirmedSex??n.sex,weightGrams:n.confirmedWeightGrams??n.weightGrams};
}
/** The weeks after a birth in which a mother is followed: six, the usual definition of the postnatal period. */
const POSTNATAL_MS=42*86_400_000;
/** The last measured check decides, because an alert at the birth is over once a later check is normal; without a check, the birth itself does. */
export function motherNeedsLook(b:{bornAt:string;motherAlert?:boolean|null;lastCheckAt?:string|null;lastCheckAlert?:boolean|null},now:number):boolean{
 if(now-Date.parse(b.bornAt)>POSTNATAL_MS)return false;
 return Boolean(b.lastCheckAt?b.lastCheckAlert:b.motherAlert);
}
/** The Apgar score at five minutes below which a newborn needs help at once: under 7, by the definition of the score itself, in every hospital. */
export const APGAR_LOW=7;
/** The first day of life: how long a low Apgar score stays in front of the midwife. */
const FIRST_DAY_MS=86_400_000;
/** A baby born alive whose Apgar score at five minutes is low (launch test MA9: 4 then 6 was saved with no warning anywhere). */
export function babyNeedsLook(b:{bornAt:string;apgar5?:number|null;newbornId?:string|null;babyRecordNo?:string|null},now:number):boolean{
 if(!b.newbornId&&!b.babyRecordNo)return false; // a stillbirth has no newborn record
 if(typeof b.apgar5!=="number"||b.apgar5>=APGAR_LOW)return false;
 return now-Date.parse(b.bornAt)<=FIRST_DAY_MS;
}
/** Whether an Apgar score at five minutes, as typed or as recorded, is low. Nothing typed is not judged. */
export const apgarLow=(apgar5:number|null|undefined):boolean=>typeof apgar5==="number"&&Number.isFinite(apgar5)&&apgar5<APGAR_LOW;
/** The length of a pregnancy counted from the first day of the last period: 280 days (Naegele's rule), the same everywhere. */
const PREGNANCY_DAYS=280;
/** The due date worked out from the first day of the last period (launch test MA3); "" when the date is not a day. A typed due date always wins. */
export function dueDateFromLastPeriod(lastPeriod:string):string{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(lastPeriod))return "";
 const day=new Date(lastPeriod+"T00:00:00Z");
 if(Number.isNaN(day.getTime()))return "";
 day.setUTCDate(day.getUTCDate()+PREGNANCY_DAYS);
 return day.toISOString().slice(0,10);
}
/** The latest of a woman's antenatal visits, by its time. */
export function latestVisit<V extends {visitedAt:string}>(visits:readonly V[]):V|null{
 return visits.reduce<V|null>((a,v)=>!a||Date.parse(v.visitedAt)>Date.parse(a.visitedAt)?v:a,null);
}
