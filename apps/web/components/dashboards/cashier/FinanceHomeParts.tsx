"use client";
// The drawn blocks shared by the three billing homes (FINAL-cashier.html): welcome card with three actions, figure tiles, cards, worded
// lists (table.list-rows), task tiles, drawer lines and the three chart shapes (bars, ring, columns). Presentation only.
import Link from "next/link";
import type {ReactNode} from "react";
import {ArrowRight,ChevronRight,CircleCheck,Info} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {frenchRoleTitle} from "../../../lib/app-shell/role-titles-fr.mjs";
import {fill,initials,type Lang,type Src,type T,type Who} from "./finance-home";
import styles from "./cashier-home.module.css";

export {styles};
type Tone="ok"|"warn"|"urg"|"";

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
 const own=who?.job?(lang==="fr"?frenchRoleTitle(who.job)??who.job:who.job):null;
 const line=[[own||job,who?.department||dept].filter(Boolean).join(" | "),day].filter(Boolean).join(" · ");
 return <div className={styles.top}>
  <header className={styles.greet} data-finance-welcome><span>{t.welcome}</span><b className={styles.greetName}>{who?.name||"—"}</b>
   <span className={styles.greetLine} suppressHydrationWarning>{line}</span></header>
  <nav className={styles.three} aria-label={t.actions} data-home-actions lang={lang}>
   {actions.map(a=>{const I=a.icon,cls=(a.primary?"button-primary ":"button-secondary ")+styles.act;
    return a.href?<Link key={a.key} href={a.href} className={cls} data-primary={a.primary?"true":undefined} data-finance-action={a.key} onClick={e=>workspaceNavigationIntent(e,a.href!)}><I aria-hidden="true"/>{a.label}</Link>
     :<button key={a.key} type="button" className={cls} disabled title={a.title} data-primary={a.primary?"true":undefined} data-finance-action={a.key}><I aria-hidden="true"/>{a.label}</button>;})}
  </nav>
 </div>;
}

export type Kpi={key:string;label:string;value:string|number|null;sub?:string;icon:LucideIcon;tone?:Tone;href?:string;why?:string};
/** Four figure tiles. An unknown figure shows "—" with the reason, never 0. */
export function Kpis({items,t}:{items:Kpi[];t:T}){
 return <ul className={styles.kpis} aria-label={t.figures} data-finance-figures>{items.map(k=>{const I=k.icon;
  const body=<><span className={styles.kpiIcon}><I aria-hidden="true"/></span><div><small>{k.label}</small><b>{k.value===null?"—":k.value}</b><small>{k.value===null?k.why:k.sub}</small></div></>;
  const cls=styles.kpi+" "+(k.tone?styles[k.tone]:"");
  return <li key={k.key} data-finance-figure={k.key}>{k.href?<Link href={k.href} className={cls} onClick={e=>workspaceNavigationIntent(e,k.href!)}>{body}</Link>:<div className={cls}>{body}</div>}</li>;})}</ul>;
}

/** A drawn card: title, "View all" when the list has a page, the body. */
export function Card({id,title,href,t,children,className,sub}:{id:string;title:string;href?:string;t:T;children:ReactNode;className?:string;sub?:string}){
 return <section className={styles.card+(className?" "+className:"")} aria-labelledby={"fh-"+id} data-finance-card={id}>
  <div className={styles.between}><h2 id={"fh-"+id}>{title}</h2>{href&&<Link href={href} className={"button-secondary "+styles.viewAll} onClick={e=>workspaceNavigationIntent(e,href)}><ArrowRight aria-hidden="true"/>{t.viewAll}</Link>}</div>
  {sub&&<small>{sub}</small>}
  {children}
 </section>;
}
/** A chart card as drawn (chart()): title, small line under it, the chart. */
export function Chart({id,title,sub,children,wide}:{id:string;title:string;sub:string;children:ReactNode;wide?:boolean}){
 return <section className={styles.card+(wide?" "+styles.wide:"")} aria-labelledby={"fh-"+id} data-finance-chart={id}><h2 id={"fh-"+id}>{title}</h2><small>{sub}</small>{children}</section>;
}

/** The state of a read inside its block: loading, refused or failed (with Try again). */
export function ReadState({phase,t,onRetry}:{phase:Src["phase"];t:T;onRetry:()=>void}){
 if(phase==="ready")return null;
 return <p className={styles.state} role="status" aria-busy={phase==="loading"||undefined}>{stateWhy(phase,t)}
  {phase==="failed"&&<> · <button type="button" className={styles.retry} onClick={onRetry}>{t.retry}</button></>}</p>;
}
export function Empty({text}:{text:string}){return <div className={styles.empty}><CircleCheck aria-hidden="true"/><b>{text}</b></div>;}
export function Soon({text}:{text:string}){return <p className={styles.soon}><Info aria-hidden="true"/><span>{text}</span></p>;}

