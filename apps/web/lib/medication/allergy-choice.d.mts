// What the prescriber must confirm about allergies before signing.
// Types only: the code and the reasons are in allergy-choice.mjs; a change there is made here too.
type Check={allergies:readonly unknown[];confirmationRequired:boolean;allergyListDigest:string|null;allergyStatus?:string;statusMustBeRecorded?:boolean};
export function allergyQuestion(check:Check):"list"|"unassessed"|"none";
export function allergyChoice(check:Check|null,ticked:boolean):{digest?:string;ready:boolean};
