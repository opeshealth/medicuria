// Remembers which check-in point was scanned while the person signs in.
// Types only: the code and the reasons are in return.mjs; a change there is made here too.
export const CHECKIN_RETURN_COOKIE:string;
export function pointToken(value:unknown):string|null;
export function checkInPath(value:unknown):string|null;
