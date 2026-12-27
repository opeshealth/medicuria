/**
 * Mobile gateway: how the Medicuria staff phone app reaches the services the web platform uses.
 *
 * The phone signs in with OIDC PKCE and exchanges its session for a token whose only audience is this gateway (MEDICURIA_MOBILE_GATEWAY_AUDIENCE).
 * For each call the gateway checks that token, then exchanges it at the issuer (RFC 8693, confidential client MEDICURIA_MOBILE_GATEWAY_CLIENT_ID)
 * for a token of the one service named in the path. The issuer decides the claims from the person's own grants, and the service checks permissions,
 * patient and facility scope and its own audit on every call, exactly as for the web platform. The phone token is never forwarded, cookies are
 * neither read nor set, and nothing is cached in the response.
 *
 * Shared phones: an entry the phone kept while there was no network names the person and the hospital that made it
 * (X-Medicuria-Entry-Author, X-Medicuria-Entry-Scope "cell/facility"). It is refused when the token is someone else's, so it can never be
 * recorded under the next person's name.
 *
 * Path: /api/mobile/v1/<service>/<rest>  ->  <service origin>/api/v1/<rest>
 */
import {readBoundedBytes} from "./bounded-bytes.mjs";
import {censusMethod} from "./statistics/census-method.mjs";
import {memberRead} from "./service-token-exchange.mjs";
const ORIGIN_ENV=Object.freeze({
 clinical:"MEDICURIA_CLINICAL_API_ORIGIN",operations:"MEDICURIA_OPS_API_ORIGIN",pharmacy:"MEDICURIA_PHARMACY_API_ORIGIN",insurance:"MEDICURIA_INSURANCE_API_ORIGIN",
 hr:"MEDICURIA_HR_API_ORIGIN",content:"MEDICURIA_CONTENT_API_ORIGIN",analytics:"MEDICURIA_ANALYTICS_API_ORIGIN",audit:"MEDICURIA_AUDIT_API_ORIGIN",
 privacy:"MEDICURIA_PRIVACY_API_ORIGIN",reliability:"MEDICURIA_RELIABILITY_API_ORIGIN",scheduling:"MEDICURIA_SCHEDULING_API_ORIGIN",
 nutrition:"MEDICURIA_NUTRITION_API_ORIGIN",programmes:"MEDICURIA_PROGRAMMES_API_ORIGIN",referrals:"MEDICURIA_REFERRAL_API_ORIGIN",specialty:"MEDICURIA_SPECIALTY_API_ORIGIN",
 // Drawing 20 staff phone: family-access requests (m18) on the patient portal service; the service checks m18 permissions itself.
 portal:"MEDICURIA_PORTAL_API_ORIGIN"
});
export const GATEWAY_SERVICES=Object.freeze(Object.keys(ORIGIN_ENV));
const REQUEST_HEADERS=["accept","accept-language","content-type","idempotency-key","if-match","if-none-match"];
const RESPONSE_HEADERS=["content-type","etag","location","retry-after","content-language","content-disposition"];
const MAX_BODY=1_048_576;
const bearerShape=/^Bearer ([A-Za-z0-9_.~-]{16,16000})$/;
const segmentShape=/^[A-Za-z0-9_.:@~!$&'()*+,;=-]{1,200}$/;
const json=(status,error)=>new Response(JSON.stringify({error}),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});

/** Null when the entry carries no author, or when the author and the hospital are those of the token; otherwise the refusal code. */
function entryRefusal(headers,claims){
 const author=headers.get("x-medicuria-entry-author"),scope=headers.get("x-medicuria-entry-scope");
 if(author!==null&&author.toLowerCase()!==String(claims.sub??"").toLowerCase())return "entry_author_mismatch";
 if(scope!==null&&scope.toLowerCase()!==`${claims.medicuria_cell??""}/${claims.medicuria_facility??""}`.toLowerCase())return "entry_scope_mismatch";
 return null;
}

/** A dose the phone sends says so: the app in use cannot write the batch, expiry or place, and the service then keeps the dose with a mark instead of refusing it (V1572). A body that is not JSON goes on as it came. */
function fromPhone(bytes){
 try{
  const v=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  return v&&typeof v==="object"&&!Array.isArray(v)?new TextEncoder().encode(JSON.stringify({...v,enteredOn:"PHONE"})):bytes;
 }catch{return bytes;}
}

