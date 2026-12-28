"use client";
/**
 * "Print list" and "Export" of the owner's cashier drawing (Price list page). Print opens the numbered copy the billing service stores
 * (print/price-lists, the same document as Reports). When the service refuses it, the whole list as read is printed instead, on the same paper of the one
 * print engine (components/print), and recorded there.
 */
import {useState} from "react";
import {Download,Printer} from "lucide-react";
import {facilityToday,showTime} from "../../lib/facility-profile";
import {csvOf,separatorFor} from "../../lib/list-output";
import {printDocument} from "../print/PrintPreview";
import {docFromList} from "../print/print-adapters";
import {usePrint} from "./cx/Preview";
import {useW} from "./cx/words";

export type PriceLine={key:string;cells:string[]};

export function PriceListPrint({lang,label,title,head,load,empty}:{lang:"en"|"fr";label:string;title:string;head:string[];/** Every line of the list, read when it is needed; null when it could not be read to its end. */load:()=>Promise<PriceLine[]|null>;empty:boolean}){
 const w=useW(),pr=usePrint();
 const [reading,setReading]=useState(false),[cut,setCut]=useState(false);
 /** A list that stopped part-way is not printed or saved as if it were the whole price list. */
 const whole=async()=>{setCut(false);setReading(true);const all=await load().catch(()=>null);setReading(false);if(!all)setCut(true);return all;};
 const open=async()=>{
  setCut(false);if(!(await pr.print("print/price-lists",title)))return;
  const all=await whole();
  if(all)printDocument(docFromList({title,columns:head,rows:all.map(l=>l.cells),record:{kind:"PRICE_LIST"},more:{date:showTime(new Date().toISOString(),{part:"date"})}}),lang);
 };
 // Excel: the list as read, as a CSV file (UTF-8 with BOM, quoted cells). Nothing is sent anywhere.
 const save=async()=>{
  const all=await whole();if(!all)return;
  const url=URL.createObjectURL(new Blob([csvOf(head,all.map(l=>l.cells),separatorFor(lang))],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=title.replace(/[^\p{L}\p{N}]+/gu,"-")+"-"+facilityToday()+".csv";a.click();URL.revokeObjectURL(url);
 };
 const off=empty||reading||pr.busy;
 return <>
  <button type="button" className="button-secondary" disabled={off} onClick={()=>void open()}><Printer aria-hidden="true"/>{label}</button>
  <button type="button" className="button-secondary" disabled={off} onClick={()=>void save()}><Download aria-hidden="true"/>{lang==="fr"?"Exporter":"Export"}</button>
  {cut&&<span role="alert">{w("The whole price list could not be read. Try again.")}</span>}
  {pr.node}
 </>;
}
