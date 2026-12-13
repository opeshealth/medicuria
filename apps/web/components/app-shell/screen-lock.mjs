/**
 * Screen lock (doctor and nurse drawings, 13 December 2026): names shared by the shell and the same-origin route
 * app/api/operations/auth/screen-lock, and the small pure rules of the idle lock. Grants nothing: the route and the staff sign-in
 * service decide.
 */
/** The same-origin address of the lock: the held session cookie is sent to this path only. */
export const SCREEN_LOCK_ROUTE="/api/operations/auth/screen-lock";
/** Readable marker, so a reload while locked shows the lock screen again. It holds no secret: only "1". */
export const LOCKED_MARKER="medicuria_screen_locked";
/** The signed-in person's name, kept for the lock screen of this tab only (it is shown on the lock screen, never a secret). */
export const LOCK_NAME_STORE="medicuria.lockName";
/** Events that count as using the screen. */
export const ACTIVITY_EVENTS=["pointerdown","keydown","wheel","touchstart"];

/** True when the browser carries the locked marker. */
export function lockMarkerPresent(cookie){
 return typeof cookie==="string"&&cookie.split(";").some(part=>part.trim()===LOCKED_MARKER+"=1");
}
/** Milliseconds of idle time before the screen locks itself, from the hospital setting in minutes; null when the setting is not known. */
export function idleDelay(minutes){
 return Number.isInteger(minutes)&&minutes>=1&&minutes<=120?minutes*60_000:null;
}
/** What the lock screen does with the route's answer to an unlock. */
export function unlockAnswer(status,body){
 if(status===200&&body?.result==="ok")return "unlocked";
 if(status===403&&body?.signOut===true)return "signOut";
 if(status===403)return "refused";
 return "unavailable";
}
