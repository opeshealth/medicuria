"use client";
/**
 * How many days before its last day a medicine "expires soon", for the pharmacy's home, its pages and its papers. 90 days, as the pharmacy always had,
 * until the hospital approves another number in the pharmacy's own setting MEDICINE_EXPIRY_WARNING_DAYS (kind DISPENSING, m13.stock.expiryWarningDays).
 * A job that may not read the setting, a failed read or a service that does not know it yet: 90, so the warning never vanishes. The stores keep their
 * own number (M22 expiry_warning_days). Expired stock is never affected.
 */
import {useSyncExternalStore} from "react";

const API="/api/pharmacy/proxy/config/DISPENSING",KEY="MEDICINE_EXPIRY_WARNING_DAYS";
export const STANDARD_WARNING_DAYS=90;
let days=STANDARD_WARNING_DAYS,asked:Promise<number>|null=null;
const listeners=new Set<()=>void>();
const tell=()=>listeners.forEach(f=>f());

/** The days of the approved version; 90 when there is none. */
export function parseWarningDays(rows:unknown):number{
 const row=Array.isArray(rows)?(rows as {configKey?:unknown;status?:unknown;body?:{days?:unknown}|null}[]).find(x=>x?.configKey===KEY&&x.status==="ACTIVE"):null,n=row?.body?.days;
 return typeof n==="number"&&Number.isInteger(n)&&n>=1&&n<=730?n:STANDARD_WARNING_DAYS;
}
/** One read for everybody who asks. A refusal stands for the session; a failure is asked again by the next page that needs it. */
export function readExpiryWarningDays():Promise<number>{
 if(asked)return asked;
 const mine:Promise<number>=fetch(API,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store"}).then(async r=>{
  const body:unknown=r.ok?await r.json().catch(()=>null):null;
  if(asked!==mine)return parseWarningDays(body);
  if(!Array.isArray(body)){if(r.status!==403&&r.status!==404)asked=null;return days;}
  const n=parseWarningDays(body);
  if(n!==days){days=n;tell();}
  return n;
 }).catch(()=>{if(asked===mine)asked=null;return days;});
 return asked=mine;
}
export const expiryWarningDays=():number=>days;
function subscribe(f:()=>void){listeners.add(f);void readExpiryWarningDays();return()=>{listeners.delete(f);};}
export const useExpiryWarningDays=():number=>useSyncExternalStore(subscribe,expiryWarningDays,()=>STANDARD_WARNING_DAYS);
// Another person signs in on this computer: read again with their rights.
if(typeof window!=="undefined"&&typeof window.addEventListener==="function")window.addEventListener("medicuria:session-reset",()=>{days=STANDARD_WARNING_DAYS;asked=null;tell();});
