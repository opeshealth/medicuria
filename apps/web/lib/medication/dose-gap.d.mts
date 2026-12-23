export const GAP_REASON_MAX:number;
export function gapMinutes(newTime:string|null|undefined,nextDoseAt:string|null|undefined):number|null;
export function gapWords(minutes:number,fr:boolean):string;
export function gapReasonReady(reason:string|null|undefined):boolean;
