"use client";
/** Shared page parts of the dashboards: grid, panels, lists, badges and states. Presentation only. A failed read must be given its own state, never the
 * empty one. */
import {useEffect,useId,useRef,type ReactNode,type ComponentType,type MouseEventHandler} from "react";
import Link from "next/link";
import {ArrowRight,ChevronRight,TriangleAlert,CircleAlert,CircleCheck,CloudOff,LoaderCircle,Lock,LogIn,RefreshCw} from "lucide-react";
import styles from "./kit.module.css";

type Icon=ComponentType<{"aria-hidden"?:boolean|"true";size?:number}>;
/** critical is solid red, urgent outlined red (docs/drawings/COLOURS.md). */
export type Tone="critical"|"urgent"|"warning"|"good"|"info";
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

/** "open" is the row action that opens a list item: the sidebar colour with white text (globals.css .button-open). */
export type ButtonVariant="primary"|"secondary"|"quiet"|"danger"|"open";
/**
 * The one button of the app (UI_RULES 4.4): primary is filled (one per view), secondary outlined, quiet text only, danger filled red.
 * Same height everywhere, one icon on the left. With href it renders a link that looks the same.
 */
export function Button({variant="secondary",icon:I,href,type="button",disabled,busy,onClick,children,"aria-label":ariaLabel,"aria-describedby":describedBy}:{
 variant?:ButtonVariant;icon?:Icon;href?:string;type?:"button"|"submit";disabled?:boolean;busy?:boolean;onClick?:MouseEventHandler<HTMLButtonElement>;children:ReactNode;"aria-label"?:string;"aria-describedby"?:string;
}){
 const body=<>{I&&<I aria-hidden="true"/>}{children}</>;
 if(href&&!disabled)return <Link className={"button-"+variant} href={href} aria-label={ariaLabel} aria-describedby={describedBy}>{body}</Link>;
 return <button type={type} className={"button-"+variant} disabled={disabled||busy} aria-busy={busy||undefined} onClick={onClick} aria-label={ariaLabel} aria-describedby={describedBy}>{body}</button>;
}

/** The action of a panel header, as a link or a button. Quiet by default; with open (for example "Open full list") it has the
 * sidebar colour with white text, like every other Open button (globals.css .button-open). */
export function PanelAction({href,onClick,icon:I,open=false,children}:{href?:string;onClick?:()=>void;icon?:Icon;open?:boolean;children:ReactNode}){
 const body=<>{I&&<I aria-hidden="true"/>}{children}</>;
 const className=open?"button-open":styles.action;
 return href?<Link className={className} href={href}>{body}</Link>:<button type="button" className={className} onClick={onClick}>{body}</button>;
}

/** Wrap StatTiles in TileList so they form a list with one responsive, wrapping grid of compact tiles (same size on every dashboard). */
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

/** The list that holds critical alerts: one banner per alert, each on its own line. */
export function CriticalAlerts({label,children}:{label:string;children:ReactNode}){
 return <ul className={styles.criticalList} aria-label={label} data-critical-alerts>{children}</ul>;
}
/** What was said lately, so a page that reads itself again does not repeat it. */
const saidAt=new Map<string,number>();
const SAY_AGAIN_MS=60_000,SAID_FOR_MS=5_000;
/**
 * Says a critical alert aloud to a screen reader when it appears (WCAG 4.1.3). The words go into a hidden live region that is on the page before
 * the words are: a region that arrives together with its words is often not read. An open dialog gets its own, because the page behind it is not read.
 */
function sayCritical(item:HTMLElement,key:string){
 // A caller that already wraps its alert in an alert region speaks for itself.
 if(item.closest('[role="alert"],[role="status"],[aria-live]'))return;
 const words=[...item.children].filter(x=>x.tagName!=="A").map(x=>x.textContent?.trim()).filter(Boolean).join(". "),now=Date.now();
 if(!words||now-(saidAt.get(key)??-Infinity)<SAY_AGAIN_MS)return;
 saidAt.set(key,now);
 const host=item.closest("dialog")??document.body;
 let region=host.querySelector<HTMLElement>(":scope>[data-critical-live]");
 if(!region){region=document.createElement("div");region.className="visually-hidden";region.setAttribute("aria-live","assertive");region.setAttribute("data-critical-live","");host.append(region);}
 const line=document.createElement("p");line.textContent=words;
 setTimeout(()=>region?.append(line),100);
 // Taken away afterwards: the banner itself stays for anyone who reads the page.
 setTimeout(()=>line.remove(),SAID_FOR_MS);
}
/** The one critical alert of the platform (owner, 2026-12-10): a pale red banner with the warning sign and the bold red headline,
 * a divider, the plain detail, and one outlined red action on the right. The words carry the meaning; the colour supports them. */
