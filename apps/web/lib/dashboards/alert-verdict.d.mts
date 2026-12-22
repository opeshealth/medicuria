export type ListState="ok"|"loading"|"unread";
export function alertVerdict(states:readonly ListState[]):"clear"|"loading"|"unread";
export function listState(value:unknown):ListState;
export const UNREAD_ALERTS:Readonly<{en:string;fr:string}>;
