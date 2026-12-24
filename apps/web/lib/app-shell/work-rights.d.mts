// Types only: the code and the reasons are in work-rights.mjs; a change there is made here too.
export const WORK_RIGHTS:Readonly<Record<string,readonly [service:string,rights:readonly string[]]>>;
export function workStatuses(exchange:Readonly<Record<string,{ok:boolean;status?:number;permissions?:string[]|null}|undefined>>|null|undefined):Record<string,"available"|"role"|"check">;
export function mayWork(statuses:Readonly<Record<string,string>>|null|undefined,step:string):boolean;
