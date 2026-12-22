export type CriticalLimit={code:string;unit:string;lower:string|null;upper:string|null};
export type Reading={code:string;unit:string;value:string;label?:string};
export function outsideLimits<R extends Reading>(limits:CriticalLimit[],readings:R[]):R[];
type Words={outside:string;act:string;none:string;inside:string;unread:string;button:string;busy:string;done:string;failed:string;reason:string};
export const LIMIT_REMINDER_TEXT:Readonly<{en:Words;fr:Words}>;
