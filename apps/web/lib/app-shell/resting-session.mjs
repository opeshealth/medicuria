/**
 * A sign-in that rests: the phone or the computer slept, or the browser was closed, so nothing renewed the short session token. Its last copy waits in a
 * cookie that only the sign-in addresses receive; no page and no proxy can read data with it. When the person comes back it is handed to the issuer,
 * which checks the account again and gives a new short token only within the hospital's own idle time (m33.screenLock.idleMinutes) and its longest
 * sign-in. A locked screen and a sign-out leave no copy, so it is never a way around the PIN.
 */
import {sameSession,sessionId} from "../session-renewal.mjs";

export const RESTING_SESSION="__Secure-medicuria_resting";
export const RESTING_PATH="/api/operations/auth",RESUME_ROUTE=RESTING_PATH+"/resume";
/** The cookie ends with the hospital's longest sign-in, 12 hours while the token does not say it. Only the issuer decides how long a rest may be. */
const LONGEST_SECONDS=43_200;
export const restSeconds=(claims,now=Date.now())=>Number.isSafeInteger(claims?.session_end)?Math.max(1,claims.session_end-Math.floor(now/1000)):LONGEST_SECONDS;
/** options: opsCookieOptions, which knows how this installation sets cookies. */
export function keepResting(response,token,claims,options){
 response.cookies.set(RESTING_SESSION,token,options({path:RESTING_PATH,sameSite:"strict",maxAge:restSeconds(claims)}));
}
export function clearResting(response,options){
 response.cookies.set(RESTING_SESSION,"",options({path:RESTING_PATH,sameSite:"strict",maxAge:0}));
}
/** What a token says, unchecked: only to ask about it and to compare it with the checked answer, never to open anything. */
export function unchecked(token){
 try{const claims=JSON.parse(Buffer.from(String(token).split(".")[1]??"","base64url").toString("utf8"));return typeof claims?.sub==="string"&&sessionId(claims)?claims:null;}catch{return null;}
}
/**
 * The next short token of a resting sign-in. refused: whether the session was signed out or locked meanwhile; renew: asks the issuer; verify: the checked
 * claims of the new token. ended: sign in again; waiting: no answer now, nothing changes.
 * @returns {Promise<{state:"renewed",token:string,claims:any}|{state:"ended"}|{state:"waiting"}>}
 */
export async function resume(token,{refused,renew,verify}){
 const before=token?unchecked(token):null;
 if(!before)return {state:"ended"};
 if(await refused(token))return {state:"ended"};
 const next=await renew(token).catch(()=>null);
 if(next?.state==="ended")return {state:"ended"};
 const claims=next?.state==="renewed"?await verify(next.token).catch(()=>null):null;
 return claims&&sameSession(before,claims)?{state:"renewed",token:next.token,claims}:{state:"waiting"};
}
/** The page to open after a rest: a staff page of this site, or null. */
export function resumeTarget(value){
 return typeof value==="string"&&value.length<=2000&&/^[/](workforce|platform|documents|hospital-documents|ui)([/?]|$)/.test(value)&&!/[\\\s]|[/][/]/.test(value.split("?")[0])?value:null;
}
