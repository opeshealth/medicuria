"use client";
/**
 * The printable papers of the drawn record (2-doctor.html <PRT>): the visit summary ("Visit summary — everything that happened") and the
 * statement of account, and the result and prescription previews. Each is a sheet with the hospital letterhead (components/print/Letterhead),
 * a full-width Print button above it, printed through printElement. Only what the services returned is written; an empty part says so.
 */
import {useRef,type ReactNode} from "react";
import {Printer} from "lucide-react";
import d from "../drawing.module.css";
import r from "./record.module.css";
import {PrintLetterhead,PrintTitle,usePrintLetterhead} from "../../print/Letterhead";
import {printElement} from "../../consultation/print-document";
import type {Words,Lang} from "./words";

type Head=ReturnType<typeof usePrintLetterhead>;
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");

/** A table of the paper (tb2). */
export function Tb2({head,rows}:{head:string[];rows:ReactNode[][]}){
 return <table className={r.tb2}><thead><tr>{head.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{rows.map((x,i)=><tr key={i}>{x.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>;
}
/** One part of the paper (sec2): the uppercase heading with the 2px rule, then its body. */
export function Sec({title,children}:{title:string;children:ReactNode}){
 return <div className={r.sec}><b className={r.secHead}>{title}</b>{children}</div>;
}
export const None=({children}:{children:ReactNode})=><span className={d.g}>{children}</span>;

/** The printable sheet with its Print button: letterhead, reference, title, the patient block, the parts, the two signatures. */
export function Paper({t,lang,head,title,reference,who,printed,signLeft,children}:{t:Words;lang:Lang;head:Head;title:string;reference:string|null;
 who:[ReactNode,ReactNode][];printed:string;signLeft:string;children:ReactNode}){
 const sheet=useRef<HTMLDivElement>(null);
 return <>
  <button type="button" className={cx(d.sm,d.p,r.printBtn,"noPrint")} onClick={()=>{if(sheet.current)printElement(sheet.current,title,lang);}}><Printer aria-hidden="true"/>{t.print}</button>
  <div className={r.paper} ref={sheet} data-sheet>
   <PrintLetterhead model={head} lang={lang}/>
   <PrintTitle title={title} lang={lang} number={reference} level="h3"/>
   <div className={r.paperWho}>{who.map(([k,v],i)=><span key={i}>{k}: <b>{v}</b></span>)}</div>
   <p className={r.foot}>{printed}</p>
   {children}
   <div className={r.signs}><span>______________________<br/><span className={d.g}>{signLeft}</span></span><span>______________________<br/><span className={d.g}>{t.patientSign}</span></span></div>
   <p className={r.foot}>{t.confidential}</p>
  </div>
 </>;
}

/** A result or prescription preview: the letterhead, its title, the patient, a table, and Print. */
export function PreviewSheet({t,lang,head,title,patient,children}:{t:Words;lang:Lang;head:Head;title:string;patient:string;children:ReactNode}){
 const sheet=useRef<HTMLDivElement>(null);
 return <>
  <div className={d.sheet} ref={sheet} data-sheet>
   <PrintLetterhead model={head} lang={lang}/>
   <p className={d.sheetTitle}>{title}</p>
   <p className={d.small} style={{textAlign:"center",marginBottom:10}}>{patient}</p>
   {children}
  </div>
  <div className={d.acts}><button type="button" className={d.sm} onClick={()=>{if(sheet.current)printElement(sheet.current,title,lang);}}><Printer aria-hidden="true"/>{t.print}</button></div>
 </>;
}
