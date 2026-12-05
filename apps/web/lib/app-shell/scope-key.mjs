import {createHash} from "node:crypto";
/** Server-only UI invalidation token. Never a permission or a bearer credential. */
export function workspaceScopeKey(verifiedSession, serviceScopes) {
 if(typeof verifiedSession!=="string"||!verifiedSession)return null;
 return createHash("sha256").update("medicuria-workspace-v1\0").update(verifiedSession)
  .update("\0").update(JSON.stringify(serviceScopes)).digest("hex");
}