export type Col={key:string;label:string;num?:boolean};
/** A drawn list (table.list-rows): header row, one row per item, worded row actions. */
export function Rows({caption,cols,rows,empty}:{caption:string;cols:Col[];rows:{key:string;cells:ReactNode[]}[];empty:string}){
 if(!rows.length)return <Empty text={empty}/>;
 return <table className={"list-rows "+styles.tb}><caption className="visually-hidden">{caption}</caption>
  <thead><tr>{cols.map(c=><th key={c.key} scope="col" className={c.num?styles.n:undefined}>{c.label}</th>)}</tr></thead>
  <tbody>{rows.map(r=><tr key={r.key}>{r.cells.map((c,k)=><td key={cols[k].key} data-l={cols[k].label} className={cols[k].num?styles.n:undefined}>{c}</td>)}</tr>)}</tbody></table>;
}
export function Person({name,sub}:{name:string;sub?:string}){
 return <div className={styles.who}><span className={styles.av} aria-hidden="true">{initials(name)}</span><span><b>{name}</b>{sub&&<small>{sub}</small>}</span></div>;
}
export function Pill({text,tone}:{text:string;tone:"ok"|"warn"|"urg"}){return <span className={styles.pill+" "+(tone==="warn"?"":styles[tone])}>{text}</span>;}
export function RowLink({href,icon:I,label}:{href?:string;icon:LucideIcon;label:string}){
 return <Go href={href} className={"button-primary "+styles.rowAct}><I aria-hidden="true"/><span>{label}</span></Go>;
}

export type Task={key:string;icon:LucideIcon;title:string;sub:string;href?:string;tone?:Tone};
/** Task tiles (alerts, to do, closing the day): icon, title over detail, chevron. */
export function Tiles({items,empty}:{items:Task[];empty:string}){
 if(!items.length)return <Empty text={empty}/>;
 return <ul className={styles.tiles}>{items.map(x=>{const I=x.icon;const cls=styles.tile+" "+(x.tone?styles[x.tone]:"");
  const body=<><span className={styles.tileIcon}><I aria-hidden="true"/></span><div><b>{x.title}</b><small>{x.sub}</small></div><ChevronRight aria-hidden="true"/></>;
  return <li key={x.key} data-finance-task={x.key}>{x.href?<Link href={x.href} className={cls} onClick={e=>workspaceNavigationIntent(e,x.href!)}>{body}</Link>:<div className={cls}>{body}</div>}</li>;})}</ul>;
}
export function Line({a,b,total}:{a:string;b:string;total?:boolean}){return <div className={styles.line+(total?" "+styles.t:"")}><span>{a}</span><b>{b}</b></div>;}

export type Point=[string,number];
const pct=(v:number,m:number)=>Math.round(v/Math.max(1,m)*100);
/** Horizontal bars (hbars): name, bar in the drawn palette, value. */
export function Bars({list,show,t}:{list:Point[];show:(v:number)=>string;t:T}){
 if(!list.length)return <p className={styles.g}>{t.nothingYet}</p>;
 const m=Math.max(1,...list.map(x=>x[1]));
 return <div role="list">{list.map(([n,v],k)=><div role="listitem" key={n} className={styles.bar2}><span>{n}</span><i aria-hidden="true"><b className={styles["c"+(k%9)]} style={{width:pct(v,m)+"%"}}/></i><em>{show(v)}</em></div>)}</div>;
}
/** The ring (donut): drawn in SVG (the drawing's conic gradient, flat), the total in the middle, a legend with value and share. */
export function Ring({list,label,show,short,unit,t}:{list:Point[];label:string;show:(v:number)=>string;short:string;unit:string;t:T}){
 if(!list.length)return <p className={styles.g}>{t.nothingYet}</p>;
 const l=list.slice(0,9),total=l.reduce((s,x)=>s+x[1],0)||1,R=69.5,C=2*Math.PI*R;let at=0;
 return <div className={styles.donut}><div className={styles.ring} role="img" aria-label={label+": "+l.map(([n,v])=>n+" "+show(v)).join(", ")}>
   <svg viewBox="0 0 170 170" aria-hidden="true">{l.map(([n,v],k)=>{const len=v/total*C,el=<circle key={n} cx="85" cy="85" r={R} fill="none" strokeWidth="31" className={styles["s"+k]}
    strokeDasharray={len+" "+(C-len)} strokeDashoffset={-at} transform="rotate(-90 85 85)"/>;at+=len;return el;})}</svg>
   <div className={styles.ringMid}><b>{short}</b><small>{unit}</small></div></div>
  <ul className={styles.legend}>{l.map(([n,v],k)=><li key={n}><i className={styles["c"+k]} aria-hidden="true"/><span>{n}</span><b>{show(v)}</b><em>{Math.round(v/total*100)}%</em></li>)}</ul></div>;
}
/** Columns (last 7 days): today, the last column, is darker. */
export function Columns({list,label,short,show}:{list:Point[];label:string;short:(v:number)=>string;show:(v:number)=>string}){
 const m=Math.max(1,...list.map(x=>x[1]));
 return <div className={styles.cols} role="img" aria-label={label+": "+list.map(([n,v])=>n+" "+show(v)).join(", ")}>{list.map(([n,v],k)=><div key={n+k} className={k===list.length-1?styles.now:undefined}>
  <em>{v?short(v):""}</em><i><b style={{height:pct(v,m)+"%"}}/></i><span>{n}</span></div>)}</div>;
}
export const plural=(one:string,many:string,n:number)=>fill(n===1?one:many,n);
/** Why a figure is unknown: loading, refused, failed, or its module (insurance) not switched on. */
export function stateWhy(phase:string,t:T){return phase==="loading"?t.loading:phase==="failed"?t.failed:phase==="off"?t.insuranceOff:t.denied;}
