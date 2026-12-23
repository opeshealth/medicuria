export type TriageRowKey="complaint"|"since"|"danger"|"medicine"|"pregnant"|"pain"|"reason"|"allergies"|"notes"|"free"|"addendum";
export function triageAnswers(narrative:unknown):{answers:Partial<Record<"arrived"|"complaint"|"since"|"danger"|"medicine"|"allergies"|"pregnant"|"notes"|"priority"|"sendTo",string>>;free:string};
export function triageRows(record:{arrivalReason?:string|null;narrative?:string|null;addenda?:string[];observations?:{code:string;value:string|number;takenAt:string}[]}|null|undefined):{key:TriageRowKey;value:string|null}[];
