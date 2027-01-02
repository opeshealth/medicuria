"use client";
/**
 * The print button of a drawn imaging register or of a document of one request: the paper opens in the one print preview (components/print), nothing is
 * invented. A document with no rows is not offered: an empty register would look like a finished one.
 */
import {FileText,Printer} from "lucide-react";
import {imagingTime as showTime} from "../../lib/imaging/department-settings";
import {printDocument} from "../print/PrintPreview";
import type {PrintDoc,Tone} from "../print/print-doc";
import {cx,imagingCss as css} from "../drawn-work/DrawnWork";
import type {Lang} from "../drawn-work/DrawnWork";

export type PrintLine={key:string;cells:string[];/** The cells that carry a meaning, by their place: printed in its colour. */tones?:Record<number,Tone>};
/** A place to sign, as studyDocLines gives it: a line of underscores. */
const TO_SIGN=/^_+$/;
/** The paper: a list with its columns, or the names and values of one request, on A4 or on its 80 mm label. */
export function imagingDoc({title,head,lines,note,period,filters,facts}:{title:string;head:string[];lines:PrintLine[];note?:string;period?:string;/** What the page is narrowed to. */filters?:string[];facts?:"document"|"label"}):PrintDoc{
 const record={kind:"IMAGING_REGISTER"},date=showTime(new Date().toISOString(),{zone:true});
 if(!facts)return {kind:"list",title,period,filters,date,sections:[{type:"table",columns:head,rows:lines.map(l=>l.cells.map((c,i)=>l.tones?.[i]?{text:c,tone:l.tones[i]}:c)),note}],record};
 const said=lines.filter(l=>!TO_SIGN.test(l.cells[1])),rows=said.map((l):[string,string]=>[l.cells[0],l.cells[1]]);
 if(facts==="label")return {kind:"label",label:{width:80,height:50},title:title.replace(/ \(80 mm\)$/,""),sections:[{type:"facts",rows}],record};
 const signs=lines.filter(l=>TO_SIGN.test(l.cells[1])).map(l=>({label:l.cells[0]}));
 return {kind:"document",title,date,sections:[{type:"facts",rows},...(note?[{type:"text" as const,text:note}]:[])],...(signs.length?{signs}:{}),record};
}
export function ImagingPrintDoc({lang,label,buttonClass,opens,...paper}:{lang:Lang;label:string;buttonClass?:string;/** A document of a list of documents, not the print of the page. */opens?:boolean}&Parameters<typeof imagingDoc>[0]){
 const Icon=opens?FileText:Printer;
 return <button type="button" className={buttonClass??cx("button-secondary",css.btn)} disabled={!paper.lines.length} aria-haspopup="dialog" onClick={()=>printDocument(imagingDoc(paper),lang)}><Icon aria-hidden="true"/><span>{label}</span></button>;
}
