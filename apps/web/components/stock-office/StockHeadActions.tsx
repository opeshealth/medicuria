"use client";
/** Head buttons of the drawn stock office lists that act on the whole list: a printable copy of it, and the drawn "Prepare for sign-off". */
import {Printer} from "lucide-react";
import {useState,type ReactNode} from "react";
import {DrawnDialog} from "../drawn-work/DrawnKit";
import {Empty,Table,cx,drawnCss as css,type Lang} from "../drawn-work/DrawnWork";
import {StockFormButton} from "./StockDrawnForms";

/** A list as it stands on the page (after search and filters), in the drawn preview with its Print button. */
export function StockListPreview({label,title,cols,rows,lang}:{label:string;title:string;cols:string[];rows:{key:string;cells:ReactNode[]}[];lang:Lang}){
 const [open,setOpen]=useState(false);const fr=lang==="fr";
 return <><button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setOpen(true)}><Printer aria-hidden="true"/>{label}</button>
  {open&&<DrawnDialog label={title} onClose={()=>setOpen(false)} wide>
   <div className={css.cardHead}><h2>{title}</h2><span className={css.actions}>
    <button type="button" className={cx("button-primary",css.rowBtn)} disabled={!rows.length} onClick={()=>window.print()}><Printer aria-hidden="true"/> {fr?"Imprimer":"Print"}</button>
    <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>setOpen(false)}>{fr?"Fermer":"Close"}</button></span></div>
   <Table caption={title} cols={cols} rows={rows.map(r=>({key:r.key,cells:r.cells.slice(0,cols.length)}))}/>
   {!rows.length&&<Empty>{fr?"Rien à imprimer.":"Nothing to print."}</Empty>}
  </DrawnDialog>}</>;
}

/** The drawn reconciliation pages: the first head button prepares the page for a second person's signature. */
export const RECONCILIATION_PAGES:readonly string[]=["count-reconciliation","issued-vs-received","controlled-register","batch-trace","three-way-match","ward-consumption","supplier-statements","stock-and-accounts"];
/** "Prepare for sign-off" on the page itself: the same form as on one line (rcprep), with the page as its subject. */
export function PrepareForSignOff({page,title,label,lang,onSaved}:{page:string;title:string;label:string;lang:Lang;onSaved?:()=>void}){
 return <StockFormButton page={page} id="rcprep" lang={lang} label={label} title={label+" : "+title} refText={title} primary row={{sku:page}} onSaved={onSaved}/>;
}
