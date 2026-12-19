/**
 * Prints one document element only, in a hidden frame (the same approach as the blood bank slips), never the whole workspace (audit W5-08 pattern).
 * The element's markup is copied as it is rendered (React has already escaped every value); scripts are not copied, and the frame is removed after printing.
 */
import {printFrameWithRelease} from "../print/print-release.ts";
const PRINT_CSS=`@page{size:A4;margin:15mm}*{box-sizing:border-box}body{margin:0;font:11pt/1.45 system-ui,"Segoe UI",Arial,sans-serif;color:#111}
header{display:flex;gap:12px;align-items:center;border-bottom:1px solid #444;padding-bottom:8px;margin-bottom:10px}header div{display:flex;flex-direction:column}
h4{font-size:13pt;margin:10px 0;text-transform:uppercase;letter-spacing:.03em}dl{display:grid;grid-template-columns:repeat(2,1fr);gap:4px 16px;margin:0 0 10px}
dl div{display:flex;gap:6px}dt{font-weight:600}dd{margin:0}ul{margin:4px 0 10px 18px;padding:0}code{font-family:ui-monospace,monospace}
footer{margin-top:24px;border-top:1px solid #444;padding-top:8px;display:flex;justify-content:space-between;gap:12px;font-size:9.5pt}`;

export function documentHtml(inner:string,title:string,lang:"en"|"fr"):string{
 const safeTitle=title.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c] as string));
 return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${safeTitle}</title><style>${PRINT_CSS}</style></head><body>${inner}</body></html>`;
}

/** Every print frame the app builds: the page may call print() on it and open the print dialog; scripts never run inside it. */
export const PRINT_FRAME_SANDBOX="allow-same-origin allow-modals";

export function printElement(el:HTMLElement,title:string,lang:"en"|"fr"):void{
 const copy=el.cloneNode(true) as HTMLElement;
 copy.querySelectorAll("script").forEach(n=>n.remove());
 const frame=document.createElement("iframe");
 frame.setAttribute("aria-hidden","true");frame.tabIndex=-1;
 Object.assign(frame.style,{position:"fixed",width:"0",height:"0",border:"0",right:"0",bottom:"0"});
 frame.setAttribute("sandbox",PRINT_FRAME_SANDBOX);
 frame.srcdoc=documentHtml(copy.outerHTML,title,lang);
 frame.onload=()=>{const w=frame.contentWindow;if(!w)return;w.addEventListener("afterprint",()=>frame.remove(),{once:true});void printFrameWithRelease(w,{documentKind:"CONSULTATION_DOCUMENT",documentRef:"",documentTitle:title});setTimeout(()=>frame.remove(),60000);};
 document.body.appendChild(frame);
}
