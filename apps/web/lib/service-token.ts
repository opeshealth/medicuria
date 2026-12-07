import {AUDIENCE_ENV,createServiceTokenExchanger} from "./service-token-exchange.mjs";
import {opsConfig,opsDiscovery} from "./operations-auth";

export type ServiceName=keyof typeof AUDIENCE_ENV;
export type ServiceBearer={ok:true;token:string}|{ok:false;status:401|403|503;error:string};
const exchange=createServiceTokenExchanger();

/** Exchanges the staff session token for this service's token. Never returns the session token itself. */
export async function serviceBearer(sessionToken:string|undefined,service:ServiceName):Promise<ServiceBearer>{
 if(!sessionToken)return {ok:false,status:401,error:"identity_denied"};
 try{
  const config=opsConfig();
  if(!config.clientSecret)return {ok:false,status:503,error:"service_token_not_configured"};
  const discovery=await opsDiscovery(config);
  return await exchange(sessionToken,service,{audiences:process.env,clientId:config.clientId,clientSecret:config.clientSecret,tokenEndpoint:discovery.token_endpoint,maxLoginAgeSeconds:process.env.MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS}) as ServiceBearer;
 }catch{return {ok:false,status:503,error:"service_token_unavailable"};}
}
