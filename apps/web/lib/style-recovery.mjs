/** A style file whose download was cut (weak Wi-Fi) leaves the page without its look until somebody refreshes. It is asked for again, up to three times. */
export const STYLE_TRIES=3;
/** The address to ask next, or null when the tries are used up. The mark makes the browser fetch it anew instead of repeating the failed answer. */
export function nextStyleAddress(href,origin){
 const url=new URL(href,origin);if(url.origin!==origin)return null;
 const tried=Number(url.searchParams.get("again")??0);if(!(tried<STYLE_TRIES))return null;
 url.searchParams.set("again",String(tried+1));return url.pathname+url.search;
}
/** Watches the document. Returns the function that stops it. */
export function watchStyles(doc,win){
 const again=link=>{
  if(link.dataset?.styleAsked)return;
  const next=nextStyleAddress(link.href,win.location.origin);if(!next)return;
  link.dataset.styleAsked="1";
  const tried=Number(new URL(next,win.location.origin).searchParams.get("again"));
  win.setTimeout(()=>{const copy=doc.createElement("link");copy.rel="stylesheet";copy.href=next;link.after(copy);},tried*700);
 };
 const isStyle=node=>node?.tagName==="LINK"&&/(^|\s)stylesheet(\s|$)/i.test(node.rel||"");
 const failed=event=>{if(isStyle(event.target))again(event.target);};
 doc.addEventListener("error",failed,true);
 // Files that failed before this code ran: the page has finished loading and the link still has no rules.
 const sweep=()=>doc.querySelectorAll('link[rel~="stylesheet"]').forEach(link=>{if(!link.sheet)again(link);});
 if(doc.readyState==="complete")sweep();else win.addEventListener("load",sweep,{once:true});
 return()=>{doc.removeEventListener("error",failed,true);win.removeEventListener("load",sweep);};
}
