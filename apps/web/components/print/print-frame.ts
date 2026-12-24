/**
 * A page of its own to print from, inside a hidden frame. A pop-up window (window.open) does nothing when the browser blocks pop-ups, and the
 * print button then looked dead; a frame is never blocked and leaves no window behind.
 */
import {PRINT_FRAME_SANDBOX} from "../consultation/print-document.ts";

let last:HTMLIFrameElement|null=null;
/** An empty document to fill and print, or null outside a browser. width: the page width in px the content is laid out at before printing. */
export function openPrintFrame(title:string,lang:"en"|"fr",width=820):{win:Window;doc:Document}|null{
 if(typeof document==="undefined")return null;
 last?.remove();
 const f=document.createElement("iframe");last=f;
 f.setAttribute("aria-hidden","true");f.tabIndex=-1;f.title=title;f.setAttribute("sandbox",PRINT_FRAME_SANDBOX);
 // Laid out at its real width, off the screen, so the length of a roll can be measured. It stays until the next print (the print window reads it).
 f.style.cssText="position:fixed;left:-10000px;top:0;border:0;height:900px;width:"+width+"px";
 document.body.appendChild(f);
 const win=f.contentWindow,doc=f.contentDocument;
 if(!win||!doc)return null;
 doc.title=title;doc.documentElement.lang=lang;
 return {win,doc};
}
/**
 * Prints a frame, then gives the keyboard back to the page. Printing needs the focus inside the frame; left there, the page no longer hears
 * a key, so Escape did not close the print preview and Tab moved inside a sheet nobody sees.
 */
export function printAndReturn(win:Window){
 const own=typeof document!=="undefined"&&win!==window,before=own?document.activeElement as HTMLElement|null:null;
 win.focus();win.print();
 if(!own)return;
 const frame=win.frameElement as HTMLElement|null;
 if(!frame)return;   // a window of its own keeps its focus
 frame.blur();window.focus();
 if(before&&before!==frame&&before.isConnected)before.focus({preventScroll:true});
}
