import {csrfHeader} from "../clinical-bff.ts";
/**
 * Doctor order search: POST /api/beds/search/orders, with the typed words in the body, like the patient search, reaches clinical-core GET /api/v1/clinical/orders/search (OrderSearchHttpHandler), which
 * composes the medication (M08), laboratory (M11) and imaging (M12) reads for the signed-in doctor's own patients. Contract:
 * contracts/openapi/medicuria-clinical-order-search-v1.json. This file only checks the shape and maps it to the Orders list rows; no rule lives here.
 */
export type SearchKind="rx"|"lab"|"img";
export type FoundOrder={key:string;kind:SearchKind;id:string;patientId:string;what:string|null;status:string;at:string|null};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KIND:Record<string,SearchKind>={medication:"rx",lab:"lab",imaging:"img"};
export const ORDER_SEARCH_MIN=2,ORDER_SEARCH_MAX=100;

/** Asks for the orders that match a search text: a function to call, or null when the text is too short to send. */
export function orderSearch(query:string):((signal:AbortSignal)=>Promise<Response>)|null{
 const q=query.trim().slice(0,ORDER_SEARCH_MAX);
 return q.length<ORDER_SEARCH_MIN?null:signal=>fetch("/api/beds/search/orders",{method:"POST",credentials:"same-origin",cache:"no-store",signal,
  headers:{Accept:"application/json","Content-Type":"application/json",...csrfHeader()},body:JSON.stringify({q,limit:200})});
}
/** The search answer as Orders list rows (keys match the list's own rx/lab/img keys), or null when the body is not the contract's shape. */
export function parseOrderSearch(body:unknown):FoundOrder[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.flatMap(raw=>{
  const r=raw as Record<string,unknown>;
  if(!r||typeof r!=="object"||typeof r.kind!=="string"||!KIND[r.kind]||typeof r.orderId!=="string"||typeof r.patientId!=="string"||!UUID.test(r.orderId)||!UUID.test(r.patientId))return [];
  const kind=KIND[r.kind],id=r.orderId.toLowerCase();
  const text=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():null;
  return [{key:kind+id,kind,id,patientId:r.patientId.toLowerCase(),what:text(r.display)??text(r.code),status:text(r.status)??"",at:text(r.orderedAt)}];
 });
}
