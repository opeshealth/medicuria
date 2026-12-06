"use client";
import {useId,type ReactNode,type ComponentType} from "react";
import Link from "next/link";
import {ArrowRight,CircleAlert,CircleCheck,CloudOff,LoaderCircle,Lock,LogIn} from "lucide-react";
import styles from "./kit.module.css";

type Icon=ComponentType<{"aria-hidden"?:boolean|"true";size?:number}>;
export type Tone="urgent"|"warning"|"good"|"info";
export type Span=3|4|6|8|12;

/** Responsive 12-column page grid: one column on a phone, two on a tablet, the given span from 1200px. */
export function DashboardGrid({children,label}:{children:ReactNode;label?:string}){
 return <div className={styles.grid} aria-label={label} role={label?"group":undefined}>{children}</div>;
}

/** A titled section. headingLevel keeps the page outline correct (h2 under the page h1 by default). */
export function Panel({title,description,icon:I,action,tone,span=12,headingLevel=2,id,children}:{
 title:string;description?:string;icon?:Icon;action?:ReactNode;tone?:"urgent";span?:Span;headingLevel?:2|3;id?:string;children:ReactNode;
}){
 const H=headingLevel===3?"h3":"h2";const generated=useId();const hid=(id??generated)+"-title";
 return <section className={styles.panel} data-span={span} data-tone={tone} aria-labelledby={hid} id={id}>
  <div className={styles.panelHead}><div><H id={hid}>{I&&<I aria-hidden="true"/>}{title}</H>{description&&<p className={styles.panelDescription}>{description}</p>}</div>{action}</div>
  {children}
 </section>;
}

/** A link or button styled as a secondary panel action. */
export function PanelAction({href,onClick,icon:I,children}:{href?:string;onClick?:()=>void;icon?:Icon;children:ReactNode}){
 const body=<>{I&&<I aria-hidden="true"/>}{children}</>;
 return href?<Link className={styles.action} href={href}>{body}</Link>:<button type="button" className={styles.action} onClick={onClick}>{body}</button>;
}

/** Wrap StatTiles in TileList so they form a list with a responsive grid. */
export function TileList({children,label}:{children:ReactNode;label?:string}){
 return <ul className={styles.tiles} aria-label={label}>{children}</ul>;
}

/**
 * One figure with its label. Pass value only when the read succeeded; otherwise pass state so a failure never reads as zero.
 * tone="urgent" must come with words in badge, never colour alone.
 */
export function StatTile({label,value,hint,icon:I,tone,badge,href,linkLabel,state,meter}:{
 label:string;value?:ReactNode;hint?:string;icon?:Icon;tone?:Tone;badge?:string;href?:string;linkLabel?:string;state?:StateProps;
 /** Flat fill bar for a share of a whole (beds occupied of in service). Words stay in value/hint; the bar is a supplement. */
 meter?:{now:number;max:number};
}){
 return <li className={styles.tile} data-tone={tone}>
  <h3 className={styles.tileLabel}>{I&&<I aria-hidden="true"/>}{label}</h3>
  {state?<StateMessage {...state}/>:<p className={styles.tileValue}>{value}</p>}
  {meter&&!state&&meter.max>0&&<Meter now={meter.now} max={meter.max} tone={tone}/>}
  {badge&&<span className={styles.badge} data-tone={tone}>{badge}</span>}
  {hint&&<p className={styles.tileHint}>{hint}</p>}
  {href&&linkLabel&&<Link href={href}>{linkLabel}<ArrowRight aria-hidden="true"/></Link>}
 </li>;
}

export function Badge({tone,children}:{tone?:Tone;children:ReactNode}){
 return <span className={styles.badge} data-tone={tone}>{children}</span>;
}

export type Column<Row>={key:string;label:string;numeric?:boolean;render:(row:Row)=>ReactNode};
/** Accessible table; scrolls inside its frame on narrow screens, or stacks rows into labelled blocks with stackOnPhone. */
export function WorklistTable<Row>({caption,columns,rows,rowKey,rowTone,stackOnPhone=true,clinical=false,state}:{
 caption:string;columns:Column<Row>[];rows:Row[];rowKey:(row:Row)=>string;rowTone?:(row:Row)=>Tone|undefined;stackOnPhone?:boolean;clinical?:boolean;state?:StateProps;
}){
 if(state)return <StateMessage {...state}/>;
 return <div className={styles.tableWrap} data-stack={stackOnPhone||undefined} tabIndex={0} role="region" aria-label={caption}>
  <table className={styles.table} role="table" data-clinical={clinical||undefined}>
   <caption>{caption}</caption>
   <thead role="rowgroup"><tr role="row">{columns.map(c=><th role="columnheader" key={c.key} scope="col" data-numeric={c.numeric||undefined}>{c.label}</th>)}</tr></thead>
   <tbody role="rowgroup">{rows.map(row=><tr role="row" key={rowKey(row)} data-tone={rowTone?.(row)}>{columns.map(c=><td role="cell" key={c.key} data-label={c.label} data-numeric={c.numeric||undefined}>{c.render(row)}</td>)}</tr>)}</tbody>
  </table>
 </div>;
}

export type StateKind="loading"|"empty"|"unavailable"|"error"|"denied"|"login";
export type StateProps={kind:StateKind;title?:string;message:string;action?:ReactNode};
const STATE_ICON:Record<StateKind,Icon>={loading:LoaderCircle,empty:CircleCheck,unavailable:CloudOff,error:CircleAlert,denied:Lock,login:LogIn};
/**
 * Explicit non-data state. "empty" only after a successful read; a failed read is "unavailable" or "error", never empty.
 * Uses role=status (polite); errors use role=alert.
 */
export function StateMessage({kind,title,message,action}:StateProps){
 const I=STATE_ICON[kind];
 return <div className={styles.state} data-kind={kind} role={kind==="error"?"alert":"status"} aria-busy={kind==="loading"||undefined}>
  <I aria-hidden="true"/><div>{title&&<strong>{title}</strong>}<p>{message}</p>{action}</div>
 </div>;
}

/** Thin flat share bar, decorative: the figure it shows must also be written as text next to it. */
export function Meter({now,max,tone}:{now:number;max:number;tone?:Tone}){
 const pct=max>0?Math.max(0,Math.min(100,Math.round(now/max*100))):0;
 return <span className={styles.meter} data-tone={tone} aria-hidden="true"><span style={{width:pct+"%"}}/></span>;
}

export type PriorityItem={key:string;title:string;meta?:string;tone?:Tone;badge?:string;href?:string;actionLabel?:string;icon?:Icon};
/**
 * Short list of what needs doing next: one row per item with its status words and a single next action.
 * Pass state (never an empty array) when the read failed; an empty successful read shows the empty message with an optional action.
 */
export function PriorityList({label,items,state,empty}:{label:string;items:PriorityItem[];state?:StateProps;empty?:StateProps}){
 if(state)return <StateMessage {...state}/>;
 if(!items.length)return empty?<StateMessage {...empty}/>:null;
 return <ul className={styles.priority} aria-label={label}>
  {items.map(it=>{const I=it.icon;return <li key={it.key} data-tone={it.tone}>
   {I&&<I aria-hidden="true"/>}
   <div><strong>{it.title}</strong>{it.meta&&<span>{it.meta}</span>}</div>
   {it.badge&&<Badge tone={it.tone}>{it.badge}</Badge>}
   {it.href&&it.actionLabel&&<Link href={it.href}>{it.actionLabel}<ArrowRight aria-hidden="true"/></Link>}
  </li>;})}
 </ul>;
}
