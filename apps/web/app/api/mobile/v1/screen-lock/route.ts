import {createMobileScreenLock} from "../../../../../lib/mobile-screen-lock.mjs";
import {opsConfig} from "../../../../../lib/operations-auth";
import {fetchIssuerJwks} from "../../../../../lib/verified-oidc-session.mjs";
import {verifiedClaims} from "../../../../../lib/app-shell/verified-claims.mjs";
import {signinChannel} from "../../../../../lib/session-renewal.mjs";

/** GET: the hospital's lock time for the staff phone app (lib/mobile-screen-lock.mjs). Bearer only, like the gateway beside it. */
export const dynamic="force-dynamic";
const handle=createMobileScreenLock({
 verify:async(token:string)=>{
  const audience=process.env.MEDICURIA_MOBILE_GATEWAY_AUDIENCE;
  if(!audience)return null;
  const {issuer}=opsConfig();
  return verifiedClaims(token,{issuer,audience,jwks:await fetchIssuerJwks(issuer)});
 },
 channel:()=>signinChannel()
});
export const GET=(request:Request)=>handle(request);
