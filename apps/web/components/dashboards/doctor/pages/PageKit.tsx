"use client";
/**
 * Shared parts of the doctor's drawn menu pages (2-doctor.html, 13 Dec 2026) that DrawnPage.tsx and DrawnMore.tsx do not hold:
 * the shell language, the row of page buttons drawn above the head card, the generic page's tabs (each one a page of the menu item),
 * the "Today, 4 Dec 2026" chip, the patient cell, the status pill, a tile figure that has no read, and the line that says which read
 * failed or was refused. Nothing here reads data or invents a figure.
 */
import {type ComponentType,type ReactNode,type SVGProps} from "react";
import Link from "next/link";
import {CalendarDays,ChevronDown} from "lucide-react";
import {screenLabel,screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useSidebarRoutes} from "../../../app-shell/ShellControls";
import {useShellLanguage} from "../../../../lib/app-shell/lang-sync";
import {rowFacts} from "../../../../lib/consultation/queue-row-words.mjs";
import {patientLabel,type PatientIdentity} from "../../../shared-pickers/pickers";
import {facilityToday} from "../../../../lib/facility-profile";
import {StateMessage} from "../../kit";
import {drawn} from "../DrawnPage";
import {drawnMore,type ReadPhase} from "../DrawnMore";
import k from "./page-kit.module.css";

export type Icon=ComponentType<SVGProps<SVGSVGElement>>;
export type Lang="en"|"fr";
export type Words={en:string;fr:string};
export const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,key:string)=>String(v[key]??""));

/** The shell's language (or the one a test asks for). */
export function usePageLang(asked?:Lang):Lang{
 const [shell]=useShellLanguage();
 return asked??(shell==="fr"?"fr":"en");
}

/** The address of a screen when this session may open it from its sidebar, or null: a page link is never shown for a page the person cannot open. */
export function useOpenable():(id:string)=>string|null{
 const routes=useSidebarRoutes();
 return (id:string)=>{try{const path=screenPath(id);return routes.includes(path)?path:null;}catch{return null;}};
}

/** A page button: a registered screen (shown only when the person may open it), or a page of the app with its own address (it re-authorises itself). */
export type PageButton={id:string;href?:string;label?:Words;icon:Icon};
/**
 * The page buttons drawn above the head card at the right (for example Ward round, Theatre list, Death record on Inpatients): the first
 * navy, the others white with the 1px edge. Each opens an existing page and shows only when the person may open it.
 */
export function TopButtons({items,lang,label}:{items:readonly PageButton[];lang:Lang;label:string}){
 const open=useOpenable();
 const shown=items.map(item=>({...item,href:item.href??open(item.id)})).filter((item):item is PageButton&{href:string}=>!!item.href);
 if(!shown.length)return null;
 return <nav className={k.top} aria-label={label} data-drawn-top="">
  <ul>{shown.map((item,i)=>{const I=item.icon;return <li key={item.id}>
   <Link href={item.href} prefetch={false} className={i===0?"button-primary "+k.topButton:"button-secondary "+k.topButton} data-first={i===0||undefined}>
    <I aria-hidden="true"/>{item.label?item.label[lang]:screenLabel(item.id,lang)}</Link></li>;})}</ul>
 </nav>;
}

export type GroupTab={id:string;label?:Words;icon:Icon};
/**
 * The generic page's tabs (the drawing's page() of a menu item): each tab is one page of the item, in the drawn order. The page shown is the
 * selected tab; the others open their own page. A page this session may not open is not listed.
 */
export function GroupTabs({tabs,current,lang,label}:{tabs:readonly GroupTab[];current:string;lang:Lang;label:string}){
 const open=useOpenable();
 const shown=tabs.filter(tab=>tab.id===current||open(tab.id));
 return <nav aria-label={label} data-drawn-group-tabs=""><ul className={k.tabs}>{shown.map(tab=>{const I=tab.icon,here=tab.id===current,href=here?null:open(tab.id);
  const words=tab.label?tab.label[lang]:screenLabel(tab.id,lang);
  return <li key={tab.id}>{here||!href?<span className={drawn.tab+" "+k.tabHere} aria-current="page"><I className={drawn.tabIcon} aria-hidden="true"/>{words}</span>
   :<Link href={href} prefetch={false} className={drawn.tab}><I className={drawn.tabIcon} aria-hidden="true"/>{words}</Link>}</li>;})}</ul></nav>;
}

