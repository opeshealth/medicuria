// The triage answers of a visit as rows of label and value.
// Types only: the code and the reasons are in triage-rows.mjs; a change there is made here too.
export type TriageRowKey="complaint"|"since"|"danger"|"medicine"|"pregnant"|"pain"|"reason"|"allergies"|"notes"|"free"|"addendum";
export function triageAnswers(narrative:unknown):{answers:Partial<Record<"arrived"|"complaint"|"since"|"danger"|"medicine"|"allergies"|"pregnant"|"notes"|"priority"|"sendTo",string>>;free:string};
/** What the patient came for: the nurse's complaint, else the arrival reason, else the first line of a note without labels. */
export function complaintOf(record:{arrivalReason?:string|null;narrative?:string|null}|null|undefined):string|null;
export function triageRows(record:{arrivalReason?:string|null;narrative?:string|null;addenda?:string[];observations?:{code:string;value:string|number;takenAt:string}[]}|null|undefined):{key:TriageRowKey;value:string|null}[];
export function answerIn(value:string,lang:"en"|"fr"):string;