export function CriticalAlert({title,detail,href,actionLabel,onNavigate,id}:{title:ReactNode;detail?:ReactNode;href?:string;actionLabel?:string;onNavigate?:MouseEventHandler<HTMLAnchorElement>;id?:string}){
 const item=useRef<HTMLLIElement>(null),said=useRef("");
 // Said when it appears and when its headline changes (a higher count), not when only the detail (a running time) does.
 useEffect(()=>{const li=item.current,head=li?.querySelector("strong")?.textContent??"";if(!li||said.current===head)return;said.current=head;sayCritical(li,(id??"")+"|"+head+(id?"":"|"+li.textContent));});
 return <li ref={item} className={styles.critical} data-critical-alert={id??""}>
  <strong className={styles.criticalTitle}><TriangleAlert aria-hidden="true"/><span>{title}</span></strong>
  {detail&&<span className={styles.criticalDetail}>{detail}</span>}
  {href&&actionLabel&&<Link className={styles.criticalAction} href={href} onClick={onNavigate}>{actionLabel}<ChevronRight aria-hidden="true"/></Link>}
 </li>;
}

/** HAZ-24: on the row of a patient whose name another patient of the same list also has (lib/registry/same-name.ts finds them): the words, the record
 * number and the birth date, or the age when no birth date is recorded. Nothing on any other row. */
export function SameNameNote({is,lang}:{is:{number:string;dob:string|null;age:number|null;ageEstimated?:boolean}|undefined;lang:"en"|"fr"}){
 if(!is)return null;
 const fr=lang==="fr",day=is.dob?new Date(is.dob+"T00:00:00Z"):null;
 const born=day&&!Number.isNaN(day.getTime())?(fr?"date de naissance : ":"born ")+new Intl.DateTimeFormat(fr?"fr":"en-GB",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric"}).format(day)
  :is.age!==null?is.age+(fr?(is.age>1?" ans":" an"):(is.age===1?" year":" years"))+(is.ageEstimated?(fr?" (estimé)":" (est.)"):""):fr?"date de naissance non enregistrée":"birth date not recorded";
 return <span className={styles.sameName} data-same-name=""><TriangleAlert aria-hidden="true"/><span>{fr?"Même nom qu’un autre patient de cette liste. Vérifiez : N° ":"Same name as another patient in this list. Check: No. "}{is.number} · {born}</span></span>;
}

/** A status word with a tone. The word says the status; the colour only supports it. Without a tone it is neutral grey. */
export function Badge({tone,icon:I,children}:{tone?:Tone;icon?:Icon;children:ReactNode}){
 return <span className={styles.badge} data-tone={tone}>{I&&<I aria-hidden="true"/>}{children}</span>;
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
export type StateProps={kind:StateKind;title?:string;message:string;action?:ReactNode;
 /** Shows a "Try again" button under the message. Use it for unavailable and error. */
 onRetry?:()=>void;retryLabel?:string;lang?:"en"|"fr"};
const STATE_ICON:Record<StateKind,Icon>={loading:LoaderCircle,empty:CircleCheck,unavailable:CloudOff,error:CircleAlert,denied:Lock,login:LogIn};
/**
 * What a list or figure shows when it has no data to show: loading, empty (a successful read with nothing waiting),
 * unavailable or error (the read failed: never shown as empty or zero; pass onRetry), denied (not permitted) and login.
 * Uses role=status (polite); errors use role=alert.
 */
export function StateMessage({kind,title,message,action,onRetry,retryLabel,lang="en"}:StateProps){
 const I=STATE_ICON[kind];
 return <div className={styles.state} data-kind={kind} role={kind==="error"?"alert":"status"} aria-busy={kind==="loading"||undefined}>
  <I aria-hidden="true"/><div>{title&&<strong>{title}</strong>}<p>{message}</p>
   {(onRetry||action)&&<div className={styles.stateAction}>{onRetry&&<button type="button" className="button-secondary" onClick={onRetry}><RefreshCw aria-hidden="true"/>{retryLabel??(lang==="fr"?"Réessayer":"Try again")}</button>}{action}</div>}
  </div>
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
