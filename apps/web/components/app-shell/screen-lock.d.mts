export const SCREEN_LOCK_ROUTE:string;
export const LOCKED_MARKER:string;
export const LOCK_NAME_STORE:string;
export const ACTIVITY_EVENTS:string[];
export function lockMarkerPresent(cookie:unknown):boolean;
export function idleDelay(minutes:unknown):number|null;
export function unlockAnswer(status:number,body:unknown):"unlocked"|"signOut"|"refused"|"unavailable";
