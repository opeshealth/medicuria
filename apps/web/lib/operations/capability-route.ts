/**
 * Tells a screen which of its buttons to show, from the permissions in the person's checked service token.
 * Used by the capabilities routes of nutrition, HR and operations. It grants nothing: each service checks every command itself.
 */
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsConfig} from "../operations-auth";
import {serviceBearer} from "../service-token";
import {AUDIENCE_ENV} from "../service-token-exchange.mjs";
import {fetchIssuerJwks} from "../verified-oidc-session.mjs";
import {verifiedClaims} from "../app-shell/verified-claims.mjs";
import {answerFor,askedPermissions} from "./capabilities.mjs";

type Service="nutrition"|"hr"|"operations";
const headers={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"};
const send=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});

/**
 * GET handler shared by the nutrition, HR and operations capability routes. It answers only for the permission names the screen
 * asks about, from the signature-checked service token. Unknown (no identity, issuer unreachable, no permission list) is
 * `{granted:null}`: the screen then leaves the decision to the service, which checks every command anyway.
 */
export async function capabilityAnswer(request:NextRequest,service:Service){
 const asked=askedPermissions(request.nextUrl.searchParams,service);
 if(!asked)return send({error:"invalid_request"},400);
 let issuer:string;
 try{issuer=opsConfig().issuer;}catch{return send({granted:null});}
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,service);
 // Every right of the person here belongs to switched-off modules: none of the buttons is offered.
 if(!exchange.ok&&exchange.error==="module_not_authorized")return send({granted:[]});
 if(!exchange.ok)return exchange.status===401?send({error:"identity_denied"},401):send({granted:null});
 const audience=process.env[AUDIENCE_ENV[service]]||"";
 try{
  const jwks=await fetchIssuerJwks(issuer);
  return send(answerFor(verifiedClaims(exchange.token,{issuer,audience,jwks}),asked));
 }catch{return send({granted:null});}
}
