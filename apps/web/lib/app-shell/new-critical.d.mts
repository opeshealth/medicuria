// Which critical alerts arrived since the person signed in, for the bell in the header.
// Types only: the code and the reasons are in new-critical.mjs; a change there is made here too.
export type CriticalRow={id:string;severity?:string;acked:boolean;read:boolean;/** When the service last called the unanswered alert again. */calledAt?:string};
export function criticalWatch(scope:string|null,store:Pick<Storage,"getItem"|"setItem">|null):{take(items:readonly CriticalRow[]):string[]};
