"use client";
// The blocks every drawn billing page is made of (owner's drawing 1-cashier-billing-finance.html, cx-* rules): card, list card with search,
// count and filter chips, person cell, state pill, shortcut row, honest "not built yet" line, horizontal bars and the ring. Presentation only:
// the pages pass rows they read from the billing service; amounts are the server's minor units, shown in the hospital's currency format.
import {createContext,useContext,type ReactNode} from "react";
import {createPortal} from "react-dom";
import {ChevronLeft,ChevronRight,Info,Search} from "lucide-react";
import {decimalsFor} from "../../lib/billing-and-cashier/amount";
import {formatMinor} from "../../lib/billing-and-cashier/format";
import {useBilling} from "./ui";
import drawn from "./drawn.module.css";

const W={en:{search:"Search",of:"of",all:"All",nothing:"Nothing yet",previous:"Previous",next:"Next",page:"Page"},fr:{search:"Rechercher",of:"sur",all:"Tous",nothing:"Rien pour l’instant",previous:"Précédent",next:"Suivant",page:"Page"}};
export const kitWords=(lang:string)=>lang==="fr"?W.fr:W.en;

/** Pages outside the billing frame (insurance) pass their own lang; billing pages take it from the billing context.
 * A drawn card: title, optional small line, body. */
export function DCard({id,title,sub,action,children,wide}:{id:string;title:string;sub?:string;action?:ReactNode;children:ReactNode;wide?:boolean}){
 return <section className={drawn.card+(wide?" "+drawn.wide:"")} aria-labelledby={id}>
  <div className={drawn.cardHead}><h2 id={id}>{title}</h2>{action}</div>{sub&&<small className={drawn.small}>{sub}</small>}{children}</section>;
}
/** Two drawn cards side by side (charts), one column on phones. */
export function DGrid({children}:{children:ReactNode}){return <div className={drawn.grid2}>{children}</div>;}

/** A filter chip; its count is shown only when it is a real total (a number the service gave), never a count of the rows read so far. */
export type Chip={key:string;label:string;count?:number};
/** The drawn list card: search box and "n of m" over the chips, then the list (table.list-rows). */
export function DList({id,label,query,onQuery,shown,total,chips,chip,onChip,children,tools,lang:own}:{id:string;label:string;query?:string;onQuery?:(q:string)=>void;shown:number;total:number;
 chips?:Chip[];chip?:string;onChip?:(k:string)=>void;children:ReactNode;tools?:ReactNode;lang?:string}){
 const ctx=useBilling();const w=kitWords(own??ctx.lang);
 return <section className={drawn.card+" "+drawn.list} aria-label={label} data-drawn-list={id}>
  <div className={drawn.bar}>
   {onQuery&&<label className={drawn.search}><Search aria-hidden="true"/><span className="visually-hidden">{w.search}</span>
    <input type="search" value={query??""} onChange={e=>onQuery(e.target.value)} placeholder={w.search}/></label>}
   {tools}<span className={drawn.count} aria-live="polite">{shown} {w.of} {total}</span></div>
  {chips&&chips.length>0&&<div className={drawn.chipRow} role="group" aria-label={label}>{chips.map(c=><button key={c.key} type="button" aria-pressed={chip===c.key} onClick={()=>onChip?.(c.key)}>{c.label}{c.count!==undefined&&<em>{c.count}</em>}</button>)}</div>}
  {children}
 </section>;
}
/** Patient (or person) cell: initials, name over a small line. */
export function Who({name,sub}:{name:string;sub?:string}){
 const ini=name.split(/\s+/).filter(Boolean).map(x=>x[0]).slice(0,2).join("").toUpperCase()||"—";
 return <div className={drawn.who}><span className={drawn.av} aria-hidden="true">{ini}</span><span><b>{name||"—"}</b>{sub&&<small>{sub}</small>}</span></div>;
}
export function StatePill({text,tone}:{text:string;tone:"ok"|"warn"|"urg"}){return <span className={drawn.pill+(tone==="ok"?" "+drawn.ok:tone==="urg"?" "+drawn.urg:"")}>{text}</span>;}
/** The drawn row of shortcut buttons ("Draft invoices: 1"). */
export function DShortcuts({items}:{items:{key:string;label:string;onClick:()=>void}[]}){
 return items.length?<div className={drawn.shortcuts}>{items.map(i=><button key={i.key} type="button" className="button-secondary" onClick={i.onClick}>{i.label}</button>)}</div>:null;
}
/** A drawn block whose data has no service yet: said plainly, never filled with an example. */
export function NotBuilt({text}:{text:string}){return <p className={drawn.notBuilt}><Info aria-hidden="true"/><span>{text}</span></p>;}

