"use client";
/**
 * Building blocks of the list pages the owner drew for the stock office (7-stock-office.html) and imaging (8-imaging.html), 13 December 2026.
 * Markup copied from the drawings (head with icon, count tiles, chips or tabs, list card with search, count, table and pages, cards).
 * Nothing here reads or decides anything. A drawn block whose data no service gives yet keeps its drawn place and shows one honest line;
 * a drawn button whose step has no service yet keeps its place, cannot be pressed and says why. No number is ever made up.
 */
import Link from "next/link";
import {useRef,type ComponentType,type ReactNode,type SVGProps} from "react";
import {CircleCheck,Search} from "lucide-react";
import css from "./drawn-work.module.css";

export {css as drawnCss};
export type Icon=ComponentType<SVGProps<SVGSVGElement>>;
export type Lang="en"|"fr";
export type Tone="rou"|"ok"|"warn"|"urg"|"info";
export const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");

/** Drawn page head. stock: the icon in a tile beside the title (.cx-head); imaging: the icon before the title (.ph). */
export function Head({icon:I,title,sub,actions,variant}:{icon:Icon;title:ReactNode;sub?:ReactNode;actions?:ReactNode;variant:"stock"|"imaging"}){
 return <div className={css.head} data-drawn-head="">
  <div className={css.title}>
   {variant==="stock"&&<span className={css.mark} aria-hidden="true"><I/></span>}
   <div><h1>{variant==="imaging"&&<I className={css.inlineIcon} aria-hidden="true"/>}{title}</h1>{sub&&<p>{sub}</p>}</div>
  </div>
  {actions&&<div className={css.acts}>{actions}</div>}
 </div>;
}

/** A drawn button whose step has no service yet: it keeps its drawn place, cannot be pressed and says why. */
export function NotBuilt({icon:I,label,why,primary,row}:{icon?:Icon;label:string;why:string;primary?:boolean;row?:boolean}){
 return <button type="button" className={cx(primary?"button-primary":"button-secondary",row?css.rowBtn:css.btn)} disabled title={why} aria-description={why}>{I&&<I aria-hidden="true"/>}<span>{label}</span></button>;
}
/** A drawn button that opens a page. */
export function GoButton({href,icon:I,label,primary,row,onClick}:{href:string;icon?:Icon;label:string;primary?:boolean;row?:boolean;onClick?:()=>void}){
 return <Link href={href} onClick={onClick} className={cx(primary?"button-primary":"button-secondary",row?css.rowBtn:css.btn)}>{I&&<I aria-hidden="true"/>}<span>{label}</span></Link>;
}

export type Kpi={key:string;icon:Icon;label:string;value:ReactNode;sub?:ReactNode;tone?:"ok"|"warn"|"urg";href?:string};
/** Drawn .cx-kpis: icon circle, label, figure, line. A figure that was not read shows "—". */
export function Kpis({items,label}:{items:Kpi[];label:string}){
 return <ul className={css.kpis} aria-label={label}>{items.map(k=>{const body=<><span className={css.kpiIcon} aria-hidden="true"><k.icon/></span><div><small>{k.label}</small><b>{k.value}</b>{k.sub&&<small>{k.sub}</small>}</div></>;
  const cls=cx(css.kpi,k.tone==="ok"&&css.toneOk,k.tone==="warn"&&css.toneWarn,k.tone==="urg"&&css.toneUrg);
  return <li key={k.key}>{k.href?<Link className={cls} href={k.href}>{body}</Link>:<div className={cls}>{body}</div>}</li>;})}</ul>;
}
/** Drawn imaging .tiles: icon, figure, label. */
export function Tiles({items,label}:{items:Kpi[];label:string}){
 return <ul className={css.tiles} aria-label={label}>{items.map(k=>{const body=<><k.icon aria-hidden="true"/><b>{k.value}</b><span>{k.label}</span></>;
  return <li key={k.key}>{k.href?<Link className={css.tile} href={k.href}>{body}</Link>:<div className={css.tile}>{body}</div>}</li>;})}</ul>;
}

