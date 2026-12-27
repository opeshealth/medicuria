"use client";
/**
 * The document preview of the drawings (17 December 2026, block mc-inapp): two views of the same content. "Print preview" is first and shows
 * the paper unchanged in a frame; "On screen" lays the same content out to read in the app (no letterhead, marks or footer). The frame stays
 * mounted while On screen is shown, so Print prints the paper from either view. Nothing is stored or issued here.
 */
import {useEffect,useRef,useState,type ReactNode} from "react";
import {Printer,X} from "lucide-react";
import {InFrontDialog} from "../dashboards/kit";
import {usePrintLetterhead} from "../print/Letterhead";
import type {LetterheadModel} from "../print/letterhead-model";
import {PRINT_FRAME_SANDBOX} from "../consultation/print-document";
import {showTime} from "../../lib/facility-profile";
import {onScreenPaper,paperHtml,screenSections,type PaperSection,type PaperTable} from "./print-html";
import {W,type Lang} from "./support-text";
import css from "./support.module.css";
import {printFrameWithRelease} from "../print/print-release";

/** html: a paper the caller already built (for example a numbered form), or how to build it on the letterhead the preview has read; otherwise the paper is built from the sections or table. */
export type PreviewContent={title:string;sections?:PaperSection[];table?:PaperTable;warning?:string|null;landscape?:boolean;html?:string|((hospital:LetterheadModel)=>string)};

/** The dialog. content null means closed. */
export function DualPreview({content,lang,onClose}:{content:PreviewContent|null;lang:Lang;onClose:()=>void}){
 const w=W[lang],head=usePrintLetterhead(lang,!!content),frame=useRef<HTMLIFrameElement>(null);
 const [view,setView]=useState<"paper"|"screen">("paper");
 const html=content?(typeof content.html==="function"?content.html(head):content.html)??paperHtml({lang,title:content.title,hospital:head,printedAt:showTime(new Date().toISOString(),{zone:true}),sections:content.sections,table:content.table,warning:content.warning,landscape:content.landscape}):"";
 const read=content?screenSections(content):[];
 const close=()=>{setView("paper");onClose();};
 // The paper goes into the frame only after the frame carries its sandbox (set in the markup): the same order as every print frame.
 useEffect(()=>{const f=frame.current;if(f){f.setAttribute("sandbox",PRINT_FRAME_SANDBOX);f.srcdoc=onScreenPaper(html);}},[html,content]);
 return <InFrontDialog open={!!content} onClose={close} title={content?.title??""} icon={Printer} size="wide" lang={lang} initialFocus="close"
  footer={<div className={css.pvActs}>
   <button type="button" className="button-primary" onClick={()=>void printFrameWithRelease(frame.current?.contentWindow,{documentKind:"REGISTER_PRINT",documentRef:"",documentTitle:content?.title??null})}><Printer aria-hidden="true"/>{w.print}</button>
   <button type="button" className="button-secondary" onClick={close}><X aria-hidden="true"/>{w.close}</button></div>}>
  {content&&<div className={css.pv}>
   <div className={css.pvBar} role="group" aria-label={content.title}>
    <button type="button" aria-pressed={view==="paper"} onClick={()=>setView("paper")}>{w.printPreview}</button>
    <button type="button" aria-pressed={view==="screen"} onClick={()=>setView("screen")}>{w.onScreen}</button>
   </div>
   <div className={view==="screen"?css.pvHide:css.pvPaper}><iframe ref={frame} title={content.title} sandbox={PRINT_FRAME_SANDBOX}/></div>
   {view==="screen"&&<article className={css.pvScreen} aria-label={content.title}>
    <h3>{content.title}</h3>
    {content.warning&&<p className={css.pvWarn} role="alert">{content.warning}</p>}
    {read.map((s,i)=><section key={i}><h4>{s.heading}</h4><dl>{s.rows.map(([k,v],j)=><Row key={j} k={k} v={v} missing={w.missing}/>)}</dl></section>)}
   </article>}
  </div>}
 </InFrontDialog>;
}
function Row({k,v,missing}:{k:string;v:string|null|undefined;missing:string}):ReactNode{
 return <><dt>{k}</dt><dd>{v!==null&&v!==undefined&&String(v).trim()!==""?v:<span className={css.pvMissing}>{missing}</span>}</dd></>;
}

/** A button that opens the preview of a document the caller builds when it is pressed. */
export function usePreview(lang:Lang){
 const [content,set]=useState<PreviewContent|null>(null);
 return {open:set,node:<DualPreview content={content} lang={lang} onClose={()=>set(null)}/>};
}
