// What a refused read means on the reception pages.
// Types only: the code and the reasons are in reception-read.mjs; a change there is made here too.
export function deskReadPhase(status:number,code:string):{phase:"denied";signedOut:boolean}|{phase:"failed"|"unlinked"};
