"use client";
/**
 * Printed stock request documents on the universal letterhead (0-letterhead.html, components/print/Letterhead.tsx):
 * the requisition (both sides, as drawn on the department page), and for the stock office the pick list and the issue note.
 * The sheet is printed alone through the app's hidden print frame (printElement), so its own styles travel inside it.
 * Every value is the server's record; nothing is made up, and a document with nothing to show says so.
 */
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {ArrowLeft,Printer} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {printElement} from "../consultation/print-document";
import {getRequestUnits,type RequestUnit} from "../../lib/stock-requests/api";
import {DEPT_STATUS,OFFICE_STATUS,PRIORITY,REQUEST_SHEET} from "../../lib/stock-requests/labels";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {LoadProblem,actorOf,css,cx,useDates,useStockRequest,useStockText} from "./shared";
import {StockShell} from "../stock-office/StockShell";

export type PrintDoc="request"|"pick"|"issue";
/** Styles of the sheet body; plain class names, because the sheet is copied into the print frame without the page's CSS modules. */
const SHEET_CSS=`.sr-doc{font:11pt/1.45 Inter,system-ui,Arial,sans-serif;color:#17202A}
.sr-doc-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px 16px;margin:10px 0}
.sr-doc-facts small{display:block;color:#52606D;font-size:9pt}
.sr-doc-table{width:100%;border-collapse:collapse;font-size:10pt;margin:8px 0}
.sr-doc-table th,.sr-doc-table td{padding:5px 6px;border-bottom:1px solid #CBD5E1;text-align:left;vertical-align:top}
.sr-doc-table th{color:#52606D;font-weight:600}.sr-doc-table .n{text-align:right;font-variant-numeric:tabular-nums}
.sr-doc-signs{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:48px}
.sr-doc-signs span{border-top:1px solid #17202A;padding-top:4px;font-size:9.5pt}
@media (max-width:600px){.sr-doc-facts{grid-template-columns:minmax(0,1fr)}.sr-doc-signs{grid-template-columns:minmax(0,1fr)}}`;

export function StockRequestPrint({requestNo,doc="request",office=false,backHref}:{requestNo:string;doc?:PrintDoc;office?:boolean;backHref:string}){
 const {lang,t}=useStockText();
 const {day,when}=useDates();
 const {req,load}=useStockRequest(requestNo);
 const model=usePrintLetterhead(lang);
 const paper=useRef<HTMLElement>(null);
 const [units,setUnits]=useState<RequestUnit[]>([]);
 useEffect(()=>{if(!office)getRequestUnits().then(setUnits,()=>setUnits([]));},[office]);
 const staff=useStaffDirectory();
 // The department's own sheet is drawn in French and English at once; the stock office papers keep the screen's language.
 const both=doc==="request"&&!office?REQUEST_SHEET:null;
 const title=doc==="pick"?t.pickTitlePrint:doc==="issue"?t.issueTitlePrint:both?.title??t.printTitle;
   const bar=<div className={css.sheetBar}>
  <Link className={cx("button-secondary",css.btn)} href={backHref}><ArrowLeft aria-hidden="true"/>{t.printBack}</Link>
  {req.state==="ok"&&<button type="button" className={cx("button-primary",css.btn)} onClick={()=>{if(paper.current)printElement(paper.current,title+" "+requestNo,lang);}}><Printer aria-hidden="true"/>{t.printNow}</button>}
 </div>;
 if(req.state!=="ok")return <StockShell>{bar}{req.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:<LoadProblem f={req.f} lang={lang} t={t} onRetry={load}/>}</StockShell>;
 const r=req.value;
 const f=both?{...t.printFacts,...both.facts}:t.printFacts;
 // The service sends no names: the person (and, on the department's sheet, their job) comes from the staff directory; a dash when it cannot tell.
 const raiser=staff.find(r.requestedBy);
 const requester=(r.history.find(h=>h.fromStatus===null)?.actorName??raiser?.displayName??"—")+(both&&raiser?.role?", "+raiser.role:"");
 const picks=r.picks.filter(p=>doc==="pick"?p.state==="PICKED":p.state==="ISSUED");
 const line=(n:number)=>r.lines.find(l=>l.lineNo===n);
 const statusWord=(office?OFFICE_STATUS:DEPT_STATUS)[lang][r.status];
 return <>
<StockShell>{bar}</StockShell>
<article className={cx(css.sheet,"mc-lh-paper","sr-doc")} ref={paper}>
   <style>{SHEET_CSS}</style>
   <PrintWatermark model={model}/>
   <PrintLetterhead model={model} lang={lang}/>
   <PrintTitle level="h1" lang={lang} title={title} number={doc==="issue"?r.issueRef:r.requestNo} date={day((doc==="issue"?r.issuedAt:r.createdAt)??r.createdAt)}/>
   <div className="sr-doc-facts">
    <span><small>{f.no}</small>{r.requestNo}</span>
    <span><small>{f.unit}</small>{units.find(u=>u.unitCode===r.unitCode)?.[lang]??r.unitCode}</span>
    <span><small>{f.by}</small>{requester}</span>
    <span><small>{f.date}</small>{when(r.createdAt)}</span>
    <span><small>{f.needed}</small>{day(r.neededBy)}</span>
    <span><small>{f.priority}</small>{PRIORITY[lang][r.priority]}</span>
    <span><small>{f.status}</small>{statusWord}</span>
    {doc!=="request"&&<span><small>{f.issueRef}</small>{r.issueRef??"—"}</span>}
    {doc==="issue"&&<span><small>{f.carried}</small>{r.carriedBy??"—"}</span>}
   </div>
   <p><b>{both?.reason??f.reason}:</b> {r.reason||"—"}</p>
   {doc==="request"?<table className="sr-doc-table"><thead><tr>{[...(both?.cols??t.printCols)].map((c,i)=><th key={c} className={i>2?"n":undefined}>{c}</th>)}</tr></thead>
    <tbody>{r.lines.map(l=><tr key={l.lineNo}><td>{l.sku}</td><td>{l.title}</td><td>{l.unit??"—"}</td><td className="n">{l.quantityRequested}</td><td className="n">{l.quantityIssued}</td><td className="n">{l.quantityReceived}</td></tr>)}</tbody></table>:
    picks.length?<table className="sr-doc-table"><thead><tr>{t.pickPrintCols.map((c,i)=><th key={c} className={i===5?"n":undefined}>{c}</th>)}</tr></thead>
     <tbody>{picks.map(p=><tr key={p.pickId}><td>{line(p.lineNo)?.sku??"—"}</td><td>{line(p.lineNo)?.title??"—"}</td><td>{p.lot}</td><td>{p.bin}</td><td>{p.expiryDate?day(p.expiryDate):t.noExpiry}</td><td className="n">{p.quantity}</td></tr>)}</tbody></table>:
    <p>{t.nothingToPick}</p>}
   <div className="sr-doc-signs">{[...(both?.signs??t.signs)].map((s,i)=>{const who=both?null:i===0?requester:i===1?actorOf(r,"ISSUED")??actorOf(r,"PART_ISSUED"):actorOf(r,"RECEIVED");return <span key={s}>{s}{who&&who!=="—"?": "+who:""}</span>;})}</div>
   <PrintFooter model={model} lang={lang} printedAt={when(new Date().toISOString())}/>
  </article>
  </>;
}
