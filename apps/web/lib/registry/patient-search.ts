import {patientNumberSearch,shownPatientNumber} from "./patient-number.mjs";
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
/** Today on this computer's clock (the hospital's), not the UTC day: a baby born after midnight has today's date. */
export function birthDateMax(now=new Date()):string{return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);}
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
/** Whole years between the birth date and today (UTC). Null when unknown or invalid. */
export function ageYears(dob:string|null|undefined,now=new Date()):number|null{
 if(!dob||!/^\d{4}-\d{2}-\d{2}$/.test(dob))return null;
 const [y,m,d]=dob.split("-").map(Number);
 let age=now.getUTCFullYear()-y;
 if(now.getUTCMonth()+1<m||(now.getUTCMonth()+1===m&&now.getUTCDate()<d))age--;
 return age>=0&&age<150?age:null;
}
/** Biological sex has two values, male and female. Anything else (absent, empty, a legacy value) is shown as not recorded, never as a sex. */
const SEX={male:["Male","Masculin"],female:["Female","Féminin"]} as const;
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