/** Drawn card with its h2 (and icon on the imaging drawing). */
export function Card({title,icon:I,id,actions,flush,children}:{title:ReactNode;icon?:Icon;id:string;actions?:ReactNode;flush?:boolean;children:ReactNode}){
 return <section className={cx(css.card,flush&&css.flush)} aria-labelledby={id}>
  <div className={css.cardHead}><h2 id={id}>{I&&<I aria-hidden="true"/>}{title}</h2>{actions}</div>{children}
 </section>;
}

/** The one honest line where the drawing shows rows or figures that no service gives yet. */
export function Empty({children,icon=true}:{children:ReactNode;icon?:boolean}){
 return <p className={css.empty} role="status">{icon&&<CircleCheck aria-hidden="true"/>}<b>{children}</b></p>;
}
export function Line({children}:{children:ReactNode}){return <p className={css.line} role="status">{children}</p>;}

export type Chip={key:string;label:string;count?:number};
/** Stock office chips (.cx-chips): label with its count; Urgent and Back-order are views of the same rows. */
export function Chips({items,active,onChange,label,disabled}:{items:Chip[];active:string;onChange:(k:string)=>void;label:string;disabled?:boolean}){
 return <div className={css.chips} role="group" aria-label={label}>{items.map(c=><button key={c.key} type="button" className={css.chip} aria-pressed={active===c.key} disabled={disabled} onClick={()=>onChange(c.key)}>{c.label}{c.count!==undefined&&<em>{c.count}</em>}</button>)}</div>;
}
/** Imaging status tabs (.tabs): "Label n". */
export function Tabs({items,active,onChange,label,disabled}:{items:Chip[];active:string;onChange:(k:string)=>void;label:string;disabled?:boolean}){
 return <div className={css.tabs} role="group" aria-label={label}>{items.map(c=><button key={c.key} type="button" className={css.tab} aria-pressed={active===c.key} disabled={disabled} onClick={()=>onChange(c.key)}>{c.label}{c.count!==undefined&&<b>{c.count}</b>}</button>)}</div>;
}

/** Drawn search box ("Search this list"). */
export function SearchBox({value,onChange,label,disabled}:{value:string;onChange:(v:string)=>void;label:string;disabled?:boolean}){
 return <label className={css.search}><Search aria-hidden="true"/><input type="search" value={value} onChange={e=>onChange(e.target.value)} placeholder={label} aria-label={label} disabled={disabled}/></label>;
}

/** A drawn table: the global table.list-rows, a caption for screen readers and data-label for the phone cards. */
export function Table({caption,cols,rows,numeric=[]}:{caption:string;cols:string[];rows:{key:string;cells:ReactNode[]}[];numeric?:number[]}){
 const ref=useRef<HTMLDivElement>(null);
 return <div className={cx("list-rows-wrap",css.tableWrap)} ref={ref}><table className={cx("list-rows",css.table)}>
  <caption className="visually-hidden">{caption}</caption>
  <thead><tr>{cols.map((c,i)=><th key={i} scope="col" className={numeric.includes(i)?css.num:undefined}>{c||<span className="visually-hidden">{caption}</span>}</th>)}</tr></thead>
  <tbody>{rows.map(r=><tr key={r.key}>{r.cells.map((c,i)=><td key={i} data-label={cols[i]||undefined} data-action={cols[i]?undefined:""} className={numeric.includes(i)?css.num:undefined}>{c}</td>)}</tr>)}</tbody>
 </table></div>;
}

/** Imaging pager: "Showing a–b of n" and numbered pages. */
export function Pager({page,pages,shown,total,onPage,lang}:{page:number;pages:number;shown:[number,number];total:number;onPage:(n:number)=>void;lang:Lang}){
 return <div className={css.pager}><span>{total?(lang==="fr"?`Affichage ${shown[0]}–${shown[1]} sur ${total}`:`Showing ${shown[0]}–${shown[1]} of ${total}`):(lang==="fr"?"0 enregistrement":"0 records")}</span>
  <span>{Array.from({length:pages},(_,i)=><button key={i} type="button" aria-current={page===i+1?"page":undefined} aria-label={(lang==="fr"?"Page ":"Page ")+(i+1)} onClick={()=>onPage(i+1)}>{i+1}</button>)}</span></div>;
}

