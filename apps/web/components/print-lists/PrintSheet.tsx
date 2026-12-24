"use client";
/** The paper of a printable list: letterhead, title with reference and date, what it covers, the table with its headings on every page, footer with the QR code. */
import {Fragment} from "react";
import {PrintFooter,PrintLetterhead,PrintSigns,PrintTitle,PrintWatermark} from "../print/Letterhead";
import type {LetterheadModel} from "../print/letterhead-model";
import type {Cell,Lang,Sheet} from "./types";
import {DASH} from "./read";
import {BedDouble,iconOf,isBedColumn} from "./icons";
import type {LucideIcon} from "lucide-react";

export const cellText=(c:Cell):string=>c===null||c===undefined||c===""?DASH:typeof c==="object"?c.text||DASH:String(c);
function Value({c}:{c:Cell}){
 if(c&&typeof c==="object"){const x=c.text||DASH;return c.tone?<span className={"pl-tone pl-"+c.tone}>{x}</span>:c.bold?<b>{x}</b>:<>{x}</>;}
 return <>{cellText(c)}</>;
}
/** The facts come in the asked language; these are the French words of the same ones. */
const FR:[RegExp,string][]=[[/^lits?\b/i,"bed"],[/service|département/i,"ward"],[/patient/i,"patients"],[/occup|libre|prêt|hors|état|réserv|nettoyer/i,"state"],[/mois|jour|date|heure|depuis|situation|^au\b|^le\b/i,"date"],[/prix|montant|total|payé|solde/i,"amount"],[/personne|équipe/i,"people"],[/médicament/i,"medicine"],[/analyse|contrôle|échec|réussi|alerte/i,"test"],[/lot|stock|quantité|article|minimum|périm/i,"stock"],[/lignes?|nombre|numéro/i,"number"]];
const factIcon=(k:string)=>iconOf(FR.find(([w])=>w.test(k))?.[1]??k);
export function countRows(s:Sheet):number{return s.sections.reduce((n,x)=>n+x.rows.length,0);}

/** The paper of a list: letterhead, title, table and lines for signatures. */
export function PrintSheet({sheet,title,lang,model,reference,printedAt,printedBy,landscape,signs,icon:Mark}:{/** The icon of the list, in front of each section. */icon?:LucideIcon;sheet:Sheet;title:string;lang:Lang;model:LetterheadModel;reference:string;printedAt:string;printedBy:string|null;landscape?:boolean;signs?:boolean}){
 const paper=landscape?"a4-landscape":"a4",fr=lang==="fr";
 const cls=(i:number)=>[sheet.cols[i]?.align==="right"?"r":sheet.cols[i]?.align==="center"?"c":"",sheet.cols[i]?.nowrap?"n":""].filter(Boolean).join(" ")||undefined;
 // A very wide table (a month of days) has no room for icons over its days; a narrow column of numbers keeps its word alone.
 const marks=sheet.cols.map(c=>sheet.cols.length>14||/^\d*$/.test(c.label[0].trim())?null:iconOf(c.label[0])),beds=sheet.cols.map(c=>isBedColumn(c.label[0]));
 // The numbering runs through the sections.
 const from:number[]=[];sheet.sections.reduce((n,s,i)=>{from[i]=n;return n+s.rows.length;},0);
 return <>
  <PrintWatermark model={model}/>
  <PrintLetterhead model={model} paper={paper} lang={lang}/>
  <PrintTitle title={title} paper={paper} lang={lang} number={reference} date={printedAt}/>
  <div className="pl-body">
   {!!sheet.facts?.length&&<div className="pl-facts">{sheet.facts.map(([k,v],i)=>{const I=factIcon(k);return <div key={i}><span><I aria-hidden="true"/>{k}</span><b>{v||DASH}</b></div>;})}</div>}
   {!!sheet.legend?.length&&<ul className="pl-legend">{sheet.legend.map((x,i)=><li key={i}><span className={"pl-tone pl-"+x.tone}>{x.text}</span></li>)}</ul>}
   {countRows(sheet)===0?<p className="pl-empty">{fr?"Rien n’est encore enregistré dans cette liste.":"Nothing is recorded in this list yet."}</p>
   :<table className={"pl-table"+(sheet.cols.length>20?" pl-dense":"")+(sheet.blank?" pl-blank":"")}><thead><tr><th scope="col" className="num" style={{width:30}}>{fr?"N°":"No."}</th>{sheet.cols.map((c,i)=>{const I=marks[i];return <th key={i} scope="col" className={cls(i)} style={c.width?{width:c.width}:undefined}>{I&&<I aria-hidden="true"/>}{c.label[fr?1:0]}</th>;})}</tr></thead>
     <tbody>{sheet.sections.map((s,i)=><Fragment key={i}>
      {s.title&&s.rows.length>0&&<tr className="pl-sec"><td colSpan={sheet.cols.length+1}>{Mark&&<Mark aria-hidden="true"/>}{s.title} ({s.rows.length})</td></tr>}
      {s.rows.map((r,j)=><tr key={j}><td className="num">{from[i]+j+1}</td>{sheet.cols.map((_,k)=><td key={k} className={cls(k)}>{beds[k]&&cellText(r[k])!==DASH&&<BedDouble aria-hidden="true"/>}<Value c={r[k]}/></td>)}</tr>)}
     </Fragment>)}</tbody></table>}
   {!!sheet.notes?.length&&<ul className="pl-notes">{sheet.notes.map((n,i)=><li key={i}>{n}</li>)}</ul>}
   {signs&&<PrintSigns paper={paper} lang={lang}/>}
  </div>
  <PrintFooter model={model} paper={paper} lang={lang} printedAt={printedAt} printedBy={printedBy}/>
 </>;
}
