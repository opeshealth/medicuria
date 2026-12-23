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
 * Code that reads the address itself uses fullAddress() instead of window.location.
 */
const NUMBER=/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/** The staff pages: /workforce/... and the desks of the home page (/workforce?desk=...). */
const STAFF=/^\/workforce[/?]/;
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
  return {shown:RECORD_ADDRESS_PAGES.includes(base)?base+"/record":base,kept:address};
 }
 const rest=new URLSearchParams(query);
 for(const [key,value] of [...rest])if(NUMBER.test(value))rest.delete(key);
 return {shown:path+(rest.size?"?"+rest:""),kept:address};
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
/** Where a link leads, read from the full address: "#part" stays on the open record. */
export function linkAddress(anchor:HTMLAnchorElement):URL{
 const raw=typeof anchor.getAttribute==="function"?anchor.getAttribute("href"):null;
 return new URL(raw??anchor.href,fullAddress().href);
}

/** A click that opens a page without a record, told by the router before it writes the address. */
let opening:string|null=null;
/** Called by instrumentation-client.ts when the router starts a move. */
export function routerMove(url:string,type:string):void{
 opening=null;
 if(type!=="push"||typeof window==="undefined")return;
 try{const to=new URL(url,window.location.href);if(to.origin===window.location.origin)opening=to.pathname+to.search;}catch{/* not an address */}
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
 if(kept)location.replace(kept+location.hash);

 const push=history.pushState.bind(history) as Write,replace=history.replaceState.bind(history) as Write;
 const here=()=>location.pathname+location.search;
 /** The entry open now, for a "#part" link: the browser makes a new entry for it without any state. */
 let open:{shown:string;kept:string|null;state:unknown}={shown:here(),kept,state:history.state};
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
  let how=native;
  // The router compares with the address bar to tell a new page from the same one; the bar no longer tells a record from its list.
  if(native===push&&next&&next===now)how=replace;
  else if(native===replace&&!next&&now&&opening===shown&&shown===here())how=push;
  if(opening===(next??shown))opening=null;
  const state=next?{...(data as object|null),[ENTRY]:next}:bare(data);
  how(state,unused,next?shown+to.hash:url);
  open={shown,kept:next,state};
 };
 history.pushState=(data:unknown,unused:string,url?:string|URL|null)=>write(push,data,unused,url);
 history.replaceState=(data:unknown,unused:string,url?:string|URL|null)=>write(replace,data,unused,url);

 /** Before the router reads the address of the entry it goes back to, that entry shows its full address for a moment. The router then writes the plain one. */
 const reveal=()=>{
  opening=null;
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
