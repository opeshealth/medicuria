"use client";
/**
 * Printed stock request documents, in the one print preview (components/print):
 * the requisition (both sides, as drawn on the department page), and for the stock office the pick list and the issue note.
 * Every value is the server's record; nothing is made up, and a document with nothing to show says so.
 */
import Link from "next/link";
import {useEffect,useState} from "react";
import {ArrowLeft} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {PrintPage} from "../print/PrintPage";
import type {Column,Section} from "../print/print-doc";
import {getRequestUnits,type RequestUnit} from "../../lib/stock-requests/api";
import {DEPT_STATUS,OFFICE_STATUS,PRIORITY,REQUEST_SHEET} from "../../lib/stock-requests/labels";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {LoadProblem,actorOf,css,cx,useDates,useStockRequest,useStockText} from "./shared";
import {StockShell} from "../stock-office/StockShell";

export type PrintDoc="request"|"pick"|"issue";
export function StockRequestPrint({requestNo,doc="request",office=false,backHref}:{requestNo:string;doc?:PrintDoc;office?:boolean;backHref:string}){
 const {lang,t}=useStockText();
 const {day,when}=useDates();
 const {req,load}=useStockRequest(requestNo);
 const [units,setUnits]=useState<RequestUnit[]>([]);
 useEffect(()=>{if(!office)getRequestUnits().then(setUnits,()=>setUnits([]));},[office]);
 const staff=useStaffDirectory();
 // The department's own sheet is drawn in French and English at once; the stock office papers keep the screen's language.
 const both=doc==="request"&&!office?REQUEST_SHEET:null;
 const title=doc==="pick"?t.pickTitlePrint:doc==="issue"?t.issueTitlePrint:both?.title??t.printTitle;
 if(req.state!=="ok")return <StockShell><div className={css.sheetBar}><Link className={cx("button-secondary",css.btn)} href={backHref}><ArrowLeft aria-hidden="true"/>{t.printBack}</Link></div>
  {req.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:<LoadProblem f={req.f} lang={lang} t={t} onRetry={load}/>}</StockShell>;
 const r=req.value;
 const f=both?{...t.printFacts,...both.facts}:t.printFacts;
 // The service sends no names: the person (and, on the department's sheet, their job) comes from the staff directory; a dash when it cannot tell.
 const raiser=staff.find(r.requestedBy);
 const requester=(r.history.find(h=>h.fromStatus===null)?.actorName??raiser?.displayName??"—")+(both&&raiser?.role?", "+raiser.role:"");
 const picks=r.picks.filter(p=>doc==="pick"?p.state==="PICKED":p.state==="ISSUED");
 const line=(n:number)=>r.lines.find(l=>l.lineNo===n);
 const statusWord=(office?OFFICE_STATUS:DEPT_STATUS)[lang][r.status];
 const cols=(names:readonly string[],figures:(i:number)=>boolean):Column[]=>names.map((label,i)=>({label,align:figures(i)?"right":"left"}));
 const table:Section=doc==="request"?{type:"table",columns:cols(both?.cols??t.printCols,i=>i>2),rows:r.lines.map(l=>[l.sku,l.title,l.unit??null,l.quantityRequested,l.quantityIssued,l.quantityReceived])}
  :{type:"table",columns:cols(t.pickPrintCols,i=>i===5),rows:picks.map(p=>[line(p.lineNo)?.sku??null,line(p.lineNo)?.title??null,p.lot,p.bin,p.expiryDate?day(p.expiryDate):t.noExpiry,p.quantity]),empty:t.nothingToPick};
 return <StockShell><PrintPage lang={lang} className={css.sheetBar} back={t.printBack} print={t.printNow} backHref={backHref} doc={{kind:"document",title,number:doc==="issue"?r.issueRef:r.requestNo,date:day((doc==="issue"?r.issuedAt:r.createdAt)??r.createdAt),
  sections:[{type:"facts",rows:[[f.no,r.requestNo],[f.unit,units.find(u=>u.unitCode===r.unitCode)?.[lang]??r.unitCode],[f.by,requester],[f.date,when(r.createdAt)],[f.needed,day(r.neededBy)],[f.priority,PRIORITY[lang][r.priority]],[f.status,statusWord],
    ...(doc!=="request"?[[f.issueRef,r.issueRef??null] as [string,string|null]]:[]),...(doc==="issue"?[[f.carried,r.carriedBy??null] as [string,string|null]]:[])]},
   {type:"text",title:both?.reason??f.reason,text:r.reason||"—"},table],
  signs:[...(both?.signs??t.signs)].map((s,i)=>{const who=both?null:i===0?requester:i===1?actorOf(r,"ISSUED")??actorOf(r,"PART_ISSUED"):actorOf(r,"RECEIVED");return {label:who&&who!=="—"?s+": "+who:s};}),
  record:{kind:"CONSULTATION_DOCUMENT",title:title+" "+requestNo}}}/></StockShell>;
}
