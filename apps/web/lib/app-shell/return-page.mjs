/**
 * Back to the same page after a sign-in that ran out. Two HttpOnly cookies, never readable by a page: the address (no search words, so no
 * patient text) and a keyed mark of the last person who signed in here. The address is used only when the same person signs in again.
 * It grants nothing: every page checks the new session itself. A sign-out removes both. Used by proxy.ts, so only Web standards here.
 */
export const RETURN_PAGE_COOKIE="__Host-medicuria_return_page",LAST_PERSON_COOKIE="__Host-medicuria_last_person";
/** Lifetimes of the two cookies: one hour to come back; the mark outlives the longest sign-in a hospital can set (24 hours). */
export const RETURN_PAGE_SECONDS=3600,LAST_PERSON_SECONDS=90_000;
const STAFF=/^\/(workforce|platform|documents|hospital-documents|ui)(\/[A-Za-z0-9_-]+)*\/?$/;

/** The address to remember, or null. Of the search part only the name of a desk (a page of a workspace) is kept. */
export function returnAddress(pathname,search){
 if(typeof pathname!=="string"||pathname.length>300||!STAFF.test(pathname))return null;
 const desk=search?.get?.("desk");
 return pathname+(typeof desk==="string"&&/^[a-z][a-z0-9-]{0,39}$/.test(desk)?"?desk="+desk:"");
}
/** A cookie value is checked again as if it came from anybody. */
export function returnFor(address,lastPerson,person){
 if(!person||lastPerson!==person||typeof address!=="string")return null;
 const [path,query]=address.split("?");
 return returnAddress(path,new URLSearchParams(query??""))===address?address:null;
}
/** Removes both: the person signed out on purpose. */
export function clearReturnPage(response,expired){
 response.cookies.set(RETURN_PAGE_COOKIE,"",expired);
 response.cookies.set(LAST_PERSON_COOKIE,"",expired);
}
