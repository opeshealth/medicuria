export const CAPABILITY_PATTERNS:Readonly<Record<"nutrition"|"hr"|"operations",RegExp>>;
export function askedPermissions(search:URLSearchParams,service:string):string[]|null;
export function answerFor(claims:{medicuria_permissions?:unknown}|null,asked:string[]):{granted:string[]|null};
