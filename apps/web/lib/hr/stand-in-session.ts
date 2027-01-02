/** Server only. The decisions the signed-in person takes for the hospital director today, asked from the sign-in service with the person's own token.
 * It decides which page is shown; every service still checks each step itself. Unanswered means none. */
import {cookies} from "next/headers";
import {resolveAdminIdentity} from "../identity-and-access/screens-http.mjs";
import {OPS_COOKIE,opsConfig} from "../operations-auth";
import {serviceBearer} from "../service-token";
import {signinChannel,signinFault} from "../session-renewal.mjs";
import {decisionsOf,runningFor} from "./stand-in-pages.mjs";

export async function standInDecisions():Promise<string[]>{
 const channel=signinChannel(),audience=process.env.MEDICURIA_OPS_OIDC_AUDIENCE;
 if(!channel||!audience)return [];
 try{
  const own=await serviceBearer((await cookies()).get(OPS_COOKIE.token)?.value,"operations");
  if(!own.ok)return [];
  const me=await resolveAdminIdentity(own.token,{issuer:opsConfig().issuer,audience} as never) as {adminId:string;facility:string};
  const q=new URLSearchParams({actor_ref:me.adminId,facility_id:me.facility});
  const r=await fetch(channel.url+"/internal/workforce/director-stand-ins?"+q.toString(),{headers:{Authorization:"Bearer "+channel.secret,"X-Medicuria-Staff-Token":own.token},
   cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
  return r.ok?decisionsOf(runningFor(await r.json(),me.adminId)):[];
 }catch(e){signinFault("who stands in for the director",e);return [];}
}
