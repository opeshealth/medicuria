// Time between a late dose and the next one, in words.
// Types only: the code and the reasons are in dose-gap.mjs; a change there is made here too.
export const GAP_REASON_MAX:number;
export function gapMinutes(newTime:string|null|undefined,nextDoseAt:string|null|undefined):number|null;
export function gapWords(minutes:number,fr:boolean):string;
export function gapReasonReady(reason:string|null|undefined):boolean;
