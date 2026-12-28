"use client";
// The drawn blocks shared by the three billing homes (FINAL-cashier.html): welcome card with three actions, figure tiles, cards, worded
// lists (table.list-rows), task tiles, drawer lines and the three chart shapes (bars, ring, columns). Presentation only.
import Link from "next/link";
import type {ReactNode} from "react";
import {ArrowRight,ChevronRight,CircleCheck,Info} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {departmentName,jobTitle} from "../../../lib/service-names";
import {fill,initials,type Lang,type Src,type T,type Who} from "./finance-home";
import {useHomeSeal} from "../../../lib/nursing/home-seal";
import {Dw1} from "../../drawn/Dw1"; // the drawing's own sheet first: the overrides below come after it
import "../../billing-and-cashier/cx/cx-overrides.css";

/* total-cashier (13 Dec 2026): the homes use the drawing's own CSS (cx.module.css, copied from 1-cashier-billing-finance.html); the old
 * cashier-home.module.css is deleted by owner order. The names the three homes use map to the drawing's classes. */
export const styles:Record<string,string>={home:"cx-home",grid3:"cx-grid3",grid2:"cx-grid2",quick:"cx-quick",qa:"",cat:"cx-cat",g:"m",note:"cx-note",warn:"warn",ok:"ok",urg:"urg",n:"n",wide:"wide",now:"now"};
/** The drawing's chart palette (PALETTE in 1-cashier-billing-finance.html), the same list as cx/Kit.tsx. */
const PALETTE=["var(--navy)","var(--chart-blue)","var(--chart-green)","var(--chart-ochre)","var(--chart-violet)","var(--danger)","var(--chart-teal-deep)","var(--chart-brown)","var(--control-border)"];
type Tone="ok"|"warn"|"urg"|"";

/** The page of a home, as drawn: the hospital's own seal large and faint behind it, the cards flat glass over the seal. The shell's own mark
 * stays off a page that carries data-seal-home. No seal until the hospital profile is read. */
export function HomePage({name,children}:{name:string;children:ReactNode}){
 const seal=useHomeSeal();
 return <Dw1><div className={styles.home+(seal.on?" mc-glass":"")} style={seal.style} data-finance-home={name} data-seal-home={seal.on?"":undefined}>{children}</div></Dw1>;
}

function Go({href,className,children,title,data}:{href?:string;className:string;children:ReactNode;title?:string;data?:string}){
 if(!href)return <span className={className} title={title} data-finance-action={data} aria-disabled="true">{children}</span>;
 return <Link href={href} className={className} title={title} data-finance-action={data} onClick={e=>workspaceNavigationIntent(e,href)}>{children}</Link>;
}

/** A link that moves inside the workspace the way the menu does. */
export function NavLink({href,className,children,data}:{href:string;className:string;children:ReactNode;data?:string}){
 return <Link href={href} className={className} data-finance-link={data} onClick={e=>workspaceNavigationIntent(e,href)}>{children}</Link>;
}
export type HeroAction={key:string;label:string;icon:LucideIcon;href?:string;primary?:boolean;title?:string};
/** Welcome card (about 380px) and the three large actions beside it, as drawn. An action whose page is not open is a disabled button. */
export function Hero({who,job,dept,day,lang,actions,t}:{who?:Who;job:string;dept:string;day:string;lang:Lang;actions:HeroAction[];t:T}){
 const own=who?.job?jobTitle(who.job,lang):null;
 const line=[[own||job,departmentName(who?.department??null,lang)||dept].filter(Boolean).join(" | "),day].filter(Boolean).join(" · ");
 return <div className="cx-top">
  <header className="cx-greet" data-finance-welcome><span>{t.welcome}</span><b>{who?.name||"—"}</b>
   <span className="m" suppressHydrationWarning>{line}</span></header>
  <nav className="cx-three" aria-label={t.actions} data-home-actions lang={lang}>
   {actions.map(a=>{const I=a.icon,cls=(a.primary?"button-primary":"button-secondary");
    return a.href?<Link key={a.key} href={a.href} className={cls} data-primary={a.primary?"true":undefined} data-finance-action={a.key} onClick={e=>workspaceNavigationIntent(e,a.href!)}><I aria-hidden="true"/>{a.label}</Link>
     :<button key={a.key} type="button" className={cls} disabled title={a.title} data-primary={a.primary?"true":undefined} data-finance-action={a.key}><I aria-hidden="true"/>{a.label}</button>;})}
  </nav>
 </div>;
}

