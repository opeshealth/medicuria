import {patientNumberSearch,shownPatientNumber} from "./patient-number.mjs";
import {hospitalDay,yearsOld} from "../facility-format.ts";
import {SEX_WORDS} from "./sex-words.mjs";
import {ageInMonths} from "../triage/vital-range.mjs";
/** M01-S01 reception search helpers. Searches by name (2+ characters), patient number (SPH-0000123, also 123), phone number (6+ digits), or exact patient UUID reference. */
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export type QueryKind={kind:"reference";patientId:string}|{kind:"name";legalName:string}|{kind:"phone";phone:string}|{kind:"number";patientNumber:string}|{kind:"short"}|{kind:"empty"};
export function classifyQuery(raw:string):QueryKind{
 const q=raw.trim().replace(/\s+/g," ");
 if(!q)return {kind:"empty"};
 if(UUID.test(q))return {kind:"reference",patientId:q.toLowerCase()};
 const numbered=patientNumberSearch(q);
 if(numbered)return {kind:"number",patientNumber:numbered.patientNumber};
 if(/^[+\d][\d\s().-]*$/.test(q)&&q.replace(/\D/g,"").length>=6)return {kind:"phone",phone:q};
 if(q.length<2||q.length>200||/\d/.test(q))return {kind:"short"};
 return {kind:"name",legalName:q};
}
/** Today at the hospital, not the UTC day: a baby born after midnight has today's date. */
export function birthDateMax(now=new Date()):string{return hospitalDay(now);}
export function validBirthDate(dob:string):boolean{
 if(!dob)return true;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(dob))return false;
 const d=new Date(dob+"T00:00:00Z");
 return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===dob&&dob<=birthDateMax();
}
export function searchRequest(legalName:string,dob:string):{legalName:string;dateOfBirth?:string}{
 return dob?{legalName,dateOfBirth:dob}:{legalName};
}
export function phoneSearchRequest(phone:string,dob:string):{phone:string;dateOfBirth?:string}{
 return dob?{phone,dateOfBirth:dob}:{phone};
}
/** Whole years between the birth date and today at the hospital, as the server counts them. Null when unknown or invalid. */
export function ageYears(dob:string|null|undefined,now=new Date()):number|null{
 const age=yearsOld(dob??"",hospitalDay(now));
 return age!==null&&age<150?age:null;
}
/** The age a page shows of one registry record: the years at the hospital's date, the whole months under two years, and whether it is the estimate of the registration. */
export function ageOf(dob:unknown,estimatedYears?:unknown,now=new Date()):{ageYears:number|null;ageMonths:number|null;ageEstimated:boolean}{
 const birth=typeof dob==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(dob)?dob:null;
 if(birth===null){const n=Number.isInteger(estimatedYears)?Number(estimatedYears):null;return {ageYears:n,ageMonths:null,ageEstimated:n!==null};}
 const months=ageInMonths({dob:birth},now);
 return {ageYears:ageYears(birth,now),ageMonths:months!==null&&months<24?months:null,ageEstimated:false};
}
/** Biological sex has two values, male and female. Anything else (absent, empty, a legacy value) is shown as not recorded, never as a sex. */
const SEX=SEX_WORDS;
const SEX_NOT_RECORDED=["Not recorded","Non renseigné"] as const;
/** True when the value is a recorded sex (male or female, any case). */
export function isRecordedSex(code:string|null|undefined):boolean{return Object.hasOwn(SEX,(code??"").toLowerCase());}
export function sexLabel(code:string|null|undefined,lang:"en"|"fr"):string{
 const k=(code??"").toLowerCase() as keyof typeof SEX;
 return (Object.hasOwn(SEX,k)?SEX[k]:SEX_NOT_RECORDED)[lang==="fr"?1:0];
}
/** The sex for a compact line of patient facts (banner, search hit): the label when recorded, otherwise empty so the line leaves it out. */
export function sexShort(code:string|null|undefined,lang:"en"|"fr"):string{return isRecordedSex(code)?sexLabel(code,lang):"";}
/** The hospital patient number shown beside a name; a dash while it is not known to this person. */
export function recordNumber(patientId:string):string{return shownPatientNumber(patientId);}
export const OPEN_PATIENT_KEY="medicuria.m01.openPatient";
