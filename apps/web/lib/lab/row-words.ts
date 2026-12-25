/**
 * Small words of the laboratory's lists. Pure, so they are tested without a browser.
 */
import {orderTests,testLabel} from "../consultation/lab-test-names.mjs";
import {plainCode} from "../dashboards/plain-code.ts";

/** The name alone of "Name · number" (usePatientNames), for a row that already shows the patient number under the name. */
export function nameAlone(words:string):string{
 const at=words.lastIndexOf(" · ");
 return at>0?words.slice(0,at):words;
}
/** The tests of an order by the names of the hospital's own test list; a test without a name there is shown by its code, read as words. */
export function namedTests(row:unknown,names:Record<string,string>,lang:"en"|"fr"):string{
 return orderTests(row).map(x=>{const name=testLabel(x,names);return name&&name!==x.code?name:plainCode(x.code,lang);}).join(", ");
}
/** A calendar day (YYYY-MM-DD) as the noon of that day, so no hospital time zone in Africa or Europe shows the day before or after. */
export function dayMoment(day:unknown):string{
 const x=/^\d{4}-\d{2}-\d{2}/.exec(typeof day==="string"?day:"");
 return x?x[0]+"T12:00:00Z":"";
}
/** Who can be told of a critical result nobody answered: the notice service knows hospital management and every job by these codes. */
const ESCALATE_TO:Record<string,[string,string]>={HOSPITAL_MANAGEMENT:["Hospital management","Direction de l’hôpital"],DOCTOR_ON_DUTY:["Doctor on duty","Médecin de garde"],JOB_MEDICAL_DIRECTOR:["Medical director","Directeur médical"],
 JOB_DOCTOR:["Doctors","Médecins"],JOB_SPECIALIST_DOCTOR:["Specialist doctors","Médecins spécialistes"],JOB_WARD_MANAGER:["Ward managers","Majors de service"],
 JOB_LABORATORY_MANAGER:["Laboratory manager","Major du laboratoire"]};
/** The choices of "Escalate to", in words. A code of the hospital's own that is already saved stays in the list, so opening the form never changes it. */
export function escalationChoices(saved:string,lang:"en"|"fr"):{code:string;words:string}[]{
 const codes=Object.keys(ESCALATE_TO);
 return (saved&&!codes.includes(saved)?[...codes,saved]:codes).map(code=>({code,words:escalationWords(code,lang)}));
}
export function escalationWords(code:string,lang:"en"|"fr"):string{
 return ESCALATE_TO[code]?.[lang==="fr"?1:0]??plainCode(code,lang);
}
