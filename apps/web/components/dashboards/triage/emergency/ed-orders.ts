"use client";
/**
 * Emergency file orders (10-emergency "Orders", "Open orders"): the patient's medication (M08), laboratory (M11) and imaging (M12) orders
 * through the doctor's existing order search (beds proxy order-search?patient=… -> clinical-core GET /api/v1/clinical/orders/search,
 * contracts/openapi/medicuria-clinical-order-search-v1.json). The service keeps it to the caller's care scope; nothing is decided here.
 * New orders and doses are placed on the existing screens (M08-S03, M11-S02, M12-S02, M09-S02), which keep their safety checks,
 * witness rule for controlled drugs and add-only dose records.
 */
import {useEffect,useState} from "react";
import {parseOrderSearch,type FoundOrder} from "../../../../lib/dashboards/order-search";
import {readOrders,type OrdersRead} from "../../../../lib/triage/emergency-record.mjs";

export const ORDER_OPEN_SCREEN={rx:"M08-S05",lab:"M11-S01",img:"M12-S01"} as const;
export const NEW_ORDER_SCREEN={rx:"M08-S03",lab:"M11-S02",img:"M12-S02"} as const;
export const DOSE_SCREEN="M09-S02";
const CLOSED=/^(COMPLETED|DISCONTINUED|CANCELLED|CANCELED|STOPPED|VERIFIED|FINAL|REPORTED|REJECTED|ENTERED_IN_ERROR)$/i;
export const isOpenOrder=(o:FoundOrder)=>!CLOSED.test(o.status);

export function edOrdersUrl(patientId:string):string|null{
 return /^[0-9a-f-]{36}$/i.test(patientId)?"/api/beds/proxy/order-search?"+new URLSearchParams({patient:patientId.toLowerCase(),limit:"50"}).toString():null;
}

/** null while loading; a refusal, an ended session and a failed read are told apart, and so are the kinds the service left out. */
export function useEdOrders(patientId:string|null,tick=0):OrdersRead<FoundOrder>|null{
 const [v,setV]=useState<OrdersRead<FoundOrder>|null>(null);
 useEffect(()=>{const url=patientId?edOrdersUrl(patientId):null;setV(null);if(!url){setV(readOrders(0,null,parseOrderSearch));return;}
  // A read that never answers ends as failed: the papers that list the orders wait for it.
  const ctl=new AbortController(),limit=AbortSignal.any([ctl.signal,AbortSignal.timeout(30000)]);
  void fetch(url,{headers:{Accept:"application/json"},credentials:"same-origin",signal:limit})
   .then(async r=>{const body:unknown=await r.json().catch(()=>null);
    if(!ctl.signal.aborted)setV(readOrders(r.status,body,b=>parseOrderSearch(b)?.filter(o=>o.patientId===patientId!.toLowerCase())??null));})
   .catch(()=>{if(!ctl.signal.aborted)setV(readOrders(0,null,parseOrderSearch));});
  return()=>ctl.abort();},[patientId,tick]);
 return v;
}
