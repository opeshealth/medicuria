"use client";
/** The paper of a printable list: letterhead, title with reference and date, what it covers, the table with its headings on every page, footer with the QR code. */
import {Fragment} from "react";
import {PrintFooter,PrintLetterhead,PrintSigns,PrintTitle,PrintWatermark} from "../print/Letterhead";
import type {LetterheadModel} from "../print/letterhead-model";
import type {Cell,Lang,Sheet} from "./types";
import {DASH} from "./read";

export const cellText=(c:Cell):string=>c===null||c===undefined||c===""?DASH:typeof c==="object"?c.text||DASH:String(c);
function Value({c}:{c:Cell}){
 if(c&&typeof c==="object"){const x=c.text||DASH;return c.tone?<span className={"pl-tone pl-"+c.tone}>{x}</span>:c.bold?<b>{x}</b>:<>{x}</>;}
 return <>{cellText(c)}</>;
}
export function countRows(s:Sheet):number{return s.sections.reduce((n,x)=>n+x.rows.length,0);}

export function PrintSheet({sheet,title,lang,model,reference,printedAt,printedBy,landscape,signs}:{sheet:Sheet;title:string;lang:Lang;model:LetterheadModel;reference:string;printedAt:string;printedBy:string|null;landscape?:boolean;signs?:boolean}){
 const paper=landscape?"a4-landscape":"a4",fr=lang==="fr";
 const cls=(i:number)=>[sheet.cols[i]?.align==="right"?"r":sheet.cols[i]?.align==="center"?"c":"",sheet.cols[i]?.nowrap?"n":""].filter(Boolean).join(" ")||undefined;
 // The numbering runs through the sections.
 const from:number[]=[];sheet.sections.reduce((n,s,i)=>{from[i]=n;return n+s.rows.length;},0);
 return <>
  <PrintWatermark model={model}/>
  <PrintLetterhead model={model} paper={paper} lang={lang}/>
  <PrintTitle title={title} paper={paper} lang={lang} number={reference} date={printedAt}/>
  <div className="pl-body">
   {!!sheet.facts?.length&&<div className="pl-facts">{sheet.facts.map(([k,v],i)=><div key={i}><span>{k}</span><b>{v||DASH}</b></div>)}</div>}
   {!!sheet.legend?.length&&<ul className="pl-legend">{sheet.legend.map((x,i)=><li key={i}><span className={"pl-tone pl-"+x.tone}>{x.text}</span></li>)}</ul>}
   {countRows(sheet)===0?<p className="pl-empty">{fr?"Rien n’est encore enregistré dans cette liste.":"Nothing is recorded in this list yet."}</p>
   :<table className={"pl-table"+(sheet.cols.length>20?" pl-dense":"")}><thead><tr><th scope="col" className="num" style={{width:30}}>{fr?"N°":"No."}</th>{sheet.cols.map((c,i)=><th key={i} scope="col" className={cls(i)} style={c.width?{width:c.width}:undefined}>{c.label[fr?1:0]}</th>)}</tr></thead>
     <tbody>{sheet.sections.map((s,i)=><Fragment key={i}>
      {s.title&&s.rows.length>0&&<tr className="pl-sec"><td colSpan={sheet.cols.length+1}>{s.title} ({s.rows.length})</td></tr>}
      {s.rows.map((r,j)=><tr key={j}><td className="num">{from[i]+j+1}</td>{sheet.cols.map((_,k)=><td key={k} className={cls(k)}><Value c={r[k]}/></td>)}</tr>)}
     </Fragment>)}</tbody></table>}
   {!!sheet.notes?.length&&<ul className="pl-notes">{sheet.notes.map((n,i)=><li key={i}>{n}</li>)}</ul>}
   {signs&&<PrintSigns paper={paper} lang={lang}/>}
  </div>
  <PrintFooter model={model} paper={paper} lang={lang} printedAt={printedAt} printedBy={printedBy}/>
 </>;
}
