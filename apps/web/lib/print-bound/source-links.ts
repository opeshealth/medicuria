/**
 * Print addresses of the bound clinical printables, offered from each source screen (audit AC-01).
 * Each helper takes the same reference the bound loader in ./bindings.ts reads, and gives "" (so no link is drawn) unless the record
 * exists and is in a state where the document can be issued at all. The print page re-reads and re-checks the record itself.
 * The readable addresses come from lib/app-shell/public-page-routes.json, never from a spec code typed here.
 */
import {publicPagePath} from "../app-shell/public-page-routes.mjs";

const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const path=(code:string,ref:string)=>publicPagePath("boundPrintables",code)+"?ref="+ref.toLowerCase();

/** P01 patient identity card, by patient id. The loader refuses a merged record and a record without a legal name. */
export function identityCardPrintPath(patientId:string,identityStatus:string,mergedInto:string|null,legalName:string|null):string{
 return ID.test(patientId)&&identityStatus!=="MERGED"&&!mergedInto&&!!legalName?.trim()?path("P01",patientId):"";
}

/** Appointment states that still hold a booked slot; the loader refuses cancelled, no-show and fulfilled appointments. */
export const SLIP_APPOINTMENT_STATES=["REQUESTED","CONFIRMED","ARRIVED"] as const;
/** P02 appointment and preparation slip, by appointment id. */
export function appointmentSlipPrintPath(appointmentId:string,status:string):string{
 return ID.test(appointmentId)&&(SLIP_APPOINTMENT_STATES as readonly string[]).includes(status)?path("P02",appointmentId):"";
}

/** P08 discharge summary, by encounter id: only once the stay's outcome is confirmed (a cancelled admission has no discharge). */
export function dischargeSummaryPrintPath(encounterId:string,outcomeStatus:string,outcome:string):string{
 return ID.test(encounterId)&&outcomeStatus==="CONFIRMED"&&outcome!=="ADMISSION_CANCELLED"?path("P08",encounterId):"";
}

/** Referral states reached only after the referral was sent to the receiving facility. */
export const LETTER_REFERRAL_STATES=["SENT","ACCEPTED","TRANSFERRED","ATTENDED","CLOSED"] as const;
/** P09 referral letter, by referral id: a draft or an unsent authorised referral has no letter to print. */
export function referralLetterPrintPath(referralId:string,status:string):string{
 return ID.test(referralId)&&(LETTER_REFERRAL_STATES as readonly string[]).includes(status)?path("P09",referralId):"";
}

/** P14 transfusion monitoring record, by blood unit id: once the unit was administered (the transfusion started). */
export function transfusionRecordPrintPath(unitId:string,unitState:string):string{
 return ID.test(unitId)&&unitState==="ADMINISTERED"?path("P14",unitId):"";
}
