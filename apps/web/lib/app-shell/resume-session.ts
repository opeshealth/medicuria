/** Asks for the next token of the sign-in that rests in this browser, with the real issuer and sign-in service behind resting-session.mjs. */
import type {NextRequest} from "next/server";
import {opsDiscovery,type OpsConfig} from "../operations-auth";
import {claimsWithKeptKeys} from "../issuer-keys.mjs";
import {renewToken,sessionRefused} from "../session-renewal.mjs";
import {RESTING_SESSION,resume} from "./resting-session.mjs";

export function resumeSession(request:NextRequest,config:OpsConfig){
 return resume(request.cookies.get(RESTING_SESSION)?.value,{
  refused:(token:string)=>sessionRefused(token),
  renew:async(token:string)=>config.clientSecret?renewToken(token,{tokenEndpoint:(await opsDiscovery(config)).token_endpoint,clientId:config.clientId,clientSecret:config.clientSecret}):null,
  verify:(token:string)=>claimsWithKeptKeys(token,{issuer:config.issuer,audience:config.clientId})
 });
}
