/**
 * The one way markup reaches a sheet. The engine writes its markup as text, with every value escaped (print-text.ts); here it is read by the parser into a
 * page that runs nothing, whatever could run or load another page is taken out, and only the finished elements are handed to the sheet. So even a value that
 * an area forgot to escape stays without effect, in the sandboxed frame and in the copy for the browser's own print menu alike.
 */
const RUNS="script,iframe,frame,object,embed,applet,link,meta,base,noscript,template,foreignObject";
/** An address that would run something, once the spaces and control signs a browser ignores are left out. */
const ACTIVE=/^(?:javascript|vbscript|data:(?!image\/))/i;
const ADDRESS=/^(?:href|src|xlink:href|action|formaction|data|poster|background)$/i;

/** Is this attribute kept? Handlers (onclick…), pages inside a page and active addresses are not. */
export const keepsAttribute=(name:string,value:string):boolean=>!/^on/i.test(name)&&!/^(?:srcdoc|srcset|ping)$/i.test(name)&&!(ADDRESS.test(name)&&ACTIVE.test(value.replace(/[\u0000-\u0020\u007f-\u00a0]/g,"")));

/** The elements and words of the markup, cleaned, as parts of the page `d`. */
export function markupNodes(d:Document,html:string):Node[]{
 // The opening tag keeps everything after it in the body, a style of a drawing too.
 const body=new DOMParser().parseFromString("<!doctype html><body>"+html,"text/html").body;
 body.querySelectorAll(RUNS).forEach(x=>x.remove());
 for(const x of body.querySelectorAll("*"))for(const a of [...x.attributes])if(!keepsAttribute(a.name,a.value))x.removeAttribute(a.name);
 return [...body.childNodes].map(n=>d.adoptNode(n));
}
/** The first element of the markup. */
export const markupElement=(d:Document,html:string):HTMLElement=>markupNodes(d,html).find(n=>n.nodeType===1) as HTMLElement;
