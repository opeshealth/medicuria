export type SentAlert={alertId:string;escalatedAt?:string|null;resolved?:boolean;handoff?:string};
export const ASK_AFTER_MS:readonly number[];
export function alertsReached<T extends SentAlert>(alertIds:readonly string[],read:()=>Promise<T[]|null>,waits?:readonly number[]):Promise<{outcome:"reached"|"kept";alert:T|null}|{outcome:"unread";alert:null}>;
