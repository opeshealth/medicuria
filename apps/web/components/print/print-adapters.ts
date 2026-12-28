/**
 * Small bridges from what the areas already have to the one paper (print-doc.ts): the letterhead parts, the sections and tables of the general preview, a
 * list, and a report. They only rearrange: no value is made, left out or renamed here.
 */
import type {Cell,Column,PrintDoc,PrintRecordOf,Say,Section,Sign,PaperSize} from "./print-doc.ts";
import type {Paper,TitleMeta} from "./letterhead-model.ts";

type Rest=Partial<Omit<PrintDoc,"kind"|"title"|"sections">>;

/** From the parts of the letterhead model (PrintTitle, PrintPatient, PrintSigns, PrintFooter): the same arguments, and the content between them. */
export function docFromLetterhead(x:{title:string;meta?:TitleMeta;patient?:[string,string][];/** The content as sections, or markup the area drew itself. */content:Section[]|string;css?:string;signs?:boolean;paper?:Paper;
 foot?:{printedBy?:string|null;copyNumber?:number|null;checkCode?:string|null;verifyUrl?:string|null;business?:boolean}}&{more?:Rest}):PrintDoc{
 const roll=x.paper==="receipt-80mm",paper:PaperSize|undefined=roll?"80mm":x.paper==="a5"?"A5":x.paper?"A4":undefined;
 return {kind:roll?"receipt":"document",title:x.title,number:x.meta?.number,date:x.meta?.date,subject:x.patient,
  sections:typeof x.content==="string"?[{type:"drawing",html:x.content,css:x.css}]:x.content,signs:x.signs?"standard":undefined,paper,
  ...(x.paper==="a4-landscape"?{orientation:"landscape" as const}:{}),...(x.foot??{}),...x.more};
}
/** From the content of the general preview (drawn-support/DualPreview.tsx, print-html.ts): sections of names and values, one table, a warning. */
export function docFromSections(x:{title:string;sections?:{heading:string;rows:[string,string|null|undefined][];amounts?:[string,string];sums?:boolean;toSign?:boolean}[];table?:{columns:string[];rows:(string|null|undefined)[][]};warning?:string|null;landscape?:boolean;/** The mark of a working copy, in the reader's words. */status?:string|null}&{more?:Rest}):PrintDoc{
 const signs=x.sections?.filter(s=>s.toSign).flatMap(s=>s.rows.map(([label])=>({label})));
 return {kind:x.table&&!x.sections?.length?"list":"document",title:x.title,status:x.status,warnings:x.warning?[x.warning]:undefined,...(x.landscape?{orientation:"landscape" as const}:{}),
  signs:signs?.length?signs:undefined,
  sections:[...(x.sections??[]).filter(s=>!s.toSign).map((s):Section=>s.amounts?{type:"table",title:s.heading,columns:[s.amounts[0],{label:s.amounts[1],align:"right"}],rows:s.rows.map(r=>[...r])}
   :s.sums?{type:"totals",title:s.heading,rows:s.rows.map(([label,value],i)=>({label,value,strong:i===s.rows.length-1}))}:s.rows.every(([k,v])=>v===""&&k.length>40)?{type:"text",title:s.heading,text:s.rows.map(r=>r[0]).join("\n")}:{type:"facts",title:s.heading,rows:s.rows}),
   ...(x.table?[withTotals({type:"table",columns:x.table.columns,rows:x.table.rows})]:[])],...x.more};
}
/** From a list: its columns and rows, what the reader had filtered, and how many rows there are in words ("48 patients"). */
export function docFromList(x:{title:Say;columns:(Say|Column)[];rows:Cell[][];filters?:Say[];period?:Say|null;count?:Say;totals?:Cell[][];empty?:Say;record?:PrintRecordOf}&{more?:Rest}):PrintDoc{
 return {kind:"list",title:x.title,period:x.period,filters:x.filters,record:x.record,
  sections:[...(x.count?[{type:"text" as const,text:x.count}]:[]),{type:"table",columns:x.columns,rows:x.rows,totals:x.totals,empty:x.empty}],...x.more};
}
export type ReportTable={title?:Say;columns:(Say|Column)[];rows:Cell[][];totals?:Cell[][];empty?:Say;note?:Say};
export type ReportChart={title:Say;kind?:"bars"|"line";money?:boolean;points:Extract<Section,{type:"chart"}>["points"];other?:Extract<Section,{type:"chart"}>["other"];
 /** The headings of the table under the chart, for example ["Day","Patients"]. Without them the figures stand in a table of the report already. */columns?:[Say,Say]};
/** From a report: title, period, filters, a row of key figures, then each table, then each chart with the table of its own figures, then notes and signatures. */
export function docFromReport(x:{title:Say;period?:Say|null;filters?:Say[];figures?:{label:Say;value:Cell;note?:Say|null}[];tables?:ReportTable[];charts?:ReportChart[];notes?:Say[];notesTitle?:Say;signs?:Sign[]|"standard";record?:PrintRecordOf}&{more?:Rest}):PrintDoc{
 return {kind:"report",title:x.title,period:x.period,filters:x.filters,signs:x.signs,record:x.record,
  sections:[...(x.figures?.length?[{type:"figures" as const,items:x.figures}]:[]),...(x.tables??[]).map(t=>({type:"table" as const,...t})),
   ...(x.charts??[]).flatMap(({columns,...c}):Section[]=>[{type:"chart",...c},...(columns?[{type:"table" as const,columns:[columns[0],...[columns[1],...(c.other?[c.other.name]:[])].map((label):Say|Column=>c.money?{label,money:true}:label)],rows:c.points.map((p,i):Cell[]=>[p.label,p.tone?{text:p.said??p.value,tone:p.tone}:p.said??p.value,...(c.other?[c.other.values[i]]:[])])}]:[])]),
   ...(x.notes?.length?[{type:"notes" as const,title:x.notesTitle,items:x.notes}]:[])],...x.more};
}
/** Markup that already stands on the page, for a paper an area drew itself (`drawing` section). Buttons and scripts are left out. */
export function markupOf(node:HTMLElement):string{
 const copy=node.cloneNode(true) as HTMLElement;
 copy.querySelectorAll("script,style,button,[data-no-print]").forEach(x=>x.remove());
 return copy.innerHTML;
}
/** Lines at the end of a table whose first words begin with "Total" are its totals: they stand apart and stay with the last lines. */
export function withTotals(s:Section):Section{
 if(s.type!=="table"||s.totals?.length)return s;
 const first=(r:Cell[])=>{const c=r.find(c=>c!==null&&c!==undefined&&c!==""),v=c&&typeof c==="object"&&"text" in c?c.text:c;return typeof v==="string"?v:"";};
 let n=s.rows.length;while(n>1&&/^total\b/i.test(first(s.rows[n-1])))n--;
 return n<s.rows.length&&!/^total\b/i.test(first(s.rows[0]))?{...s,rows:s.rows.slice(0,n),totals:s.rows.slice(n)}:s;
}
