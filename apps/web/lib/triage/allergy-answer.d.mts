export type KnownAllergy={status?:string;summary?:string}|null|undefined;
export type AllergyAnswerStep={verb:"assess"|"record";body:Record<string,unknown>};
export function triageAllergyStep(answer:string,known:KnownAllergy,commandId:string,child?:boolean):AllergyAnswerStep|"nothing"|"todo";
export function saveTriageAllergy(x:{patientId:string;answer:string;known:KnownAllergy;commandId:string;child?:boolean;call:(method:"POST",route:string,opts:{body:unknown})=>Promise<{ok:boolean}>}):Promise<"saved"|"nothing"|"todo">;
