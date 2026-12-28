export const PHONE_DIGITS_MIN:number;export const PHONE_DIGITS_MAX:number;export const PHONES_MAX:number;
export function phoneProblem(raw:string|null|undefined):""|"chars"|"length";
export function serviceSexMismatch(sex:string|null|undefined,...names:(string|null|undefined)[]):boolean;
export const PAY_SETTLE_MS:number;
export function payAwaited(a:{state:string;patientId:string|null;queueState:string|null;paymentState?:string|null;paymentDeferred?:boolean|null;admission:string|null}|null|undefined,askedAt:number|undefined,now?:number):boolean;
