/**
 * BFF for maker-checker governed configuration (M07 safety configuration, M09 administration policy). Same refusal order as the module BFFs:
 * module gate, route, origin and CSRF, content type, body shape, session scope, cell, upstream. Scope is never read from the browser.
 * The payload is the hospital's own data: this layer validates only its envelope, and the backend remains authoritative for every rule.
 */
import {admission,validUuid} from "../clinical-cell.mjs";
import {csrfMatches} from "../clinical-csrf.mjs";
const privacy={"Cache-Control":"no-store, private","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'","X-Robots-Tag":"noindex, nofollow","Content-Type":"application/json; charset=utf-8"};
const problem=(status,code)=>new Response(JSON.stringify({status,code}),{status,headers:privacy});
export const MAX_CONFIG_BODY=16384;
const EVIDENCE=/^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,127}$/;
function closed(v,keys){
 if(!v||typeof v!=="object"||Array.isArray(v))return false;
 const k=Object.keys(v);
 return k.length===keys.length&&keys.every(x=>k.includes(x));
}
/** The envelope only; a propose body must carry a JSON object payload, an approve body only a commandId. */
export function parseConfigBody(action,value){
 if(action==="approve")return closed(value,["commandId"])&&validUuid(value.commandId)?value:null;
 if(action!=="propose")return null;
 if(!closed(value,["commandId","evidenceRef","payload"])||!validUuid(value.commandId))return null;
 if(typeof value.evidenceRef!=="string"||!EVIDENCE.test(value.evidenceRef))return null;
 return value.payload&&typeof value.payload==="object"&&!Array.isArray(value.payload)?value:null;
}
/**
 * route: {action:"propose"|"read"|"approve",path:string,capability:string}.
 * options: {authorized(env):boolean,upstream(origin,path,bearer,fetcher,init),env,...admission options}.
 */
export async function handleGovernedConfig(request,route,bodyText,options){
 const {authorized,upstream,...rest}=options;
 const env=options.env??process.env;
 if(!authorized(env))return problem(503,"module_not_authorized");
 const expected=route.action==="read"?"GET":"POST";
 if(request.method!==expected)return problem(405,"method_not_allowed");
 const url=new URL(request.url);
 if(url.search!=="")return problem(400,"invalid_request");
 let body;
 if(expected==="POST"){
  let web;
  try{
   const u=new URL(env.MEDICURIA_WEB_PUBLIC_ORIGIN??url.origin);
   if(u.username||u.password||u.search||u.hash||u.pathname!=="/"||(u.protocol!=="https:"&&!(u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname))))return problem(503,"web_origin_not_configured");
   web=u.origin;
  }catch{return problem(503,"web_origin_not_configured");}
  if(request.headers.get("origin")!==web)return problem(403,"origin_denied");
  if(!csrfMatches(request))return problem(403,"csrf_denied");
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")||""))return problem(415,"unsupported_media_type");
  if(typeof bodyText!=="string"||bodyText.length===0||bodyText.length>MAX_CONFIG_BODY)return problem(400,"invalid_request");
  let parsed;try{parsed=JSON.parse(bodyText);}catch{return problem(400,"invalid_request");}
  body=parseConfigBody(route.action,parsed);
  if(!body)return problem(400,"invalid_request");
 }else if(request.headers.get("content-length")!==null&&request.headers.get("content-length")!=="0")return problem(400,"invalid_request");
 const scope=await admission(request,{...rest,env,capability:route.capability});
 if(scope.error)return scope.error;
 return upstream(scope.origin,route.path,scope.staff.bearer,scope.fetcher,{method:expected,body});
}
const VERSION=/^[1-9][0-9]{0,8}$/;
/** What is in force, waiting or retired: the state only, for the set-up page ("versions" is lower case, so it is never a kind). */
const VERSIONS="versions";
/** Maps /config/versions and /config/<KIND>[/<version>[/approve]] to M07 upstream routes; null is not found. */
export function safetyConfigRoute(segments){
 const [kind,version,tail]=segments;
 if(segments.length===1&&kind===VERSIONS)return {action:"read",path:"/api/v1/clinical/safety-config",capability:"facility:view"};
 if(!/^[A-Z0-9_]{4,40}$/.test(kind??"")||segments.length>3)return null;
 const P="/api/v1/clinical/safety-config/"+kind;
 if(segments.length===1)return {action:"propose",path:P,capability:"safety:config:propose"};
 if(!VERSION.test(version))return null;
 if(segments.length===2)return {action:"read",path:P+"/"+version,capability:"safety:config:approve"};
 return tail==="approve"?{action:"approve",path:P+"/"+version+"/approve",capability:"safety:config:approve"}:null;
}
/** Maps /policies[/<version>[/approve]] to M09 upstream routes; null is not found. */
export function administrationPolicyRoute(segments){
 const [root,version,tail]=segments;
 if(root!=="policies"||segments.length>3)return null;
 const P="/api/v1/clinical/medication-administration-policies";
 if(segments.length===1)return {action:"propose",path:P,capability:"medication:policy:propose"};
 if(segments.length===2&&version===VERSIONS)return {action:"read",path:P,capability:"facility:view"};
 if(!VERSION.test(version))return null;
 if(segments.length===2)return {action:"read",path:P+"/"+version,capability:"medication:policy:approve"};
 return tail==="approve"?{action:"approve",path:P+"/"+version+"/approve",capability:"medication:policy:approve"}:null;
}
