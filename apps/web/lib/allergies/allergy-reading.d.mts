/** Why an allergy status is not known. */
export type AllergyGap="reading"|"not-assessed"|"incomplete"|"unread"|"denied";
export type AllergyEntryLike={clinicalStatus?:unknown;verificationStatus?:unknown;substance?:unknown;criticality?:unknown;[k:string]:unknown};
export type AllergyReadingResult={status:"present";active:AllergyEntryLike[]}|{status:"none";active:AllergyEntryLike[]}|{status:"unknown";why:AllergyGap;active:AllergyEntryLike[]};
export function activeAllergies<E extends object>(entries:readonly E[]|null|undefined):E[];
export function allergyName(entry:unknown):string;
export function readAllergySummary(body:unknown,patientId?:string|null):AllergyReadingResult;
export function allergyGapWords(why:AllergyGap|null|undefined,lang:string):string;
export function allergyWords(state:{status:"present";summary:string}|{status:"none"}|{status:"unknown";why?:AllergyGap}|null|undefined,lang:string):string;
