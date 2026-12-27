/**
 * Gives a proxy route the token it needs to call one backend service, exchanged from the person's session.
 * Each service gets its own token. The session token itself is never forwarded and no token is sent to the browser.
 */
import {AUDIENCE_ENV,sharedServiceTokenExchanger} from "./service-token-exchange.mjs";
import {opsConfig,opsDiscovery} from "./operations-auth";

export type ServiceName=keyof typeof AUDIENCE_ENV;
export type ServiceBearer={ok:true;token:string}|{ok:false;status:401|403|503;error:string};
const exchange=sharedServiceTokenExchanger();

/**
 * The issuer's discovery document (it names the token endpoint) is configuration, not identity: it is read once and reused for five minutes
 * instead of before every proxied API call. Concurrent callers share one read; a failed read is not kept, so the next call asks again.
 * opsDiscovery still checks that the token endpoint is https on the issuer's own origin every time the document is read.
 */
const DISCOVERY_TTL_MS=300_000;
let discoveryCache:{issuer:string;until:number;value:Promise<{token_endpoint:string}>}|null=null;
export function tokenEndpointFor(config:ReturnType<typeof opsConfig>):Promise<{token_endpoint:string}>{
 const now=Date.now();
 if(discoveryCache&&discoveryCache.issuer===config.issuer&&discoveryCache.until>now)return discoveryCache.value;
 const value=opsDiscovery(config);
 const entry={issuer:config.issuer,until:now+DISCOVERY_TTL_MS,value};
 discoveryCache=entry;
 value.catch(()=>{if(discoveryCache===entry)discoveryCache=null;});
 return value;
}

/**
 * Exchanges the staff session token for this service's token. Never returns the session token itself.
 * member: for the reads that need no right, only membership of the hospital (memberRead).
 */
export async function serviceBearer(sessionToken:string|undefined,service:ServiceName,member=false):Promise<ServiceBearer>{
 if(!sessionToken)return {ok:false,status:401,error:"identity_denied"};
 try{
  const config=opsConfig();
  if(!config.clientSecret)return {ok:false,status:503,error:"service_token_not_configured"};
  const discovery=await tokenEndpointFor(config);
  return await exchange(sessionToken,service,{audiences:process.env,clientId:config.clientId,clientSecret:config.clientSecret,tokenEndpoint:discovery.token_endpoint,maxLoginAgeSeconds:process.env.MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS,member}) as ServiceBearer;
 }catch{return {ok:false,status:503,error:"service_token_unavailable"};}
}
