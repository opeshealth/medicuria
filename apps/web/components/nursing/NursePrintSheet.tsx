"use client";
/**
 * A nurse sheet printed on the universal letterhead (owner's drawing 0-letterhead.html): watermark, letterhead, title, the sheet's own rows,
 * footer. The sheet is kept out of the screen; "print" copies it, with the letterhead styles that travel inside it, into a window of its own,
 * so the page and the shell never print with it. Rows come from the caller's real reads; nothing is invented here.
 */
import {useRef,type ReactNode} from "react";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";

type Lang="en"|"fr";

/** Copies one printable node into a new window and prints it. */
export function printSheet(node:HTMLElement|null,title:string){
 if(!node)return;
 const w=window.open("","_blank","width=820,height=900");
 if(!w)return;
 const d=w.document;
 d.title=title;
 const style=d.createElement("style");
 style.textContent="body{margin:0;color:#000;font-family:Inter,system-ui,sans-serif;font-size:10.5pt;line-height:1.45}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:.25em .45em;text-align:left;vertical-align:top}button{display:none}";
 d.head.appendChild(style);
 const copy=d.importNode(node,true) as HTMLElement;
 copy.hidden=false;
 d.body.appendChild(copy);
 w.focus();w.print();
}

/** sheet(title, rows): the hidden sheet to place once in the page; print(title): prints it. */
export function useNurseSheet(lang:Lang){
 const ref=useRef<HTMLDivElement>(null);
 const model=usePrintLetterhead(lang);
 const sheet=(title:string,children:ReactNode)=><div ref={ref} hidden data-nurse-sheet="">
  <div className="mc-lh-paper">
   <PrintWatermark model={model}/>
   <PrintLetterhead model={model} lang={lang}/>
   <PrintTitle title={title} lang={lang}/>
   {children}
   <PrintFooter model={model} lang={lang} printedAt={new Date().toISOString()}/>
  </div>
 </div>;
 return {sheet,print:(title:string)=>printSheet(ref.current,title)};
}
