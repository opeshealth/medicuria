"use client";
/**
 * The parts every drawn nurse screen shares, written with the drawing's own class names (3-nurse.html, <NURX> and the home): the page head
 * (.cx-head > .cx-title > .cx-mark), the list card's tools (.nur-tools: .cx-bar with .cx-search and .cx-count, .cx-chips with counts),
 * a sortable column head (.cx-tb th button), the strip under a list (.cx-pages), the print row (.cx-row.end), the chart cards
 * (.cx-grid2 > .cx-card), the count tiles (.cx-kpis > .cx-kpi), the side tiles (.cx-tiles > .cx-tile) and the state pill.
 * Every one must sit inside <Dw3Page> (components/nursing/Dw3Page.tsx): the drawing's sheet, scoped to .dw-3, styles these names and resets
 * the plain tags around them. Only layout lives here: each screen passes its own real rows, words and actions.
 * Deviations from the drawing (AGENTS.md section 6) are in nurse-dw3.module.css.
 */
import {useEffect,useState,type ReactNode} from "react";
import {ArrowLeft,ArrowUpDown,ChevronLeft,ChevronRight,Search,type LucideIcon} from "lucide-react";
import headStyles from "./nurse-head.module.css";

export type DrawnLang="en"|"fr";
export const DRAWN_TEXT={
 en:{search:"Search this list",of:"{n} of {t}",all:"All",previous:"Previous",next:"Next",page:"Page {p} / {n}",pages:"Pages of this list",notYet:"Not available yet",printLater:"Printing this sheet is not available yet."},
 fr:{search:"Rechercher dans cette liste",of:"{n} sur {t}",all:"Tous",previous:"Précédent",next:"Suivant",page:"Page {p} / {n}",pages:"Pages de cette liste",notYet:"Pas encore disponible",printLater:"L’impression de cette feuille n’est pas encore disponible."},
} as const;

export const cx=(...names:(string|false|null|undefined)[])=>names.filter(Boolean).join(" ");

/** The drawing's class names for the places screens still compose by hand. */
export const kit={
 page:"",
 card:"cx-card",
 listCard:"cx-card",
 section:"cx-card",
 kpis:"cx-kpis",
 kpi:"cx-kpi",
 tiles:"cx-tiles",
 tile:"cx-tile",
 bar:"cx-bar",
 search:"cx-search",
 count:"cx-count",
 chips:"cx-chips",
 chip:"",
 row:"cx-row",
 rowEnd:"cx-row end",
 note:"cx-note",
 grid2:"cx-grid2",
 grid3:"cx-grid3",
 who:"cx-who",
 av:"cx-av",
} as const;
/** table.list-rows cx-tb: the drawn list table. */
export const listClass="list-rows cx-tb";
export const listIn="";
export const headAction="";
export const printButton="button-secondary";

export type Tone="ok"|"warn"|"urg"|"rou";
/** Drawn .pill: the state word in its colour. The colour comes from the stored status the screen passes, never from the words. */
export function Pill({tone,icon,children,...rest}:{tone?:Tone;icon?:ReactNode;children:ReactNode}&Record<`data-${string}`,string|boolean|undefined>){
 return <span className={cx("pill",tone)} {...rest}>{icon}{children}</span>;
}

/** Drawn .cx-head: the 46px icon tile, the title with its one-line purpose, and the page's own actions on the right.
 *  back: the words of the drawn "Back" button some pages put before the tile; it returns to the page before. */
export function DrawnHead({icon:Icon,title,sub,children,back}:{icon:LucideIcon;title:ReactNode;sub?:ReactNode;children?:ReactNode;back?:string}){
 return <header className={"cx-head "+headStyles.head} data-drawn-head="">
  {back?<button type="button" className="button-secondary" onClick={()=>{if(window.history.length>1)window.history.back();else window.location.assign("/workforce");}}><ArrowLeft aria-hidden="true"/><span>{back}</span></button>:null}
  <div className="cx-title"><span className="cx-mark" aria-hidden="true"><Icon/></span><div><h1>{title}</h1>{sub?<p>{sub}</p>:null}</div></div>
  {children?<div className="cx-acts">{children}</div>:null}
 </header>;
}

/** count null: the drawn chip whose list has no data behind it yet: shown with a dash; pressable, and the page says its list is not connected. */
export type Chip={id:string;label:string;count:number|null};
/** Drawn .nur-tools: the search box and "n of t" on one line, then the filter chips with their counts.
 *  total null: the list has not been read, so no figure is given ("0 of 0" would say it is empty). */