export type Kpi={key:string;label:string;value:string|number|null;sub?:string;icon:LucideIcon;tone?:Tone;href?:string;why?:string};
/** Four figure tiles. An unknown figure shows "—" with the reason, never 0. */
export function Kpis({items,t}:{items:Kpi[];t:T}){
 return <div className="cx-kpis" role="group" aria-label={t.figures} data-finance-figures>{items.map(k=>{const I=k.icon;
  const body=<><span aria-hidden="true"><I/></span><div><small>{k.label}</small><b>{k.value===null?"—":k.value}</b><small>{k.value===null?k.why:k.sub}</small></div></>;
  const cls="cx-kpi"+(k.tone?" "+k.tone:"");
  return k.href?<Link key={k.key} data-finance-figure={k.key} href={k.href} className={cls} onClick={e=>workspaceNavigationIntent(e,k.href!)}>{body}</Link>:<div key={k.key} data-finance-figure={k.key} className={cls}>{body}</div>;})}</div>;
}

/** A drawn card: title, "View all" when the list has a page, the body. */
export function Card({id,title,href,t,children,className,sub}:{id:string;title:string;href?:string;t:T;children:ReactNode;className?:string;sub?:string}){
 return <section className={"cx-card"+(className?" "+className:"")} aria-labelledby={"fh-"+id} data-finance-card={id}>
  <div className={"cx-row between"}><h2 id={"fh-"+id}>{title}</h2>{href&&<Link href={href} className="button-secondary" onClick={e=>workspaceNavigationIntent(e,href)}><ArrowRight aria-hidden="true"/>{t.viewAll}</Link>}</div>
  {sub&&<small>{sub}</small>}
  {children}
 </section>;
}
/** A chart card as drawn (chart()): title, small line under it, the chart. */
export function Chart({id,title,sub,children,wide}:{id:string;title:string;sub:string;children:ReactNode;wide?:boolean}){
 return <section className={"cx-card"+(wide?" "+"wide":"")} aria-labelledby={"fh-"+id} data-finance-chart={id}><h2 id={"fh-"+id}>{title}</h2><small>{sub}</small>{children}</section>;
}

/** The state of a read inside its block: loading, refused or failed (with Try again). While it loads it keeps the room of what is coming, so the page does not move. */
export function ReadState({phase,t,onRetry,room="10rem"}:{phase:Src["phase"];t:T;onRetry:()=>void;room?:string}){
 if(phase==="ready")return null;
 return <p className="m" role="status" aria-busy={phase==="loading"||undefined} style={phase==="loading"?{minBlockSize:room}:undefined}>{stateWhy(phase,t)}
  {phase==="failed"&&<> · <button type="button" className="button-secondary" onClick={onRetry}>{t.retry}</button></>}</p>;
}
export function Empty({text}:{text:string}){return <div className="cx-empty"><CircleCheck aria-hidden="true"/><b>{text}</b></div>;}
export function Soon({text}:{text:string}){return <p className="cx-note"><Info aria-hidden="true"/><span>{text}</span></p>;}

export type Col={key:string;label:string;num?:boolean};
/** A drawn list (table.list-rows): header row, one row per item, worded row actions. */
export function Rows({caption,cols,rows,empty}:{caption:string;cols:Col[];rows:{key:string;cells:ReactNode[]}[];empty:string}){
 if(!rows.length)return <Empty text={empty}/>;
 return <table className={"list-rows "+"cx-tb"}><caption className="visually-hidden">{caption}</caption>
  <thead><tr>{cols.map(x=><th key={x.key} scope="col" className={x.num?"n":undefined}>{x.label}</th>)}</tr></thead>
  <tbody>{rows.map(r=><tr key={r.key}>{r.cells.map((x,k)=><td key={cols[k].key} data-l={cols[k].label} className={cols[k].num?"n":undefined}>{x}</td>)}</tr>)}</tbody></table>;
}
export function Person({name,sub}:{name:string;sub?:string}){
 return <div className="cx-who"><span className="cx-av" aria-hidden="true">{initials(name)}</span><span><b>{name}</b>{sub&&<small>{sub}</small>}</span></div>;
}
export function Pill({text,tone}:{text:string;tone:"ok"|"warn"|"urg"|"info"|"off"}){return <span className={"pill "+tone}>{text}</span>;}
export function RowLink({href,icon:I,label}:{href?:string;icon:LucideIcon;label:string}){
 return <Go href={href} className="button-primary"><I aria-hidden="true"/><span>{label}</span></Go>;
}

