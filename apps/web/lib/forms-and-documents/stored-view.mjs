/** Read-only view of a stored M31 document page: the bytes the operations service authorises for this person, as an inert HTML response. */
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const DIGEST=/^[a-f0-9]{64}$/;
// No script, no network, no form. A print keeps allow-same-origin (the workbench opens its print window) and allow-modals only.
const POLICY="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox";
export const VIEWS={renditions:{ref:DIGEST,policy:POLICY},"print-releases":{ref:UUID,policy:POLICY+" allow-same-origin allow-modals"}};
export function viewHeaders(view){return {
 "Content-Type":"text/html; charset=utf-8","Content-Security-Policy":VIEWS[view].policy,"Cache-Control":"no-store, private","Pragma":"no-cache",
 "X-Content-Type-Options":"nosniff","X-Frame-Options":"SAMEORIGIN","Referrer-Policy":"no-referrer","Cross-Origin-Resource-Policy":"same-origin"};}
function refuse(error,status){return Response.json({error},{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});}
const passed=new Set([400,401,403,404,409,503]);
/** deps.bearer() gives this person's operations token (or a refusal); deps.apiOrigin is the configured service origin. */
export async function storedView(request,{itemId,view,ref},deps){
 const rule=Object.hasOwn(VIEWS,view)?VIEWS[view]:null;
 if(!rule||!UUID.test(itemId)||!rule.ref.test(ref))return refuse("route_denied",404);
 // only this application's own frames and fetches; browsers that send no metadata are still held to the session cookie
 const site=request.headers.get("sec-fetch-site");
 if(site&&site!=="same-origin")return refuse("route_denied",403);
 const bearer=await deps.bearer();
 if(!bearer.ok)return refuse(bearer.error,bearer.status);
 try{
  const upstream=await deps.fetch(new URL("/api/v1/operations/M31/documents/"+itemId+"/"+view+"/"+ref,deps.apiOrigin),{method:"GET",
   headers:{Authorization:"Bearer "+bearer.token,Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  const raw=await upstream.text();
  if(raw.length>1048576)return refuse("response_too_large",503);
  const data=JSON.parse(raw);
  if(upstream.status!==200)return refuse(typeof data?.error==="string"?data.error:"operations_unavailable",passed.has(upstream.status)?upstream.status:503);
  if(data.itemId!==itemId||(view==="renditions"?data.contentDigest:data.printId)!==ref||typeof data.html!=="string")return refuse("operations_protocol_error",503);
  return new Response(data.html,{status:200,headers:viewHeaders(view)});
 }catch{return refuse("operations_unavailable",503);}
}
