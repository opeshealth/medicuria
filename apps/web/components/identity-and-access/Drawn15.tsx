"use client";
/**
 * Pieces of the administration and IT drawing (docs/drawings/15-administration-it.html), emitting the drawing's own class names
 * (cx-head, cx-card, cx-chips, cx-bar, cx-search, cx-tb, listtools) inside <Dw15>, which loads the scoped copy of its CSS.
 * Nothing here decides anything: rows, states and actions come from the screen that uses it.
 */
import {Download,Printer,Search,type LucideIcon} from "lucide-react";
import {createContext,useContext,useId,useMemo,useState,type ReactNode} from "react";
import {Dw15} from "../drawn/Dw15";
import {printRegister} from "../print/print-register";
import css from "./drawn15.module.css";

export {Dw15};
type Lang="en"|"fr";
const W={en:{search:"Search this list",searchLabel:"Search",sort:"Sort",asListed:"As listed",byName:"By name",all:"All",export:"Export",print:"Print list",nothing:"Nothing here."},
 fr:{search:"Chercher",searchLabel:"Chercher",sort:"Trier",asListed:"Ordre initial",byName:"Par nom",all:"Tous",export:"Exporter",print:"Imprimer la liste",nothing:"Rien ici."}} as const;

/** The drawing's page head: icon tile, title, one line, and the page actions on the right. */
/** True when a working screen is shown under a drawn page, which already carries the page heading: its own heading is then kept for screen readers only. */
const UnderDrawnPage=createContext(false);
export function UnderDrawnHeading({children}:{children:ReactNode}){return <UnderDrawnPage.Provider value={true}>{children}</UnderDrawnPage.Provider>;}

export function DrawnHead({icon:Icon,id,title,sub,acts}:{icon:LucideIcon;id:string;title:string;sub?:string;acts?:ReactNode}){
 if(useContext(UnderDrawnPage))return <><h2 id={id} className="visually-hidden">{title}</h2>{acts&&<div className="cx-acts">{acts}</div>}</>;
 return <div className="cx-head"><div className="cx-title"><span className="cx-mark"><Icon aria-hidden="true"/></span><div><h1 id={id}>{title}</h1>{sub&&<p>{sub}</p>}</div></div>
  {acts&&<div className="cx-acts">{acts}</div>}</div>;
}

export function RowButton({icon:Icon,label,onClick,disabled,primary}:{icon:LucideIcon;label:string;onClick:()=>void;disabled?:boolean;primary?:boolean}){
 return <button type="button" className={(primary?"button-primary":"button-secondary")+" b "+css.rowBtn} disabled={disabled} onClick={onClick}><Icon aria-hidden="true" className={css.ico}/><span>{label}</span></button>;
}

export type DrawnRow={key:string;cells:ReactNode[];text:string;state:string;csv:string[]};

/** Status chips with counts, search, sort, the table, and Export and Print list: the drawing's list screen. */
export function DrawnList({lang,name,cols,rows,stateLabel,emptyText}:{lang:Lang;name:string;cols:string[];rows:DrawnRow[];stateLabel:(s:string)=>string;emptyText?:string}){
 const t=W[lang];const [tab,setTab]=useState("");const [q,setQ]=useState("");const [sort,setSort]=useState("");const uid=useId();
 const states=useMemo(()=>[...new Set(rows.map(r=>r.state))],[rows]);
 const active=tab&&states.includes(tab)?tab:"";
 const term=q.trim().toLowerCase();
 let shown=rows.filter(r=>(!active||r.state===active)&&(!term||r.text.toLowerCase().includes(term)));
 if(sort==="name")shown=[...shown].sort((a,b)=>a.text.localeCompare(b.text));
 const exportCsv=()=>{
  const esc=(v:string)=>{const x=/^[=+\-@]/.test(v)?"'"+v:v;return '"'+x.replace(/"/g,'""')+'"';};
  const body=[cols,...shown.map(r=>r.csv)].map(r=>r.map(esc).join(";")).join("\r\n");
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+body],{type:"text/csv;charset=utf-8"}));a.download=name+".csv";a.click();URL.revokeObjectURL(a.href);
 };
 /** The rows as they are filtered, in the words of the exported file; a column without a heading holds only buttons. */
 const printList=()=>printRegister({title:name,filters:[active&&stateLabel(active),q.trim()].filter(Boolean),table:{columns:cols.slice(0,shown[0].csv.length),rows:shown.map(r=>r.csv)}},lang);
 return <>
  <div className="cx-card cx-list">
   {states.length>1&&<div className="cx-chips" role="group" aria-label={name}>
    {[["",t.all,rows.length] as const,...states.map(s=>[s,stateLabel(s),rows.filter(r=>r.state===s).length] as const)].map(([k,l,n])=>
     <button key={k||"all"} type="button" aria-pressed={active===k} onClick={()=>setTab(k)}>{l}<em>{n}</em></button>)}
   </div>}
   <div className="cx-bar fil">
    <label className="cx-search"><Search aria-hidden="true" className={css.ico}/><input id={uid+"q"} type="search" value={q} maxLength={80} placeholder={t.search} aria-label={t.searchLabel} onChange={e=>setQ(e.target.value)}/></label>
    <label className="fsel">{t.sort}<select value={sort} onChange={e=>setSort(e.target.value)}><option value="">{t.asListed}</option><option value="name">{t.byName}</option></select></label>
    <span className="cx-count">{shown.length} / {rows.length}</span>
    <button type="button" className={"button-secondary b "+css.rowBtn} disabled={!shown.length} aria-haspopup="dialog" onClick={printList}><Printer aria-hidden="true" className={css.ico}/><span>{t.print}</span></button>
   </div>
   {shown.length?<div className="cx-tb"><table className="list-rows"><caption className="visually-hidden">{name}</caption>
    <thead><tr>{cols.map((c,i)=><th key={i} scope="col">{c}</th>)}</tr></thead>
    <tbody>{shown.map(r=><tr key={r.key}>{r.cells.map((c,i)=><td key={i} data-l={cols[i]}><div>{c}</div></td>)}</tr>)}</tbody></table></div>
    :<div className="cx-empty" role="status"><span>{emptyText??t.nothing}</span></div>}
  </div>
  <div className="listtools">
   <button type="button" className={"button-secondary b "+css.rowBtn} disabled={!shown.length} onClick={exportCsv}><Download aria-hidden="true" className={css.ico}/><span>{t.export}</span></button>
  </div>
 </>;
}