export type Point=[string,number];
const pct=(v:number,m:number)=>Math.round(v/Math.max(1,m)*100);
/** Amount (minor units) in one currency, in the hospital's format; "—" while the currency's decimals are not known. */
export function useMinor(){
 const {lang,digits,currencyName}=useBilling();
 return (minor:number,currency:string)=>{const d=decimalsFor(digits,currency);return d===null?"—":formatMinor(minor,d,currencyName(currency),lang);};
}
/** Horizontal bars: name, bar in the drawn palette, value. */
export function DBars({list,show,lang:own}:{list:Point[];show:(v:number)=>string;lang?:string}){
 const ctx=useBilling();
 if(!list.length)return <p className={drawn.g}>{kitWords(own??ctx.lang).nothing}</p>;
 const m=Math.max(1,...list.map(x=>x[1]));
 return <div role="list">{list.map(([n,v],k)=><div role="listitem" key={n} className={drawn.bar2}><span>{n}</span><i aria-hidden="true"><b className={drawn["c"+(k%6)]} style={{width:pct(v,m)+"%"}}/></i><em>{show(v)}</em></div>)}</div>;
}
/** The ring: drawn in SVG, flat; the total in the middle; legend with value and share. */
export function DRing({list,label,show,short,unit,lang:own}:{list:Point[];label:string;show:(v:number)=>string;short:string;unit:string;lang?:string}){
 const ctx=useBilling();
 if(!list.length)return <p className={drawn.g}>{kitWords(own??ctx.lang).nothing}</p>;
 const l=list.slice(0,6),total=l.reduce((s,x)=>s+x[1],0)||1,R=69.5,C=2*Math.PI*R;let at=0;
 return <div className={drawn.donut}><div className={drawn.ring} role="img" aria-label={label+": "+l.map(([n,v])=>n+" "+show(v)).join(", ")}>
   <svg viewBox="0 0 170 170" aria-hidden="true">{l.map(([n,v],k)=>{const len=v/total*C,el=<circle key={n} cx="85" cy="85" r={R} fill="none" strokeWidth="31" className={drawn["s"+k]}
    strokeDasharray={len+" "+(C-len)} strokeDashoffset={-at} transform="rotate(-90 85 85)"/>;at+=len;return el;})}</svg>
   <div className={drawn.ringMid}><b>{short}</b><small>{unit}</small></div></div>
  <ul className={drawn.legend}>{l.map(([n,v],k)=><li key={n}><i className={drawn["c"+k]} aria-hidden="true"/><span>{n}</span><b>{show(v)}</b><em>{Math.round(v/total*100)}%</em></li>)}</ul></div>;
}
/** A short figure for the ring's middle: 14 k, 2.6 M. */
export function shortMinor(minor:number,digits:number|null){if(digits===null)return "—";const v=minor/10**digits;return v>=1e6?(v/1e6).toFixed(1)+" M":v>=1000?Math.round(v/1000)+" k":String(Math.round(v));}
/** The drawn search bar and state chips on their own, for a screen that keeps its own section around the list. */
export function DFilter({label,query,onQuery,shown,total,chips,chip,onChip,lang:own}:{label:string;query:string;onQuery:(q:string)=>void;shown:number;total:number;
 chips?:Chip[];chip?:string;onChip?:(k:string)=>void;lang?:string}){
 const ctx=useBilling();const w=kitWords(own??ctx.lang);
 return <div data-drawn-filter>
  <div className={drawn.bar}><label className={drawn.search}><Search aria-hidden="true"/><span className="visually-hidden">{w.search} · {label}</span>
   <input type="search" value={query} onChange={e=>onQuery(e.target.value)} placeholder={w.search}/></label>
   <span className={drawn.count} aria-live="polite">{shown} {w.of} {total}</span></div>
  {chips&&chips.length>0&&<div className={drawn.chipRow} role="group" aria-label={label}>{chips.map(c=><button key={c.key} type="button" aria-pressed={chip===c.key} onClick={()=>onChip?.(c.key)}>{c.label}{c.count!==undefined&&<em>{c.count}</em>}</button>)}</div>}
 </div>;
}
/** "Load more" under a list read in pages: the next read asks the service for a larger page. */
export function LoadMore({onClick,busy,lang:own}:{onClick:()=>void;busy?:boolean;lang?:string}){
 const ctx=useBilling();const fr=(own??ctx.lang)==="fr";
 return <div className={drawn.loadMore}><button type="button" className="button-secondary" disabled={busy} onClick={onClick}>{fr?"Afficher plus":"Load more"}</button></div>;
}

