"use client";
/** The page standard the owner drew for the doctor's list pages (FINAL-doctor.html, ".g4"): head card, count strip, tabs, list card with search.
 *  Markup copied from the drawing, class names renamed. Every figure shown is what the page read; a block with no reading says so. */
import {useRef,type ComponentType,type ReactNode,type SVGProps} from "react";
import s from "./drawn-page.module.css";

type Icon=ComponentType<SVGProps<SVGSVGElement>>;

/** Drawn .g4head: icon tile, h1 and its line, the page actions at the right. */
export function DrawnHead({icon:I,title,line,actions,id}:{icon:Icon;title:ReactNode;line?:ReactNode;actions?:ReactNode;id?:string}){
 return <header className={s.head} data-drawn-head="">
  <span className={s.headTile} aria-hidden="true"><I/></span>
  <div className={s.headText}><h1 id={id}>{title}</h1>{line&&<p>{line}</p>}</div>
  {actions&&<span className={s.headActions}>{actions}</span>}
 </header>;
}

/** Drawn count strip. A tile whose figure was not read shows the given text in place of the figure. */
export function DrawnStrip({tiles,label}:{label:string;tiles:{key:string;icon:Icon;label:string;value:ReactNode}[]}){
 return <ul className={s.strip} aria-label={label} data-drawn-strip="">{tiles.map(({key,icon:I,label:l,value})=><li key={key} className={s.stripTile}>
  <span className={s.stripIcon} aria-hidden="true"><I/></span><span className={s.stripText}><small>{l}</small><b>{value}</b></span></li>)}</ul>;
}

export type DrawnTab<K extends string>={key:K;label:string;count?:number;icon?:Icon;tone?:"amber"|"red"};
/** Drawn .tabs: "Label (n)" with its icon; arrows, Home and End move between them (WAI-ARIA tabs).
 *  17 Dec (HANDOVER 3.4): "screens" are underlined tabs (44px); "chips" (the default) are 32px filter pills with counts. */
export function DrawnTabs<K extends string>({tabs,active,onChange,label,idPrefix,variant="chips"}:{tabs:readonly DrawnTab<K>[];active:K;onChange:(key:K)=>void;label:string;idPrefix:string;variant?:"screens"|"chips"}){
 const refs=useRef<(HTMLButtonElement|null)[]>([]);
 const move=(i:number)=>{const n=(i+tabs.length)%tabs.length,next=tabs[n];if(!next)return;onChange(next.key);refs.current[n]?.focus();};
 return <div role="tablist" aria-label={label} className={s.tabs+" "+s[variant]} data-drawn-tabs="">{tabs.map((tab,index)=>{const selected=tab.key===active,I=tab.icon;
  return <button key={tab.key} ref={el=>{refs.current[index]=el;}} type="button" role="tab" id={idPrefix+"-tab-"+tab.key} aria-selected={selected}
   aria-controls={idPrefix+"-panel-"+tab.key} tabIndex={selected?0:-1} data-tab-key={tab.key} data-tone={tab.tone} className={s.tab} onClick={()=>onChange(tab.key)}
   onKeyDown={e=>{const k=e.key;if(k==="ArrowRight"||k==="ArrowLeft"||k==="Home"||k==="End"){e.preventDefault();move(k==="ArrowRight"?index+1:k==="ArrowLeft"?index-1:k==="Home"?0:tabs.length-1);}}}>
   {I&&<I className={s.tabIcon} aria-hidden="true"/>}{tab.label}{tab.count!==undefined&&<> ({tab.count})</>}</button>;})}</div>;
}

/** Drawn list card: white, its title with the icon square, then the content. */
export function DrawnCard({icon:I,title,titleId,actions,children,className,...rest}:{icon:Icon;title:ReactNode;titleId:string;actions?:ReactNode;children:ReactNode;className?:string}&Record<`data-${string}`,string|undefined>){
 return <section className={className?s.card+" "+className:s.card} aria-labelledby={titleId} {...rest}>
  <div className={s.cardHead}><h2 id={titleId}><span className={s.cardIcon} aria-hidden="true"><I/></span>{title}</h2>{actions}</div>
  {children}
 </section>;
}

/** Drawn list tools: "Search this list" and "Showing a–b of n". */
export function DrawnTools({query,onQuery,searchLabel,showing,children}:{query:string;onQuery:(v:string)=>void;searchLabel:string;showing:string;children?:ReactNode}){
 return <div className={s.tools} data-drawn-tools="">
  <input className={s.search} type="search" value={query} onChange={e=>onQuery(e.target.value)} placeholder={searchLabel} aria-label={searchLabel}/>
  <span className={s.count} aria-live="polite">{showing}</span>{children}
 </div>;
}

/** The header icon of a drawn list column. */
export function ThIcon({icon:I}:{icon:Icon}){return <I className={s.thIcon} aria-hidden="true"/>;}
export const drawn=s;
