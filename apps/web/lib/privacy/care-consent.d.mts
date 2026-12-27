/**
 * Consent for care: the choices, the words and what is sent for each answer.
 * Types only: the code and the reasons are in care-consent.mjs; a change there is made here too.
 */
import type {Result} from "./client";
export type ConsentChoice="given"|"relative"|"notpossible"|"refused";
export type CareConsent={subjectRef:string;state:"RECORDED"|"EMERGENCY"|"REFUSED"|"WAITING_APPROVAL"|"EMERGENCY_ENDED"|"NOT_RECORDED";allowed:boolean;required?:boolean;mayRecord?:boolean;
 givenBy?:"PATIENT"|"RELATIVE"|null;recordedBy?:string;recordedAt?:string;expiresAt?:string;careUntil?:string;/** The patient asked that the record is used for care only. */useLimitedSince?:string;directiveId?:string;waitingDirectiveId?:string};
export type ConsentNotice={state:string;text:string;stops:boolean;mayRecord:boolean;/** Only reception shows it: nothing is held up. */quiet?:boolean};
type Words=Record<"NOT_RECORDED"|"REFUSED"|"WAITING_APPROVAL"|"EMERGENCY_ENDED"|"EMERGENCY"|"UNKNOWN"|"REFUSED_OPEN"|"OPEN"|"record"|"title"|"choose"|"given"|"relative"|"notpossible"|"refused"|"save"|"retry"|"cancel"|"failed"|"notAllowed"|"collected"|"limited"|"guardianName"|"guardianLink"|"guardianNeeded"|"ageUnknown",string>;
export const CHOICES:readonly ConsentChoice[];
export function careConsentText(lang:"en"|"fr"):Words;
export function consentRequest(choice:string,patientId:string,options?:{emergency?:boolean;source?:string;relativeName?:string;relationship?:string;ageYears?:number|null;language?:string}):{route:string;body:Record<string,string|number>}|null;
export function ageFrom(birth:string|null|undefined,today?:Date):number|null;
export function guardianProblem(choice:string,facts?:{ageYears?:number|null;underAge?:number;relativeName?:string;relationship?:string},lang?:"en"|"fr"):string;
export function consentFailure(result:{status:number;code?:string},lang:"en"|"fr"):string;
export function consentNotice(result:Result<CareConsent>|null,patientId:string,lang:"en"|"fr",when?:(v:string)=>string):ConsentNotice|null;
