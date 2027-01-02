/** The paper of a printable list, for the one print engine (components/print): what it covers, the lines numbered through, the meaning of its colours, notes. */
import type {Cell as PaperCell,PrintDoc,Section} from "../print/print-doc.ts";
import {DASH} from "./read.ts";
import type {Cell,Lang,Sheet} from "./types.ts";

export const cellText=(c:Cell):string=>c===null||c===undefined||c===""?DASH:typeof c==="object"?c.text||DASH:String(c);
export const countRows=(s:Sheet):number=>s.sections.reduce((n,x)=>n+x.rows.length,0);
const onPaper=(c:Cell):PaperCell=>c&&typeof c==="object"?{text:c.text||DASH,strong:c.bold,tone:c.tone}:cellText(c);

export function listPaper({sheet,title,id,reference,date,lang,landscape,signs}:{sheet:Sheet;title:string;/** The list, for the record of its prints. */id:string;reference:string;date:string;lang:Lang;landscape?:boolean;signs?:boolean}):PrintDoc{
 const rows:PaperCell[][]=[],groups:{before:number;label:string}[]=[],i=lang==="fr"?1:0;
 // The numbering runs through the groups.
 for(const s of sheet.sections){if(s.title&&s.rows.length)groups.push({before:rows.length,label:s.title+(sheet.plainGroups?"":" ("+s.rows.length+")")});for(const r of s.rows)rows.push([rows.length+1,...sheet.cols.map((_,k)=>onPaper(r[k]))]);}
 const width=(w?:string)=>w&&/%$/.test(w)?parseFloat(w):undefined;
 const sections:Section[]=[...(sheet.facts?.length?[{type:"facts" as const,rows:sheet.facts}]:[]),
  {type:"table",columns:[{label:i?"N°":"No.",align:"right",nowrap:true},...sheet.cols.map(c=>({label:c.label[i],align:c.align??"left" as const,width:width(c.width),nowrap:c.nowrap}))],rows,groups,legend:sheet.legend,byHand:sheet.blank,
   empty:i?"Rien n’est encore enregistré dans cette liste.":"Nothing is recorded in this list yet."},
  ...(sheet.notes?.length?[{type:"notes" as const,items:sheet.notes}]:[])];
 return {kind:"list",title,number:reference,date,sections,...(landscape?{orientation:"landscape" as const}:{}),signs:signs?"standard":undefined,file:title+" "+reference,
  record:{kind:"LIST_"+id.toUpperCase().replace(/[^A-Z0-9]/g,"_").slice(0,42),ref:reference,title:title+" "+reference}};
}