export type Task={key:string;icon:LucideIcon;title:string;sub:string;href?:string;tone?:Tone};
/** Task tiles (alerts, to do, closing the day): icon, title over detail, chevron. */
export function Tiles({items,empty}:{items:Task[];empty:string}){
 if(!items.length)return <Empty text={empty}/>;
 return <div className="cx-tiles">{items.map(x=>{const I=x.icon;const cls="cx-tile"+(x.tone?" "+x.tone:"");
  const body=<><span aria-hidden="true"><I/></span><div><b>{x.title}</b><small>{x.sub}</small></div><ChevronRight aria-hidden="true"/></>;
  return x.href?<Link key={x.key} data-finance-task={x.key} href={x.href} className={cls} onClick={e=>workspaceNavigationIntent(e,x.href!)}>{body}</Link>:<div key={x.key} data-finance-task={x.key} className={cls}>{body}</div>;})}</div>;
}
export function Line({a,b,total}:{a:string;b:string;total?:boolean}){return <div className={"cx-line"+(total?" "+"t":"")}><span>{a}</span><b>{b}</b></div>;}

export type Point=[string,number];
const pct=(v:number,m:number)=>Math.round(v/Math.max(1,m)*100);
/** Horizontal bars (hbars): name, bar in the drawn palette, value. */
export function Bars({list,show,t}:{list:Point[];show:(v:number)=>string;t:T}){
 if(!list.length)return <p className="m">{t.nothingYet}</p>;
 const m=Math.max(1,...list.map(x=>x[1]));
 return <div role="list">{list.map(([n,v],k)=><div role="listitem" key={n} className="cx-bar2"><span>{n}</span><i aria-hidden="true"><b style={{width:pct(v,m)+"%",background:PALETTE[k%9]}}/></i><em>{show(v)}</em></div>)}</div>;
}
/** The ring (donut): drawn in SVG (the drawing's conic gradient, flat), the total in the middle, a legend with value and share. */
export function Ring({list,label,show,short,unit,t}:{list:Point[];label:string;show:(v:number)=>string;short:string;unit:string;t:T}){
 if(!list.length)return <p className="m">{t.nothingYet}</p>;
 const l=list.slice(0,9),total=l.reduce((s,x)=>s+x[1],0)||1;let at=0;
 const stops=l.map(([,v],k)=>{const a=at;at+=v/total*100;return `${PALETTE[k]} ${a}% ${at}%`;}).join(",");
 return <div className="cx-donut"><div className="ring" style={{background:`conic-gradient(${stops})`}} role="img" aria-label={label+": "+l.map(([n,v])=>n+" "+show(v)).join(", ")}><div><b>{short}</b><small>{unit}</small></div></div>
  <ul>{l.map(([n,v],k)=><li key={n}><i style={{background:PALETTE[k]}} aria-hidden="true"/><span>{n}</span><b>{show(v)}</b><em>{Math.round(v/total*100)}%</em></li>)}</ul></div>;
}
/** Columns (last 7 days): today, the last column, is darker. */
export function Columns({list,label,short,show}:{list:Point[];label:string;short:(v:number)=>string;show:(v:number)=>string}){
 const m=Math.max(1,...list.map(x=>x[1]));
 return <div className="cx-cols" role="img" aria-label={label+": "+list.map(([n,v])=>n+" "+show(v)).join(", ")}>{list.map(([n,v],k)=><div key={n+k} className={k===list.length-1?"now":undefined}>
  <em>{v?short(v):""}</em><i><b style={{height:pct(v,m)+"%"}}/></i><span>{n}</span></div>)}</div>;
}
export const plural=(one:string,many:string,n:number)=>fill(n===1?one:many,n);
/** Why a figure is unknown: loading, refused, failed, or its module (insurance) not switched on. */
export function stateWhy(phase:string,t:T){return phase==="loading"?t.loading:phase==="failed"?t.failed:phase==="off"?t.insuranceOff:phase==="billingOff"?t.billingOff:phase==="shift"?t.noWorkTime:t.denied;}
