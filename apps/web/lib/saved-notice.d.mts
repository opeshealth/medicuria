// The short message after a step: a success goes away, a failure stays.
// Types only: the code and the reasons are in saved-notice.mjs; a change there is made here too.
export const SAVED_NOTICE_MS:number;
export type NoticeState={text:string;error:boolean};
export type NoticeControl={/** A success: goes after SAVED_NOTICE_MS. */say:(text:string)=>void;/** A failure or refusal: stays until closed or replaced. */fail:(text:string)=>void;clear:()=>void;stop:()=>void};
export function createNotice(show:(state:NoticeState)=>void,timers?:{later?:(f:()=>void,ms:number)=>unknown;cancel?:(id:unknown)=>void}):NoticeControl;
