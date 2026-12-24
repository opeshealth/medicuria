// Readings outside the hospital's own critical limits.
// Types only: the code and the reasons are in limit-reminder.mjs; a change there is made here too.
export type CriticalLimit={code:string;unit:string;lower:string|null;upper:string|null;ageFromMonths?:number|null;ageToMonths?:number|null};
export type Reading={code:string;unit:string;value:string;label?:string};
export function outsideLimits<R extends Reading>(limits:CriticalLimit[],readings:R[],months?:number|null):R[];
export function limitsForAge(limits:CriticalLimit[],months:number|null):CriticalLimit[];
type Words={outside:string;act:string;none:string;inside:string;unread:string;button:string;busy:string;done:string;failed:string;reason:string};
export const LIMIT_REMINDER_TEXT:Readonly<{en:Words;fr:Words}>;
