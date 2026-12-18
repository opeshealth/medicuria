"use client";
/** The page standard the owner drew for the doctor's list pages (FINAL-doctor.html, ".g4"): head card, count strip, tabs, list card with search.
 *  Markup copied from the drawing, class names renamed. Every figure shown is what the page read; a block with no reading says so. */
import {createContext,useContext,useRef,type ComponentType,type ReactNode,type SVGProps} from "react";
import s from "./drawn-page.module.css";
// 18 Dec: the structure (head, tiles, tabs, card, list tools) carries drawing 2's own classes (g4head, g4tile, g4t, tabs, tab, in, h2, g4card)
// and the drawn pages' deviation sheet (drawn/drawn.module.css, through Kit's cx); drawn-page.module.css keeps only what the drawing has no class for.
import {cx} from "./drawn/Kit";

/** True inside Dw2Page (the drawing's wrapper .dw-2 > .cx and its deviation sheet). Pages that use this kit outside it (medication and
 *  referral workbenches) keep the kit's own module classes, so nothing changes for them. */
export const InDw2=createContext(false);
type K={head:string;headTile:string;headText:string;line:string;headActs:string;tiles:string;tile:string;ico:string;tileText:string;tabs:string;chips:string;screens:string;
 tab:string;tabIcon:string;card:string;cardHead:string;h2:string;cardIcon:string;icon:string;bar:string;search:string;showing:string};
const DRAWING:K={head:cx.head,headTile:cx.headTile,headText:cx.headText,line:cx.g,headActs:cx.headActs,tiles:cx.tiles+" "+s.stripList,tile:cx.tile,ico:cx.ico,tileText:"",
 tabs:cx.tabs,chips:cx.chips,screens:cx.screens,tab:cx.tab,tabIcon:cx.i,card:cx.card,cardHead:cx.cardHead,h2:cx.h2,cardIcon:cx.h2Icon,icon:cx.i,bar:cx.bar,search:cx.in+" "+cx.search,showing:cx.showing};
const LEGACY:K={head:s.head,headTile:s.headTile,headText:s.headText,line:"",headActs:s.headActions,tiles:s.strip,tile:s.stripTile,ico:s.stripIcon,tileText:s.stripText,
 tabs:s.tabs,chips:s.chips,screens:s.screens,tab:s.tab,tabIcon:s.tabIcon,card:s.card,cardHead:s.cardHead,h2:"",cardIcon:s.cardIcon,icon:"",bar:s.tools,search:s.search,showing:s.count};
const useK=()=>useContext(InDw2)?DRAWING:LEGACY;

type Icon=ComponentType<SVGProps<SVGSVGElement>>;

/** Drawn .g4head: icon tile, h1 and its line, the page actions at the right. */
export function DrawnHead({icon:I,title,line,actions,id}:{icon:Icon;title:ReactNode;line?:ReactNode;actions?:ReactNode;id?:string}){
 const k=useK();
 return <header className={k.head} data-drawn-head="">
  <span className={k.headTile} aria-hidden="true"><I className={k.icon||undefined}/></span>
  <div className={k.headText}><h1 id={id}>{title}</h1>{line&&<p className={k.line||undefined}>{line}</p>}</div>
  {actions&&<span className={k.headActs}>{actions}</span>}
 </header>;
}

/** Drawn count strip. A tile whose figure was not read shows the given text in place of the figure. */
export function DrawnStrip({tiles,label}:{label:string;tiles:{key:string;icon:Icon;label:string;value:ReactNode}[]}){
 const k=useK();
 return <ul className={k.tiles} data-n={tiles.length} aria-label={label} data-drawn-strip="">{tiles.map(({key,icon:I,label:l,value})=><li key={key} className={k.tile}>
  <span className={k.ico} aria-hidden="true"><I className={k.icon||undefined}/></span><span className={k.tileText||undefined}><small>{l}</small><b>{value}</b></span></li>)}</ul>;
}

export type DrawnTab<K extends string>={key:K;label:string;count?:number;icon?:Icon;tone?:"amber"|"red"};
/** Drawn .tabs: "Label (n)" with its icon; arrows, Home and End move between them (WAI-ARIA tabs).
 *  17 Dec (HANDOVER 3.4): "screens" are underlined tabs (44px); "chips" (the default) are 32px filter pills with counts. */
export function DrawnTabs<K extends string>({tabs,active,onChange,label,idPrefix,variant="chips"}:{tabs:readonly DrawnTab<K>[];active:K;onChange:(key:K)=>void;label:string;idPrefix:string;variant?:"screens"|"chips"}){
 const refs=useRef<(HTMLButtonElement|null)[]>([]),k=useK();
 const move=(i:number)=>{const n=(i+tabs.length)%tabs.length,next=tabs[n];if(!next)return;onChange(next.key);refs.current[n]?.focus();};
 return <div role="tablist" aria-label={label} className={k.tabs+" "+k[variant]} data-drawn-tabs="">{tabs.map((tab,index)=>{const selected=tab.key===active,I=tab.icon;
  return <button key={tab.key} ref={el=>{refs.current[index]=el;}} type="button" role="tab" id={idPrefix+"-tab-"+tab.key} aria-selected={selected}
   aria-controls={idPrefix+"-panel-"+tab.key} tabIndex={selected?0:-1} data-tab-key={tab.key} data-tone={tab.tone} className={k.tab} onClick={()=>onChange(tab.key)}
   onKeyDown={e=>{const k=e.key;if(k==="ArrowRight"||k==="ArrowLeft"||k==="Home"||k==="End"){e.preventDefault();move(k==="ArrowRight"?index+1:k==="ArrowLeft"?index-1:k==="Home"?0:tabs.length-1);}}}>
   {I&&<I className={k.tabIcon} aria-hidden="true"/>}{tab.label}{tab.count!==undefined&&<> ({tab.count})</>}</button>;})}</div>;
}

/** Drawn list card: white, its title with the icon square, then the content. */
export function DrawnCard({icon:I,title,titleId,actions,children,className,...rest}:{icon:Icon;title:ReactNode;titleId:string;actions?:ReactNode;children:ReactNode;className?:string}&Record<`data-${string}`,string|undefined>){
 const k=useK();
 return <section className={className?k.card+" "+className:k.card} aria-labelledby={titleId} {...rest}>
  <div className={k.cardHead}><h2 className={k.h2||undefined} id={titleId}><span className={k.cardIcon} aria-hidden="true"><I className={k.icon||undefined}/></span>{title}</h2>{actions}</div>
  {children}
 </section>;
}

/** Drawn list tools: "Search this list" and "Showing a–b of n". */
export function DrawnTools({query,onQuery,searchLabel,showing,children}:{query:string;onQuery:(v:string)=>void;searchLabel:string;showing:string;children?:ReactNode}){
 const k=useK();
 return <div className={k.bar} data-drawn-tools="">
  <input className={k.search} type="search" value={query} onChange={e=>onQuery(e.target.value)} placeholder={searchLabel} aria-label={searchLabel}/>
  <span className={k.showing} aria-live="polite">{showing}</span>{children}
 </div>;
}

/** The header icon of a drawn list column. */
export function ThIcon({icon:I}:{icon:Icon}){return <I className={s.thIcon} aria-hidden="true"/>;}
export const drawn=s;