/** Drawn flat bars (label, bar, figure). Only figures that were read. */
export function Bars({data,label}:{data:[string,number][];label:string}){
 const max=Math.max(1,...data.map(d=>d[1]));
 return <ul className={css.bars} aria-label={label}>{data.map(([k,n])=><li key={k}><span>{k}</span><i style={{inlineSize:Math.round(n/max*100)+"%"}} aria-hidden="true"/><b>{n}</b></li>)}</ul>;
}
/** Drawn flat columns (figure, column, label). */
export function Cols({data,label}:{data:[string,number][];label:string}){
 const max=Math.max(1,...data.map(d=>d[1]));
 return <ul className={css.cols} aria-label={label}>{data.map(([k,n])=><li key={k}><b>{n}</b><i style={{blockSize:Math.round(n/max*110)+2+"px"}} aria-hidden="true"/><span>{k}</span></li>)}</ul>;
}

export type PageText={title:string;sub:string;actions?:string[];kpis?:string[];chips?:string[];tabs?:string[];filters?:string[];lists?:{title?:string;cols:string[]}[];cards?:string[];empty?:string;missing:string};
export type PageSpec={icon:Icon;actionIcons?:Icon[];kpiIcons?:Icon[];en:PageText;fr:PageText};

/**
 * A drawn page whose data no service gives yet: the drawn head and actions, count tiles, chips, list cards with their drawn columns and the
 * drawn cards, each with one honest line. The chips have no counts because nothing was read.
 */
export function SpecPage({spec,lang,variant,notBuilt,extra}:{spec:PageSpec;lang:Lang;variant:"stock"|"imaging";notBuilt:string;extra?:ReactNode}){
 const t=spec[lang];
 const missing=(lang==="fr"?"Pas encore disponible : ":"Not available yet: ")+t.missing;
 return <div className={css.page}>
  <Head variant={variant} icon={spec.icon} title={t.title} sub={t.sub} actions={t.actions?.length?t.actions.map((a,i)=><NotBuilt key={a} icon={spec.actionIcons?.[i]} label={a} why={notBuilt} primary={i===t.actions!.length-1}/>):undefined}/>
  {t.kpis&&<Kpis label={t.title} items={t.kpis.map((k,i)=>({key:k,icon:spec.kpiIcons?.[i]??spec.icon,label:k,value:"—"}))}/>}
  {extra}
  {t.tabs&&<Tabs label={t.title} items={t.tabs.map(c=>({key:c,label:c}))} active={t.tabs[0]} disabled onChange={()=>undefined}/>}
  {(t.lists??[{cols:[]}]).map((l,i)=><section key={i} className={cx(css.card,css.flush)} aria-label={l.title??t.title}>
   {l.title&&<div className={css.bar}><h2 className={css.cardTitle}>{l.title}</h2></div>}
   {i===0&&(t.chips||t.filters)&&<div className={css.bar}>
    {t.chips&&<SearchBox disabled value="" onChange={()=>undefined} label={lang==="fr"?"Rechercher dans cette liste":"Search this list"}/>}
    {t.filters?.map(f=><label key={f} className={css.filter}>{f}<select className={css.select} disabled title={missing} value=""><option value="">{lang==="fr"?"Tout":"All"}</option></select></label>)}
   </div>}
   {i===0&&t.chips&&<Chips label={t.title} items={t.chips.map(c=>({key:c,label:c}))} active={t.chips[0]} disabled onChange={()=>undefined}/>}
   {l.cols.length>0&&<Table caption={l.title??t.title} cols={l.cols} rows={[]}/>}
   <Empty>{i===0&&t.empty?t.empty+". ":""}{missing}</Empty>
  </section>)}
  {t.cards?.length?<div className={css.grid2}>{t.cards.map((c,i)=><Card key={c} id={"drawn-card-"+i} title={c}><Line>{missing}</Line></Card>)}</div>:null}
 </div>;
}
