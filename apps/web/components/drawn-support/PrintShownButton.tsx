"use client";
/** "Print list" for the tables a page has drawn: their columns and lines as they stand, by the one print engine, as a plain list. Buttons and columns of buttons
 *  stay off the paper. Use PrintRowsButton when the page holds its rows in one place, or when a cell to print is itself a button. */
import {useEffect,useRef,useState} from "react";
import {Printer} from "lucide-react";
import {printDocument} from "../print/PrintPreview";
import {sectionsOf} from "../print/print-page";
import type {Cell,Column,Section} from "../print/print-doc";

type Words=(string|null|undefined|false)[];
const said=(x?:Words)=>{const out=(x??[]).filter((v):v is string=>!!v);return out.length?out:undefined;};
/** Tables with at least one real line; a form in front of the page is not part of its list. */
const tablesIn=(root:Element|null|undefined)=>[...root?.querySelectorAll("table")??[]].filter(t=>!t.closest("dialog,[role=dialog]")&&!!t.querySelector("tbody tr>:nth-child(2)"));
const nameOf=(t:HTMLTableElement)=>(t.caption??t.closest("section,.cx-card")?.querySelector("h2,h3,h4"))?.textContent?.trim()||undefined;
const blank=(c:Cell)=>c===""||c===null||c===undefined;
/** A column without a single value held only buttons. */
function withoutButtons(s:Section):Section{
 if(s.type!=="table"||!s.rows.length)return s;
 const keep=s.columns.map((_,i)=>s.rows.some(r=>!blank(r[i])));
 const pick=<X,>(r:X[])=>r.filter((_,i)=>keep[i]!==false);
 return {...s,columns:pick(s.columns as Column[]),rows:s.rows.map(pick),...(s.totals?{totals:s.totals.map(pick)}:{})};
}
export function PrintShownButton({lang,title,scope,filters,warnings,hideEmpty,className="button-secondary"}:{lang:"en"|"fr";title:string;/** The part of the page that holds the button and its tables (a CSS selector of an element around the button). */scope:string;
 /** What the reader had chosen. */filters?:Words;/** In words on the paper: the list is not whole. */warnings?:Words;/** No button at all on a page without a list. */hideEmpty?:boolean;className?:string}){
 const fr=lang==="fr",mark=useRef<HTMLSpanElement>(null),[any,setAny]=useState(false);
 useEffect(()=>{
  const root=mark.current?.closest(scope);if(!root)return;
  const look=()=>setAny(tablesIn(root).length>0);look();
  const watch=new MutationObserver(look);watch.observe(root,{childList:true,subtree:true});
  return ()=>watch.disconnect();
 },[scope]);
 const print=()=>{
  const tables=tablesIn(mark.current?.closest(scope));
  const sections=tables.flatMap(t=>sectionsOf(t).map((s):Section=>withoutButtons(s.type==="table"?{...s,title:tables.length>1?nameOf(t):undefined}:s)));
  if(sections.length)printDocument({kind:"list",title,filters:said(filters),warnings:said(warnings),sections,record:{kind:"REGISTER_PRINT",title}},lang);
 };
 return <span ref={mark} style={{display:"contents"}}>{(any||!hideEmpty)&&<button type="button" className={className} disabled={!any} title={any?undefined:fr?"Rien à imprimer dans cette liste pour l’instant.":"Nothing to print in this list yet."} aria-haspopup="dialog" onClick={print} data-print-shown=""><Printer aria-hidden="true"/><span>{fr?"Imprimer la liste":"Print list"}</span></button>}</span>;
}
