/**
 * A style file whose download was cut (weak Wi-Fi, or a web server that is being replaced) leaves the page as plain unstyled text. It is asked for
 * again, several times and more slowly each time (about 15 seconds in all).
 * The watch travels inside the page itself (STYLE_WATCH_SCRIPT): it must not wait for the page's script files, which come over the same weak link.
 */
export const STYLE_TRIES=6;
/** The address to ask next, or null when the tries are used up. The mark makes the browser fetch it anew instead of repeating the failed answer. */
export function nextStyleAddress(href,origin){
 const url=new URL(href,origin);if(url.origin!==origin)return null;
 const tried=Number(url.searchParams.get("again")??0);if(!(tried<STYLE_TRIES))return null;
 url.searchParams.set("again",String(tried+1));return url.pathname+url.search;
}
/** Watches the document. Returns the function that stops it. It also catches the files that come later, while the page is used. */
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
/**
 * The same watch as plain text, written into the page as its first script (components/app-shell/StyleRecovery). The browser runs it only once the
 * style files of the page head have answered, so a head file without rules has failed and is asked for at once. It is written out by hand, not taken
 * from the function above, because a build renames the code of functions. The mark on a link (data-style-asked) keeps the two from asking twice.
 */
export const STYLE_WATCH_SCRIPT=`(function(d,w){
var o=w.location.origin;
function again(l){if(l.dataset.styleAsked)return;var u=new URL(l.href,o);if(u.origin!==o)return;var n=Number(u.searchParams.get("again")||0);if(!(n<${STYLE_TRIES}))return;
l.dataset.styleAsked="1";u.searchParams.set("again",String(n+1));w.setTimeout(function(){var c=d.createElement("link");c.rel="stylesheet";c.href=u.pathname+u.search;l.after(c);},(n+1)*700);}
d.addEventListener("error",function(e){var t=e.target;if(t&&t.tagName==="LINK"&&/(^|\\s)stylesheet(\\s|$)/i.test(t.rel||""))again(t);},true);
d.querySelectorAll('head link[rel~="stylesheet"]').forEach(function(l){if(!l.sheet)again(l);});
})(document,window);`;