export function ListTools({lang,query,onQuery,shown,total,chips,chip,onChip,label}:{lang:DrawnLang;query:string;onQuery:(q:string)=>void;shown:number;total:number|null;chips?:Chip[];chip?:string;onChip?:(id:string)=>void;label?:string}){
 const t=DRAWN_TEXT[lang];
 return <div className="nur-tools" data-drawn-tools="">
  <div className="cx-bar">
   <label className="cx-search"><Search aria-hidden="true"/><input type="search" placeholder={t.search} aria-label={label??t.search} value={query} onChange={e=>onQuery(e.target.value)}/></label>
   <span className="cx-count" role="status">{total===null?"":t.of.replace("{n}",String(shown)).replace("{t}",String(total))}</span>
  </div>
  {chips&&chips.length>0&&onChip?<div className="cx-chips" role="group" aria-label={label??t.search}>
   {chips.map(c=>c.count===null?/* enable-nurse-2: on; the list behind it says it is not connected */<button key={c.id} type="button" aria-pressed={(chip??"all")===c.id} aria-label={c.label+" — "+t.notYet} onClick={()=>onChip(c.id)}><span>{c.label}</span><em aria-hidden="true">—</em></button>
    :<button key={c.id} type="button" aria-pressed={(chip??"all")===c.id} onClick={()=>onChip(c.id)}><span>{c.label}</span><em>{c.count}</em></button>)}
  </div>:null}
 </div>;
}

/** A sortable column head of the drawn list: the words and the arrows icon in one quiet button. */
export function SortHead({label,on,dir,onSort}:{label:string;on:boolean;dir:"asc"|"desc";onSort:()=>void}){
 return <th scope="col" aria-sort={on?(dir==="asc"?"ascending":"descending"):"none"}><button type="button" onClick={onSort}>{label}<ArrowUpDown aria-hidden="true"/></button></th>;
}

/** The drawn page length of every list. */
const PAGE_ROWS=8;
export type ListPaging={page:number;pages:number;onPage:(page:number)=>void};
/** The rows of the page shown and what ListFoot needs to turn it. view: whatever chooses the rows (search, chip, tab); a new one starts at page 1.
 *  A list that got shorter shows its last page, never an empty one. */
export function usePages<R>(rows:readonly R[],view=""):{part:R[];foot:ListPaging}{
 const [page,setPage]=useState(0);
 useEffect(()=>{setPage(0);},[view]);
 const pages=Math.max(1,Math.ceil(rows.length/PAGE_ROWS)),at=Math.min(page,pages-1);
 return {part:rows.slice(at*PAGE_ROWS,at*PAGE_ROWS+PAGE_ROWS),foot:{page:at,pages,onPage:setPage}};
}
/** Drawn .cx-pages: the strip under every list: Previous, "Page 1 / 3" and Next (empty while the list fits one page). */
export function ListFoot({children,lang="en",paging}:{children?:ReactNode;lang?:DrawnLang;paging?:ListPaging}){
 const t=DRAWN_TEXT[lang];
 if(!paging||paging.pages<2)return <div className="cx-pages">{children}</div>;
 const {page,pages,onPage}=paging;
 return <nav className="cx-pages" aria-label={t.pages}>{children}
  <button type="button" className="button-secondary" disabled={page===0} onClick={()=>onPage(page-1)}><ChevronLeft aria-hidden="true"/><span>{t.previous}</span></button>
  <span role="status">{t.page.replace("{p}",String(page+1)).replace("{n}",String(pages))}</span>
  <button type="button" className="button-secondary" disabled={page>=pages-1} onClick={()=>onPage(page+1)}><span>{t.next}</span><ChevronRight aria-hidden="true"/></button>
 </nav>;
}

/** Drawn .cx-row.end: documents to print come before the charts. */
export function PrintRow({children,start}:{children:ReactNode;start?:boolean}){return <div className={cx("cx-row",!start&&"end")}>{children}</div>;}

/** Drawn .cx-grid2 with its two .cx-card charts; the palette indexes come from the charts themselves. */
export function ChartGrid({children,...rest}:{children:ReactNode}&Record<`data-${string}`,string|boolean|undefined>){return <div className="cx-grid2" {...rest}>{children}</div>;}
export function ChartCard({title,sub,children}:{title:string;sub?:string;children:ReactNode}){return <section className="cx-card"><h2>{title}</h2>{sub?<small>{sub}</small>:null}{children}</section>;}
export function NotYet({lang}:{lang:DrawnLang}){return <p className="g">{DRAWN_TEXT[lang].notYet}</p>;}

/** Text match used by every drawn list search. */
export const matches=(query:string,...parts:(string|null|undefined)[])=>{const q=query.trim().toLowerCase();return !q||parts.some(p=>(p??"").toLowerCase().includes(q));};
export const ofText=(lang:DrawnLang,n:number,total:number)=>DRAWN_TEXT[lang].of.replace("{n}",String(n)).replace("{t}",String(total));
