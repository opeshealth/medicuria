// Who may be named "Responsible clinician": the job title of the staff directory, in the hospital's own words (English or French).
const CLINICIAN=/\b(?:doctor|docteur|dr|physician|surgeon|chirurgien(?:ne)?|medical (?:officer|director)|clinical officer|clinician|clinicien(?:ne)?|consultant|resident|registrar in medicine)\b|m[ée]decin|an(?:a)?esthetist|anesth[ée]siste|radiologist|radiologue|specialist doctor|p(?:a)?ediatrician|p[ée]diatre|gyn(?:a)?ecologist|gyn[ée]cologue|obstetrician|obst[ée]tricien|cardiolog|dentist|psychiatr|ophtalmolog|ophthalmolog|urolog|neurolog|dermatolog/i;
const NOT=/secretary|secr[ée]taire|assistant(?:e)? (?:to|du|de)|records|nurse|infirmi/i;
export const isClinician=(role:string|null|undefined)=>!!role&&CLINICIAN.test(role)&&!NOT.test(role);
/** Clinicians with a sign-in account. When no job title names a clinician, everybody is offered and `all` says so: an assignment is never blocked by a title. */
export function cliniciansOf<T extends {userRef:string|null;role:string}>(entries:readonly T[]):{people:T[];all:boolean}{
 const withAccount=entries.filter(e=>e.userRef),people=withAccount.filter(e=>isClinician(e.role));
 return people.length?{people,all:false}:{people:withAccount,all:withAccount.length>0};
}
