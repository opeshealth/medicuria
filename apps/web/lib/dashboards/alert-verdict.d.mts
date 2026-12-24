// "Nothing urgent" may be said only when every list behind the card was read.
// Types only: the code and the reasons are in alert-verdict.mjs; a change there is made here too.
export type ListState="ok"|"loading"|"unread";
export function alertVerdict(states:readonly ListState[]):"clear"|"loading"|"unread";
export function listState(value:unknown):ListState;
export const UNREAD_ALERTS:Readonly<{en:string;fr:string}>;
