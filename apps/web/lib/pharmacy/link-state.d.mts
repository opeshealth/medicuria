// Whether the link that brings the prescriptions works.
// Types only: the code is in link-state.mjs; a change there is made here too.
export type LinkState="working"|"never"|"failed"|"still";
export function linkState(answer:{lateAfterMinutes:number;lastCheckedAt?:string|null;checkError?:string|null},now:number):LinkState;
