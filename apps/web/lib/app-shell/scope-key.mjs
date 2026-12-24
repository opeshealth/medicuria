import {createHash} from "node:crypto";
// Time stamps of a freshly exchanged token change on every exchange while the person, facility and permissions stay the same.
const VOLATILE=new Set(["iat","exp","nbf","jti","auth_time","medicuria_grant_expires"]);
/** Server-only UI invalidation token. Never a permission or a bearer credential. Stable for as long as the session and its scopes are. */
export function workspaceScopeKey(verifiedSession, serviceScopes) {
 if(typeof verifiedSession!=="string"||!verifiedSession)return null;
 return createHash("sha256").update("medicuria-workspace-v1\0").update(verifiedSession)
  .update("\0").update(JSON.stringify(serviceScopes,(key,value)=>VOLATILE.has(key)?undefined:value)).digest("hex");
}
/** Server-only. A short one-way tag of one sign-in of one person, used only to tell whose remembered role menu a browser holds. */
export function sessionTag(subject, signedInAt) {
 if(typeof subject!=="string"||!subject)return null;
 return createHash("sha256").update("medicuria-sign-in-v1\0").update(subject).update("\0").update(String(signedInAt??"")).digest("hex").slice(0,16);
}
