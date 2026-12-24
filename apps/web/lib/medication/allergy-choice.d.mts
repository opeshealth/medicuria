type Check={allergies:readonly unknown[];confirmationRequired:boolean;allergyListDigest:string|null;allergyStatus?:string;statusMustBeRecorded?:boolean};
export function allergyQuestion(check:Check):"list"|"unassessed"|"none";
export function allergyChoice(check:Check|null,ticked:boolean):{digest?:string;ready:boolean};
