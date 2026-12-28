// Writes the allergy answer given at triage to the allergy record.
// Types only: the code and the reasons are in allergy-answer.mjs; a change there is made here too.
export type KnownAllergy={status?:string;summary?:string}|null|undefined;
type Other={system:string;code:string;display:string;text:string}|null;
export function substanceName(other:Other|undefined):string;
/** What the banner says for this record and this answer; `said` is the name of the allergy answered. */
export function allergyNote(record:{status?:string;summary?:string;why?:string}|null|undefined,answer:string,said?:string):{has:string;none:boolean;gap:boolean};
export type AllergyAnswerStep={verb:"assess"|"record";body:Record<string,unknown>};
export function triageAllergyStep(answer:string,known:KnownAllergy,commandId:string,child?:boolean,other?:Other):AllergyAnswerStep|"nothing"|"todo";
export function saveTriageAllergy(x:{patientId:string;answer:string;known:KnownAllergy;commandId:string;child?:boolean;other?:Other;call:(method:"POST",route:string,opts:{body:unknown})=>Promise<{ok:boolean;status:number}>}):Promise<"saved"|"nothing"|"todo">;
