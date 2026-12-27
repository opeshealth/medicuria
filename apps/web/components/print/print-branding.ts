"use client";
import {createContext,useContext,useEffect,useSyncExternalStore} from "react";
import {printSettingsKnown,takePrintSettings} from "./print-settings.ts";

/**
 * The hospital's print branding (M31: French name, footer lines), read once for the whole page: every letterhead and, in French, the top bar use the same
 * words. A letterhead asks for it when its paper is opened or a print starts, never before. Hospital values only, nothing about a person.
 */
export type PrintBranding=Record<string,unknown>;
const ADDRESS="/api/operations/proxy/M31/print-branding",NONE:PrintBranding={};
// Software timings, not hospital choices: how long one answer serves the papers of the same page, and the longest a print waits for it.
const KEEP_MS=60_000,WAIT_MS=5000;
let branding=NONE,triedAt=0,reading:Promise<void>|null=null;
const listeners=new Set<()=>void>();
export function subscribePrintBranding(f:()=>void){listeners.add(f);return ()=>{listeners.delete(f);};}
export const currentPrintBranding=():PrintBranding=>branding;
/** What the server read with the page (in French: the top bar shows the French name in the first picture). NONE when it read nothing. */
export const PrintBrandingSeed=createContext<PrintBranding>(NONE);
/** Browser only: the branding the server read for this page counts as the page's read. */
export function adoptPrintBranding(b:PrintBranding){take({branding:b});triedAt=Date.now();}
const isFresh=()=>triedAt>0&&Date.now()-triedAt<KEEP_MS;
/** A refused or failed read keeps the last good answer; the paper then prints with what the hospital profile says. */
function take(body:unknown){
 const b=(body as {branding?:unknown}|null)?.branding;
 branding=b&&typeof b==="object"&&!Array.isArray(b)?b as PrintBranding:NONE;
 listeners.forEach(f=>f());
}
/** An answer of the service: the branding, and beside it how the hospital prints (print-settings.ts). */
function takeAnswer(body:unknown){take(body);takePrintSettings((body as {printing?:unknown}|null)?.printing);}
/** Never rejects. Papers that ask together share one read. A failed read is tried again by the next paper. */
/** `settings`: the hospital's printing choices are needed too; the branding the server put in a French page (adoptPrintBranding) came without them. */
export function readPrintBranding(settings=false):Promise<void>{
 if(isFresh()&&(!settings||printSettingsKnown()))return Promise.resolve();
 return reading??=(async()=>{
  try{
   const r=await fetch(ADDRESS,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(WAIT_MS)});
   if(r.ok){takeAnswer(await r.json());triedAt=Date.now();}
  }catch{/* the paper prints without the French name and footers */}
  finally{reading=null;}
 })();
}
/**
 * For the browser menu's own Print only: it cannot be held back, and what is not on the page when `beforeprint` ends is not on the paper. So this one read
 * is synchronous. Print buttons and Ctrl+P never come here with an unread branding: printWithRelease has read it first.
 */
export function readPrintBrandingNow():void{
 if(isFresh()||typeof XMLHttpRequest==="undefined")return;
 try{
  const x=new XMLHttpRequest();
  x.open("GET",ADDRESS,false);x.setRequestHeader("Accept","application/json");x.send();
  if(x.status===200){takeAnswer(JSON.parse(x.responseText));triedAt=Date.now();}
 }catch{/* as above */}
}
/** The branding for a letterhead or the top bar. `wanted` false: nothing is read for it yet; it still shows what another reader got. */
export function usePrintBranding(wanted=true):PrintBranding{
 useEffect(()=>{if(wanted)void readPrintBranding();},[wanted]);
 const seed=useContext(PrintBrandingSeed),read=useSyncExternalStore(subscribePrintBranding,currentPrintBranding,()=>NONE);
 return read===NONE?seed:read;
}