/**
 * verify(token) -> claims or null (signature, issuer, gateway audience, expiry).
 * exchange(token, service, member) -> {ok:true, token} | {ok:false, status, error}. member: a read that needs no right (memberRead).
 * switchedOff() -> ids of the modules the hospital switched off. The phone is told with every answer to a signed-in person, so it stops offering their pages.
 */
export function createMobileGateway({env=process.env,verify,exchange,fetcher=fetch,switchedOff}){
 const tell=async response=>{
  const off=await Promise.resolve(switchedOff?.()).catch(()=>null);
  if(Array.isArray(off))response.headers.set("X-Medicuria-Modules-Off",off.join(",")||"none");
  return response;
 };
 return async function handle(request,segments){
  const match=bearerShape.exec(request.headers.get("authorization")??"");
  if(!match)return json(401,"identity_denied");
  const [service,...rest]=Array.isArray(segments)?segments:[];
  if(!Object.hasOwn(ORIGIN_ENV,service??""))return json(404,"unknown_service");
  if(rest.length===0||rest.some(s=>!segmentShape.test(s)||s==="."||s===".."))return json(400,"invalid_path");
  const token=match[1];
  let claims;
  try{claims=await verify(token);}catch{return json(503,"identity_unavailable");}   // keys not read: the phone tries again and stays signed in
  if(!claims)return json(401,"identity_denied");
  const notTheirs=entryRefusal(request.headers,claims);
  if(notTheirs)return json(403,notTheirs);
  const origin=String(env[ORIGIN_ENV[service]]??"").replace(/\/+$/,"");
  if(!/^https?:\/\/[^/?#]+$/.test(origin))return json(503,"service_not_configured");
  let body;
  if(!["GET","HEAD"].includes(request.method)){
   const read=await readBoundedBytes(request,MAX_BODY);
   if(!read.ok)return json(read.status,read.status===413?"body_too_large":"invalid_request");
   body=service==="clinical"&&request.method==="POST"&&rest.join("/")==="clinical/medication-administrations"?fromPhone(read.bytes):read.bytes;
  }
  const bearer=await exchange(token,service,service==="operations"&&memberRead(request.method,rest.slice(1).join("/")));
  if(!bearer?.ok)return tell(json(bearer?.status??503,bearer?.error??"service_token_unavailable"));
  const headers=new Headers();
  for(const h of REQUEST_HEADERS){const v=request.headers.get(h);if(v!==null)headers.set(h,v);}
  headers.set("Authorization",`Bearer ${bearer.token}`);
  // A stock request names the unit from the person's HR department, as on the web (operations proxy). Without an answer from HR the units given by hand still show.
  if(service==="operations"&&request.method==="GET"&&rest.join("/")==="operations/M22/stores/request-units"){
   const hr=await Promise.resolve(exchange(token,"hr")).catch(()=>null);
   if(hr?.ok&&hr.token)headers.set("X-Medicuria-Hr-Token",hr.token);
  }
  // Lists travel as ids=a,b. The phone encodes the comma, and the clinical service reads the query as it arrives. Only the comma is put back:
  // it separates nothing in an address, so no other parameter, path or line can be slipped in. %252C stays what the phone wrote.
  let query=new URL(request.url).search.replace(/%2C/gi,",");
  // The inpatient figures are counted the way the hospital chose, on a phone as on the web; what the phone itself wrote for it is not used.
  if(service==="clinical"&&request.method==="GET"&&rest.join("/")==="clinical/statistics/inpatient"){
   query=query.replace(/([?&])censusMethod=[^&]*/g,"$1");
   const method=await censusMethod({bearer:()=>Promise.resolve(exchange(token,"analytics",true)),origin:env[ORIGIN_ENV.analytics],fetcher});
   query+=(query?"&":"?")+"censusMethod="+method;
   query=query.replace(/\?&+/,"?").replace(/&&+/g,"&");
  }
  let upstream;
  try{
   upstream=await fetcher(`${origin}/api/v1/${rest.join("/")}${query}`,{method:request.method,headers,body,cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(20000)});
  }catch{return json(502,"service_unreachable");}
  const out=new Headers({"Cache-Control":"no-store"});
  for(const h of RESPONSE_HEADERS){const v=upstream.headers.get(h);if(v!==null)out.set(h,v);}
  return tell(new Response(request.method==="HEAD"?null:upstream.body,{status:upstream.status,headers:out}));
 };
}
