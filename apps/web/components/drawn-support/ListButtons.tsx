"use client";
/** The drawn "Export" and "Print list" buttons of a list: the file opens in Excel, the paper opens in the shared preview. Both hold exactly the rows the page shows. */
import {useState} from "react";
import {Download,Printer} from "lucide-react";
import {csvOf,separatorFor} from "../../lib/list-output";
import {facilityToday} from "../../lib/facility-profile";
import {DualPreview} from "./DualPreview";

type L="en"|"fr";type Bi=[string,string];
const tr=(l:L,x:Bi)=>l==="fr"?x[1]:x[0];
export function ListButtons({l,file,title,cols,rows}:{l:L;/** File name without its date. */file:string;title:Bi;cols:Bi[];/** undefined while the list is not read. */rows?:string[][]}){
 const [open,setOpen]=useState(false);
 const off=rows?.length?undefined:tr(l,["Nothing in this list yet.","Rien dans cette liste pour l’instant."]);
 const save=()=>{if(!rows)return;
  const url=URL.createObjectURL(new Blob([csvOf(cols.map(c=>tr(l,c)),rows,separatorFor(l))],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=file+"-"+facilityToday()+".csv";a.click();URL.revokeObjectURL(url);};
 return <>
  <button type="button" className="button-secondary b" disabled={!!off} title={off} onClick={save}><Download aria-hidden="true"/><span>{tr(l,["Export","Exporter"])}</span></button>
  <button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={!!off} title={off} onClick={()=>setOpen(true)}><Printer aria-hidden="true"/><span>{tr(l,["Print list","Imprimer la liste"])}</span></button>
  <DualPreview lang={l} onClose={()=>setOpen(false)} content={open?{title:tr(l,title),table:{columns:cols.map(c=>tr(l,c)),rows:rows??[]}}:null}/>
 </>;
}
