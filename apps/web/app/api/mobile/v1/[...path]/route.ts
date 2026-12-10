import {createMobileGateway} from "../../../../../lib/mobile-gateway.mjs";
import {createServiceTokenExchanger} from "../../../../../lib/service-token-exchange.mjs";
import {opsConfig} from "../../../../../lib/operations-auth";
import {tokenEndpointFor} from "../../../../../lib/service-token";
import {fetchIssuerJwks} from "../../../../../lib/verified-oidc-session.mjs";
import {verifiedClaims} from "../../../../../lib/app-shell/verified-claims.mjs";

/**
 * The staff phone app's single entry to the services (lib/mobile-gateway.mjs explains the design). Bearer only: no cookie, so no CSRF surface.
 * Turned off unless MEDICURIA_MOBILE_GATEWAY_AUDIENCE, _CLIENT_ID and _CLIENT_SECRET are all set.
 */
export const dynamic="force-dynamic";
const exchanger=createServiceTokenExchanger();
const gateway=createMobileGateway({
 verify:async (token:string)=>{
  const audience=process.env.MEDICURIA_MOBILE_GATEWAY_AUDIENCE;
  if(!audience)return null;
  const {issuer}=opsConfig();
  return verifiedClaims(token,{issuer,audience,jwks:await fetchIssuerJwks(issuer)});
 },
 exchange:async(token:string,service:string)=>{
  const clientId=process.env.MEDICURIA_MOBILE_GATEWAY_CLIENT_ID,clientSecret=process.env.MEDICURIA_MOBILE_GATEWAY_CLIENT_SECRET;
  if(!clientId||!clientSecret)return {ok:false,status:503,error:"mobile_gateway_not_configured"};
  try{
   const config=opsConfig();
   const {token_endpoint}=await tokenEndpointFor(config);
   return await exchanger(token,service,{audiences:process.env,clientId,clientSecret,tokenEndpoint:token_endpoint,maxLoginAgeSeconds:process.env.MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS});
  }catch{return {ok:false,status:503,error:"service_token_unavailable"};}
 }
});
type Ctx={params:Promise<{path:string[]}>};
const run=async(request:Request,{params}:Ctx)=>gateway(request,(await params).path);
export const GET=run,POST=run,PUT=run,PATCH=run,DELETE=run;
