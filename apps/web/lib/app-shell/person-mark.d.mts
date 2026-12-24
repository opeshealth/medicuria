// A keyed mark that tells whether two sign-ins are the same person without storing who it is.
// Types only: the code and the reasons are in person-mark.mjs; a change there is made here too.
export function personMark(secret:unknown,subject:unknown):string|null;
