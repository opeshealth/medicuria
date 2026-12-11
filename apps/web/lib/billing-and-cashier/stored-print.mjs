/** M19 recorded print copy (receipt, invoice, statement): the HTML the operations service stored for this document, served as an inert page for a sandboxed frame. Same pipeline as the M31 recorded print. */
import {viewHeaders} from "../forms-and-documents/stored-view.mjs";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function refuse(error,status){return Response.json({error},{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});}
const passed=new Set([400,401,403,404,409,503]);
/** The frame URL for a recorded M19 print copy. */
export const printDocumentSrc=documentId=>"/api/operations/billing-and-cashier/print-documents/"+encodeURIComponent(documentId);
/** deps.bearer() gives this person's operations token (or a refusal); deps.apiOrigin is the configured service origin. */
export async function storedPrint(request,{documentId},deps){
 if(!UUID.test(documentId))return refuse("route_denied",404);
 const site=request.headers.get("sec-fetch-site");
 if(site&&site!=="same-origin")return refuse("route_denied",403);
 const bearer=await deps.bearer();
 if(!bearer.ok)return refuse(bearer.error,bearer.status);
 try{
  const upstream=await deps.fetch(new URL("/api/v1/operations/M19/billing/print/documents/"+documentId,deps.apiOrigin),{method:"GET",
   headers:{Authorization:"Bearer "+bearer.token,Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  const raw=await upstream.text();
  if(raw.length>1048576)return refuse("response_too_large",503);
  const data=JSON.parse(raw);
  if(upstream.status!==200)return refuse(typeof data?.error==="string"?data.error:"operations_unavailable",passed.has(upstream.status)?upstream.status:503);
  if(data.documentId!==documentId||typeof data.html!=="string")return refuse("operations_protocol_error",503);
  // no script, no network, no form; the workbench may open the print window (allow-same-origin allow-modals)
  return new Response(data.html,{status:200,headers:viewHeaders("print-releases")});
 }catch{return refuse("operations_unavailable",503);}
}