const MONTHS={en:["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],fr:["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."]};
/** "4 Dec 2026" for a YYYY-MM-DD day of the hospital. */
export function dayWords(day:string,lang:Lang,year=true):string{
 const [y,m,d]=day.split("-").map(Number);
 if(!y||!m||!d)return "";
 return d+" "+MONTHS[lang][m-1]+(year?" "+y:"");
}
/** The drawn day chip at the right of the head card: "Today, 4 Dec 2026", on the hospital's calendar. */
export function TodayChip({lang}:{lang:Lang}){
 const day=facilityToday();
 return <span className={k.today} data-drawn-today=""><CalendarDays aria-hidden="true"/>{(lang==="fr"?"Aujourd’hui, ":"Today, ")+dayWords(day,lang)}<ChevronDown aria-hidden="true"/></span>;
}

/** The drawn patient cell: the name in bold, and under it "Female · 34 years" (or the record number when the server sends one). */
export function WhoCell({who,lang,line}:{who:PatientIdentity|undefined;lang:Lang;line?:string|null}){
 const facts=line??(who&&!who.loading?rowFacts({administrativeSex:who.sex??null,ageYears:who.age},lang):"");
 return <span className={drawnMore.who}><b className={k.name}>{patientLabel(who?{...who,age:null}:undefined,lang)}</b>{facts&&<small>{facts}</small>}</span>;
}

export type Tone="urgent"|"warning"|"good"|"info"|"neutral";
export function Pill({tone,children}:{tone:Tone;children:ReactNode}){return <span className={drawn.pill} data-tone={tone}>{children}</span>;}

/** A tile figure with no read behind it: the words in place of the figure, never a zero. */
export function NoFigure({lang}:{lang:Lang}){return <span className={drawn.notYet}>{lang==="fr"?"Pas encore de chiffre":"No count yet"}</span>;}

/** What the page's reads came to: loading while all are on the way, then one line per failed or refused read (never "nothing"). */
export function ReadLines({reads,lang}:{reads:readonly (readonly [string,ReadPhase])[];lang:Lang}){
 const failed=[...new Set(reads.filter(([,p])=>p==="failed"||p==="login").map(([w])=>w))],denied=[...new Set(reads.filter(([,p])=>p==="denied"||p==="off").map(([w])=>w))];
 const loading=reads.length>0&&reads.every(([,p])=>p==="reading");
 return <div aria-live="polite" data-drawn-reads="">
  {loading&&<StateMessage kind="loading" message={lang==="fr"?"Lecture…":"Reading…"}/>}
  {failed.length>0&&<StateMessage kind="unavailable" message={(lang==="fr"?"Lecture impossible, cela ne signifie pas qu’il n’y a rien : ":"Could not be read, which does not mean there is nothing: ")+failed.join(", ")+"."}/>}
  {denied.length>0&&<StateMessage kind="unavailable" message={(lang==="fr"?"Non disponible pour votre rôle ou pas encore activé : ":"Not open to your role or not switched on yet: ")+denied.join(", ")+"."}/>}
 </div>;
}

/** Counts by a key, in a fixed order of keys. */
export function countBy<T>(rows:readonly T[],key:(row:T)=>string,order:readonly string[]):Record<string,number>{
 const out:Record<string,number>=Object.fromEntries(order.map(o=>[o,0]));
 for(const row of rows){const v=key(row);if(v in out)out[v]++;}
 return out;
}
/** "female" or "male" as the services write it (any case), or null when not recorded: no third value exists (AGENTS.md 1). */
export function sexKey(s:string|null|undefined):"female"|"male"|null{
 const v=typeof s==="string"?s.trim().toLowerCase():"";
 return v==="female"?"female":v==="male"?"male":null;
}
/** The drawn age bands of the Patients page. */
export const AGE_BANDS=["0-14","15-39","40-59","60+"] as const;
export function ageBand(age:number|null|undefined):string|null{
 if(age==null||!Number.isFinite(age))return null;
 return age<15?"0-14":age<40?"15-39":age<60?"40-59":"60+";
}
export {k as pageKit};
