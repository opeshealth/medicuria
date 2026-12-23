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
/** How long before the lock the warning is shown. At least 20 seconds are needed (WCAG 2.2.1); it never moves the lock itself, which is the hospital setting. */
export const LOCK_WARNING_MS=60_000;
/** Milliseconds before the lock at which the warning starts: one minute, or half of a very short idle time. */
export function warningLength(idleMs){return Math.min(LOCK_WARNING_MS,idleMs/2);}
/**
 * What a covered page does when the lock went away without an unlock in this browser: the answer of the server says whose session the browser has
 * now. The same person has just signed in again, so their page opens as they left it; another person never sees it (the page is read again);
 * nobody signed in: the cover stays.
 */
export function coverAfter(answer,person){
 if(!answer)return "stay";
 if(answer.state==="ended")return "ended";
 return person&&answer.person===person?"open":"reload";
}
/** What the lock screen does with the route's answer to an unlock. */
export function unlockAnswer(status,body){
 if(status===200&&body?.result==="ok")return "unlocked";
 if(status===403&&body?.signOut===true)return "signOut";
 if(status===403)return "refused";
 return "unavailable";
}

/** Where the last use of the screen is kept for all open tabs: time and one-way tag of the sign-in, nothing else. */
export const LAST_USED_STORE="medicuria.lastUsed";
/** The channel on which one tab tells the others that the screen was locked or unlocked. */
export const LOCK_CHANNEL="medicuria-screen-lock";
/**
 * This tab's one line to the other open tabs. It listens and tells through the same channel object, because a browser gives a message to every
 * channel object but the one that sent it: told through a second one, the tab heard its own sign-out and read the page again while it was
 * already leaving for the sign-in page.
 */
export function joinTabs(hear,Channel=globalThis.BroadcastChannel){
 if(typeof Channel!=="function")return {tell(){},leave(){}};
 const channel=new Channel(LOCK_CHANNEL);
 channel.addEventListener("message",event=>hear(event.data));
 return {tell:message=>channel.postMessage(message),leave:()=>channel.close()};
}
/** What is stored for one use of the screen. */
export function lastUsedEntry(tag,at){return (tag||"none")+":"+at;}
/**
 * Milliseconds left before the idle lock. The clock belongs to one sign-in: a time stored by another sign-in on the same computer is
 * ignored, and so is a time in the future. Use in any tab of the same sign-in counts.
 */
export function idleLeft(now,idleMs,ownLast,stored,tag){
 let last=ownLast;
 if(typeof stored==="string"){
  const cut=stored.lastIndexOf(":"),at=Number(stored.slice(cut+1));
  if(cut>0&&stored.slice(0,cut)===(tag||"none")&&Number.isSafeInteger(at)&&at<=now&&at>last)last=at;
 }
 return Math.max(0,idleMs-(now-last));
}
/**
 * True when a page opens for a sign-in that nobody used for the whole idle time: every page was closed, so no timer ran and nothing locked. It
 * locks at once instead of starting a new clock. Only a time stored by this same sign-in counts, never one of another person.
 */
export function leftUnused(now,idleMs,stored,tag){
 return !!tag&&typeof stored==="string"&&stored.startsWith(tag+":")&&idleLeft(now,idleMs,0,stored,tag)<=0;
}
/**
 * What an open tab does when the lock may have changed in another tab. A tab opens again only for an unlock of the same sign-in; when the
 * lock is gone for any other reason (signed out, someone else signed in) the page is read again, so nobody sees the last person's work.
 */
export function lockChange({marked,locked,message,tag}){
 if(marked)return locked?"none":"lock";
 // Signed out in another tab: this tab of the same sign-in closes too, locked or not.
 if(message?.type==="signedOut"&&message.tag===tag)return "reload";
 if(!locked)return "none";
 return message?.type==="unlocked"&&!!tag&&message.tag===tag?"open":"reload";
}