/** The drawn page head's action place (cx-acts, right of the page name). The billing frame owns it; a screen puts its drawn head actions there
 * with <HeadActions>. Outside the frame (no place yet) the actions stay at the top of the screen. */
export const HeadSlot=createContext<HTMLElement|null>(null);
export function HeadActions({children}:{children:ReactNode}){
 const el=useContext(HeadSlot);
 return el?createPortal(children,el):<div className={drawn.shortcuts}>{children}</div>;
}
/** The drawn note (cx-note): plain, amber (warn), red (urg) or green (ok). */
export function DNote({tone,icon,children}:{tone?:"warn"|"urg"|"ok";icon?:ReactNode;children:ReactNode}){
 return <p className={drawn.dnote+(tone?" "+drawn[tone]:"")}>{icon??<Info aria-hidden="true"/>}<span>{children}</span></p>;
}
/** The drawn label and value lines (cx-line): Help's steps, a list of differences. */
export function DLines({list}:{list:[ReactNode,ReactNode][]}){
 return <dl className={drawn.lines}>{list.map(([a,b],k)=><div key={k}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>;
}
/** The drawn column chart (cx-cols): one column per point, its value above and its name under it; the last one darker when "now" is set. */
export function DCols({list,show,label,now}:{list:Point[];show:(v:number)=>string;label:string;now?:boolean}){
 const ctx=useBilling();
 if(!list.length)return <p className={drawn.g}>{kitWords(ctx.lang).nothing}</p>;
 const m=Math.max(1,...list.map(x=>x[1]));
 return <div className={drawn.cols} role="img" aria-label={label+": "+list.map(([n,v])=>n+" "+show(v)).join(", ")}>{list.map(([n,v],k)=><div key={n+k} className={now&&k===list.length-1?drawn.now:undefined} aria-hidden="true">
  <em>{v?show(v):""}</em><i><b style={{height:Math.max(v?2:0,pct(v,m))+"%"}}/></i><span>{n}</span></div>)}</div>;
}
/** The drawn tabs (cx-tabs): the open one underlined in navy. */
export function DTabs({label,tabs,value,onChange}:{label:string;tabs:{key:string;label:string}[];value:string;onChange:(k:string)=>void}){
 return <div className={drawn.dtabs} role="tablist" aria-label={label}>{tabs.map(x=><button key={x.key} type="button" role="tab" aria-selected={value===x.key} tabIndex={value===x.key?0:-1} onClick={()=>onChange(x.key)}
  onKeyDown={e=>{const i=tabs.findIndex(t=>t.key===value),n=e.key==="ArrowRight"?(i+1)%tabs.length:e.key==="ArrowLeft"?(i+tabs.length-1)%tabs.length:-1;if(n>=0){e.preventDefault();onChange(tabs[n].key);}}}>{x.label}</button>)}</div>;
}
/** The drawn pages under a list (cx-pages): Previous, "Page n of m", Next. The list is already read whole; this only pages what is shown. */
export function DPager({page,pages,onPage,lang:own}:{page:number;pages:number;onPage:(p:number)=>void;lang?:string}){
 const ctx=useBilling();const w=kitWords(own??ctx.lang);
 if(pages<=1)return null;
 return <nav className={drawn.pages} aria-label={w.page}><button type="button" className="button-secondary" disabled={page<=1} onClick={()=>onPage(page-1)}><ChevronLeft aria-hidden="true"/>{w.previous}</button>
  <span aria-live="polite">{w.page} {page} {w.of} {pages}</span>
  <button type="button" className="button-secondary" disabled={page>=pages} onClick={()=>onPage(page+1)}><ChevronRight aria-hidden="true"/>{w.next}</button></nav>;
}
/** The drawn empty list (cx-empty). */
export function DEmpty({children}:{children:ReactNode}){return <p className={drawn.dempty}>{children}</p>;}
