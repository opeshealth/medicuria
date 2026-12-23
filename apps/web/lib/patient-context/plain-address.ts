/**
 * Plain addresses for staff pages (owner request 2026-12-23): the address bar never shows the long internal number of a record.
 * This is the address side of the shared hand-over in active-patient.ts. A page is still opened with its record (a link, a message of the bell,
 * an older address), but what the browser writes in the address bar is the page alone; the full address is kept in that one history entry.
 *
 * Why the history entry and not storage: it belongs to one tab and to one step of Back and Forward, so two tabs never disturb each other and
 * Back can only bring back the record that was open at that step. It grants nothing: every page reads its record again through its own service,
 * which checks the person. A plain address typed or opened without its entry shows the list.
 *
 * instrumentation-client.ts installs it before the router starts, so the router and useSearchParams() keep working with the full address.
 * The address of an open record is never the address of its list: it ends in "?open=record" or "/record". A browser treats the address it already
 * shows as a refresh and keeps the history entry, so with one address for both, asking for the list would open the last person's record again.
 *
 * Code that reads the address itself uses fullAddress() instead of window.location.
 */
const NUMBER=/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/** The staff pages: /workforce/... and the desks of the home page (/workforce?desk=...). */
const STAFF=/^\/workforce[/?]/;
const OPEN="open",OPENED="record";
const ENTRY="__medicuriaRecord";
/** Record pages whose parent address is no page, or only leads on to a list: they have a small page of their own, which survives a refresh. */
export const RECORD_ADDRESS_PAGES:readonly string[]=Object.freeze([
 "/workforce/laboratory/orders","/workforce/radiology/requests","/workforce/prescriptions/orders","/workforce/prescriptions/medicines",
 "/workforce/referrals/records","/workforce/mortuary/cases","/workforce/billing/invoices","/workforce/billing/payments"
]);

/** What the address bar shows for an address (path and query, no "#"), and the full address when something was left out. */
export function splitAddress(address:string):{shown:string;kept:string|null}{
 if(!STAFF.test(address)||!NUMBER.test(decoded(address)))return {shown:address,kept:null};
 const at=address.indexOf("?"),path=at<0?address:address.slice(0,at),query=at<0?"":address.slice(at+1);
 const parts=path.split("/"),first=parts.findIndex(part=>NUMBER.test(decoded(part)));
 if(first>0){
  const base=parts.slice(0,first).join("/");
  return {shown:base+(RECORD_ADDRESS_PAGES.includes(base)?"/record":"?"+OPEN+"="+OPENED),kept:address};
 }
 const rest=new URLSearchParams(query);
 for(const [key,value] of [...rest])if(NUMBER.test(value))rest.delete(key);
 rest.set(OPEN,OPENED);
 return {shown:path+"?"+rest,kept:address};
}
function decoded(text:string):string{try{return decodeURIComponent(text);}catch{return text;}}

/** The full address kept with a history entry, only when it belongs to the address shown. */
function keptFor(state:unknown,shown:string):string|null{
 const kept=(state as Record<string,unknown>|null|undefined)?.[ENTRY];
 if(typeof kept!=="string")return null;
 const split=splitAddress(kept);
 return split.kept&&split.shown===shown?kept:null;
}

/** The address of this page with its record. Without a kept record it is the browser's own address. Browser only. */
export function fullAddress():URL|Location{
 const at=window.location;
 const kept=keptFor(window.history?.state,at.pathname+at.search);
 return kept?new URL(kept+at.hash,at.origin):at;
}
/**
 * Whether this very page is on screen because the person refreshed it. Only then may a screen bring back the record it keeps for its tab: an address
 * that was typed or shared, or a menu item, never opens somebody's record.
 */
export function pageRefreshed():boolean{
 const entry=typeof performance==="undefined"?undefined:performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming|undefined;
 if(entry?.type!=="reload"||refreshUsed)return false;
 refreshUsed=true;   // later steps inside the app belong to the same page load and are no refresh
 try{return new URL(entry.name).pathname===window.location.pathname;}catch{return false;}
}
let refreshUsed=false;
/** Where a link leads, read from the full address: "#part" stays on the open record. */
export function linkAddress(anchor:HTMLAnchorElement):URL{
 const raw=typeof anchor.getAttribute==="function"?anchor.getAttribute("href"):null;
 return new URL(raw??anchor.href,fullAddress().href);
}

type Write=(data:unknown,unused:string,url?:string|URL|null)=>void;
const installed=new WeakSet<History>();
/** Installed once per page load, before the router. */
export function installPlainAddress(win:Window&typeof globalThis=window):void{
 const {history,location}=win;
 if(installed.has(history))return;
 installed.add(history);
 // A refresh, or Back from another site: the server saw the plain address. The full one is asked for, in the same history entry.
 const kept=keptFor(history.state,location.pathname+location.search);
 if(kept){
  // This page is about to be replaced. It must do nothing any more: a sign-in renewal cut off half-way, or a write to this entry, would do harm.
  win.fetch=()=>new Promise<Response>(()=>{});
  history.pushState=history.replaceState=()=>{};
  location.replace(kept+location.hash);
  return;
 }

 const push=history.pushState.bind(history) as Write,replace=history.replaceState.bind(history) as Write;
 const here=()=>location.pathname+location.search;
 /** The entry open now, for a "#part" link: the browser makes a new entry for it without any state. */
 let open:{shown:string;kept:string|null;state:unknown}={shown:here(),kept:null,state:history.state};
 const bare=(data:unknown)=>{
  if(!data||typeof data!=="object"||!(ENTRY in data))return data;
  const {[ENTRY]:_left,...rest}=data as Record<string,unknown>;return rest;
 };
 const write=(native:Write,data:unknown,unused:string,url?:string|URL|null)=>{
  const now=keptFor(history.state,here());
  // No address given: the entry keeps the one it has.
  if(url===undefined||url===null){native(now?{...(data as object|null),[ENTRY]:now}:data,unused);return;}
  let to:URL;
  try{to=new URL(String(url),location.href);}catch{native(data,unused,url);return;}
  if(to.origin!==location.origin){native(data,unused,url);return;}
  const {shown,kept:next}=splitAddress(to.pathname+to.search);
  // The same record again is the same step, as for any address; the router compares with the address bar and cannot see it.
  const how=native===push&&next&&next===now?replace:native;
  const state=next?{...(data as object|null),[ENTRY]:next}:bare(data);
  how(state,unused,next?shown+to.hash:url);
  open={shown,kept:next,state};
 };
 history.pushState=(data:unknown,unused:string,url?:string|URL|null)=>write(push,data,unused,url);
 history.replaceState=(data:unknown,unused:string,url?:string|URL|null)=>write(replace,data,unused,url);

 /** Before the router reads the address of the entry it goes back to, that entry shows its full address for a moment. The router then writes the plain one. */
 const reveal=()=>{
  const shown=here();
  if(!history.state&&location.hash&&open.kept&&open.shown===shown){replace(open.state,"");return;}
  const full=keptFor(history.state,shown);
  open={shown,kept:full,state:history.state};
  if(!full)return;
  replace(history.state,"",full+location.hash);
  win.setTimeout(()=>{const split=splitAddress(here());if(split.kept)replace({...(history.state as object|null),[ENTRY]:split.kept},"",split.shown+location.hash);},1500);
 };
 win.addEventListener("popstate",reveal,true);
 win.addEventListener("pageshow",event=>{if((event as PageTransitionEvent).persisted)reveal();},true);
}
