import type {NextResponse} from "next/server";
import {opsCookieOptions} from "../operations-auth";
import {LOCKED_MARKER,SCREEN_LOCK_ROUTE} from "../../components/app-shell/screen-lock.mjs";

/** The session held while the screen is locked. The browser sends it to the lock address only. */
export const HELD_SESSION="__Secure-medicuria_screen_lock";
/** Removes the lock and the held session: after an unlock, a sign-out and every new sign-in. */
export function clearScreenLock(response:NextResponse){
 response.cookies.set(HELD_SESSION,"",opsCookieOptions({path:SCREEN_LOCK_ROUTE,maxAge:0}));
 response.cookies.set(LOCKED_MARKER,"",{...opsCookieOptions({maxAge:0}),httpOnly:false});
}
