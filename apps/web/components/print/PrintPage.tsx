"use client";
/**
 * A page of the platform whose whole purpose is one paper (an order, a goods received note, a stock request): the preview opens at once, and closing it
 * goes back to the record. The page behind keeps the two buttons, for a browser that stays on it.
 */
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useMemo,useState} from "react";
import {ArrowLeft,Printer} from "lucide-react";
import {PrintPreview,type PreviewProps} from "./PrintPreview";
import type {PrintDoc} from "./print-doc";

export function PrintPage({doc,lang,backHref,back,print,className,...more}:{doc:PrintDoc;lang:"en"|"fr";backHref:string;/** The words of the two buttons. */back:string;print:string;className?:string}&Pick<PreviewProps,"onExport"|"onPrinted"|"beforePrint">){
 const router=useRouter(),[open,setOpen]=useState(true);
 // The page describes the paper at each drawing: it is laid out again only when its words changed.
 const key=JSON.stringify(doc),paper=useMemo(()=>JSON.parse(key) as PrintDoc,[key]);
 return <><div className={className}><Link className="button-secondary" href={backHref}><ArrowLeft aria-hidden="true"/>{back}</Link>
  <button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>setOpen(true)}><Printer aria-hidden="true"/>{print}</button></div>
  <PrintPreview doc={open?paper:null} lang={lang} onClose={()=>{setOpen(false);router.push(backHref);}} {...more}/></>;
}
