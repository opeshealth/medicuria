export type CriticalRow={id:string;severity?:string;acked:boolean;read:boolean};
export function criticalWatch(scope:string|null,store:Pick<Storage,"getItem"|"setItem">|null):{take(items:readonly CriticalRow[]):string[]};
