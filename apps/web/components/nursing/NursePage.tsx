"use client";
/**
 * The parts every drawn nurse screen shares (3-nurse.html / FINAL-nurse.html, 13 Dec 2026): the page head with its icon tile,
 * the list card's tools (search, "n of t", filter chips with counts), a sortable column head, the print row and the chart cards.
 * Only layout lives here: each screen passes its own real rows, words and actions. Styles: nurse-page.module.css.
 * LEGACY: drawn nurse screens now use NurseKit.tsx (the drawing's own class names inside Dw3Page). This file stays only for screens outside a drawn
 * wrapper (the bed board, observation capture, triage assessment, the dose and medication workbenches, the triage queue); delete it with
 * nurse-page.module.css when the last of them is converted.
 */
import type {ReactNode} from "react";
import {ArrowLeft,ArrowUpDown,Search,type LucideIcon} from "lucide-react";
import styles from "./nurse-page.module.css";
import nurse from "../dashboards/nurse/nurse.module.css";

export type DrawnLang="en"|"fr";
export const DRAWN_TEXT={
 en:{search:"Search this list",of:"{n} of {t}",all:"All",notYet:"Not available yet",printLater:"Printing this sheet is not available yet."},
 fr:{search:"Rechercher dans cette liste",of:"{n} sur {t}",all:"Tous",notYet:"Pas encore disponible",printLater:"L’impression de cette feuille n’est pas encore disponible."},
} as const;
export const drawnStyles=styles;
export const listClass="list-rows "+styles.list;

export function DrawnPage({children,className,...rest}:{children:ReactNode;className?:string}&Record<`data-${string}`,string|boolean|undefined>){
 return <div className={className?styles.page+" "+className:styles.page} {...rest}>{children}</div>;
}

/** Drawn .g4head: the 46px icon tile, the 23px title with its one-line purpose, and the page's own actions on the right.
 *  back: the words of the drawn "Back" button some pages put before the tile (My workday, Help); it returns to the page before. */
export function DrawnHead({icon:Icon,title,sub,children,back}:{icon:LucideIcon;title:ReactNode;sub?:ReactNode;children?:ReactNode;back?:string}){
 return <header className={styles.head} data-drawn-head="">
  {back?<button type="button" className={"button-secondary "+styles.back} onClick={()=>{if(window.history.length>1)window.history.back();else window.location.assign("/workforce");}}><ArrowLeft aria-hidden="true"/>{back}</button>:null}
  <span className={styles.tile} aria-hidden="true"><Icon/></span>
  <div className={styles.titles}><h1>{title}</h1>{sub?<p>{sub}</p>:null}</div>
  {children?<div className={styles.headActs}>{children}</div>:null}
 </header>;
}
export const headAction=styles.headAct;

/** count null: the drawn chip whose list has no data behind it yet: shown with "—"; pressable, and the page says its list is not connected. */
export type Chip={id:string;label:string;count:number|null};
/** Drawn .nur-tools: the search box and "n of t" on one line, then the filter chips with their counts.
 *  total null: the list has not been read, so no figure is given ("0 of 0" would say it is empty). */
export function ListTools({lang,query,onQuery,shown,total,chips,chip,onChip,label}:{lang:DrawnLang;query:string;onQuery:(q:string)=>void;shown:number;total:number|null;chips?:Chip[];chip?:string;onChip?:(id:string)=>void;label?:string}){
 const t=DRAWN_TEXT[lang];
 return <div data-drawn-tools="">
  <div className={styles.bar}>
   <label className={styles.search}><Search aria-hidden="true"/><input type="search" placeholder={t.search} aria-label={label??t.search} value={query} onChange={e=>onQuery(e.target.value)}/></label>
   <span className={styles.count} role="status">{total===null?"":t.of.replace("{n}",String(shown)).replace("{t}",String(total))}</span>
  </div>
  {chips&&chips.length>0&&onChip?<div className={styles.chips} role="group" aria-label={label??t.search}>
   {chips.map(c=>c.count===null?/* enable-nurse-2: on; the list behind it says it is not connected */<button key={c.id} type="button" className={styles.chip} aria-pressed={(chip??"all")===c.id} aria-label={c.label+" · "+t.notYet} onClick={()=>onChip(c.id)}><span>{c.label}</span><em aria-hidden="true">—</em></button>
    :<button key={c.id} type="button" className={styles.chip} aria-pressed={(chip??"all")===c.id} onClick={()=>onChip(c.id)}><span>{c.label}</span><em>{c.count}</em></button>)}
  </div>:null}
 </div>;
}

/** A sortable column head of the drawn list: the words and the arrows icon in one quiet button. */
export function SortHead({label,on,dir,onSort}:{label:string;on:boolean;dir:"asc"|"desc";onSort:()=>void}){
 return <th scope="col" aria-sort={on?(dir==="asc"?"ascending":"descending"):"none"}><button type="button" className={styles.sortBtn} onClick={onSort}>{label}<ArrowUpDown aria-hidden="true"/></button></th>;
}

/** Drawn .cx-pages: the strip under every list (empty while the list fits one page). */
export function ListFoot({children}:{children?:ReactNode}){return <div className={styles.pages}>{children}</div>;}

/** Drawn .cx-row.end: documents to print come before the charts. */
export function PrintRow({children,start}:{children:ReactNode;start?:boolean}){return <div className={styles.printRow} data-start={start||undefined}>{children}</div>;}
export const printButton="button-secondary "+styles.printBtn;

/** Drawn .cx-grid2 with its two .cx-card charts; the palette indexes come from the nurse home. */
export function ChartGrid({children,...rest}:{children:ReactNode}&Record<`data-${string}`,string|boolean|undefined>){return <div className={styles.charts+" "+nurse.drawn} {...rest}>{children}</div>;}
export function ChartCard({title,sub,children}:{title:string;sub?:string;children:ReactNode}){return <section className={styles.chartCard}><h2>{title}</h2>{sub?<small>{sub}</small>:null}{children}</section>;}
export function NotYet({lang}:{lang:DrawnLang}){return <p className={styles.notYet}>{DRAWN_TEXT[lang].notYet}</p>;}

/** Text match used by every drawn list search. */
export const matches=(query:string,...parts:(string|null|undefined)[])=>{const q=query.trim().toLowerCase();return !q||parts.some(p=>(p??"").toLowerCase().includes(q));};
export const ofText=(lang:DrawnLang,n:number,total:number)=>DRAWN_TEXT[lang].of.replace("{n}",String(n)).replace("{t}",String(total));
export const listIn=styles.listIn;
