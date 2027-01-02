"use client";
/** Head buttons of the drawn stock office lists that act on the whole list: a printable copy of it, and the drawn "Prepare for sign-off". */
import {Printer} from "lucide-react";
import type {ReactNode} from "react";
import {cx,drawnCss as css,type Lang} from "../drawn-work/DrawnWork";
import {printDocument} from "../print/PrintPreview";
import {sectionsFrom} from "../print/print-page";
import {facilityToday,showDate} from "../../lib/facility-profile";
import {StockFormButton} from "./StockDrawnForms";

/** The paper of a stock list: the cells as the page writes them, the day, and what the paper leaves out. */
export function printStockList({title,cols,rows,lang,note}:{title:string;cols:string[];rows:ReactNode[][];lang:Lang;note?:string}){
 const {sections,warnings}=sectionsFrom(<table><thead><tr>{cols.map((c,i)=><th key={i}>{c}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{cols.map((_,j)=><td key={j}>{r[j]??"—"}</td>)}</tr>)}</tbody></table>);
 printDocument({kind:"list",title,date:showDate(facilityToday()+"T12:00:00Z",lang),business:true,warnings:note?[...warnings,note]:warnings,sections,record:{kind:"STOCK_LIST",title}},lang);
}
/** A list as it stands on the page (after search and filters), in the print preview. */
export function StockListPreview({label,title,cols,rows,lang,note}:{label:string;title:string;cols:string[];rows:{key:string;cells:ReactNode[]}[];lang:Lang;/** What the paper leaves out, in words. */note?:string}){
 return <button type="button" className={cx("button-secondary",css.btn)} disabled={!rows.length} title={rows.length?undefined:lang==="fr"?"Rien à imprimer.":"Nothing to print."} aria-haspopup="dialog"
  onClick={()=>printStockList({title,cols,lang,rows:rows.map(r=>r.cells),note})}><Printer aria-hidden="true"/>{label}</button>;
}

/** The drawn reconciliation pages: the first head button prepares the page for a second person's signature. */
export const RECONCILIATION_PAGES:readonly string[]=["count-reconciliation","issued-vs-received","controlled-register","batch-trace","three-way-match","ward-consumption","supplier-statements","stock-and-accounts"];
/** "Prepare for sign-off" on the page itself: the same form as on one line (rcprep), with the page as its subject. */
export function PrepareForSignOff({page,title,label,lang,onSaved}:{page:string;title:string;label:string;lang:Lang;onSaved?:()=>void}){
 return <StockFormButton page={page} id="rcprep" lang={lang} label={label} title={label+" : "+title} refText={title} primary row={{sku:page}} onSaved={onSaved}/>;
}
