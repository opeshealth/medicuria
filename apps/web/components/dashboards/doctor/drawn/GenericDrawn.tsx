"use client";
/**
 * The drawing's generic page (2-doctor.html page(), with the g4 head): a menu item's other screens, opened by its "Other … screens" buttons
 * or its tabs. The head (tile, the item's name, "<screen> · <line>", the day chip: a date picker, the facility's today by default, handed to wired lists), the tabs of every screen of the item, then the drawn
 * form (labelled fields, two to a row, Save draft and the submit) or the drawn list (title, search, the columns).
 *
 * A list is wired when its page passes `wired[sub]`: the read's phase and the rows for the typed search (the same reads the drawn pages use).
 * A form whose command is not wired has its buttons disabled with the reason; a list with no read says it is not connected. No sample value
 * of the drawing is shown.
 */
import {useState,type ReactNode} from "react";
import {CalendarDays,Check,ChevronDown,Save,type LucideIcon} from "lucide-react";
import {facilityToday} from "../../../../lib/facility-profile";
import {Btn,Ic,Unread,cx,fill,type Lang} from "./Kit";
import {PrintRowsButton,searchedFor,type PrintRows} from "../../../drawn-support/PrintRowsButton";

/** A wired list: the read's phase, what it reads (for the reading/failed line), the rows matching the search, and the same rows for paper (one value per drawn column). */
export type WiredList=(q:string,day:string)=>{phase:"reading"|"failed"|"denied"|"ready"|"off"|"login";what:string;rows:ReactNode[];paper?:()=>Pick<PrintRows,"rows"|"warnings">};

export type GenericScreen={en:string;fr:string;lineEn:string;lineFr:string;icon:LucideIcon;
 form?:{fields:readonly {en:string;fr:string;options?:readonly string[];area?:boolean}[];submitEn:string;submitFr:string};
 list?:{cols:readonly {en:string;fr:string}[];actionEn:string;actionFr:string}};
const MONTHS={en:["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],fr:["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."]};
const dayWords=(lang:Lang,iso:string)=>{const [y,m,d]=iso.split("-").map(Number);return (iso===facilityToday()?(lang==="fr"?"Aujourd’hui, ":"Today, "):"")+d+" "+MONTHS[lang][(m||1)-1]+" "+y;};
const WHY={en:"Not available yet: this page cannot save or show its lists yet.",fr:"Pas encore disponible : cette page ne peut pas encore enregistrer ni afficher ses listes."};

/** children: the first screen's own content (a list wired to its service), shown when the chosen screen has no drawn form or list here. */
export function GenericDrawn({item,icon,screens,sub,onSub,lang,children,wired,actions}:{item:{en:string;fr:string};icon:LucideIcon;screens:readonly GenericScreen[];sub:number;onSub:(n:number)=>void;lang:Lang;children?:ReactNode;wired?:Record<number,WiredList>;/** The page buttons, drawn under the title at the right (.mc-actions). */actions?:ReactNode}){
 const [q,setQ]=useState("");
 const [day,setDay]=useState(()=>facilityToday());
 const v=screens[sub]??screens[0];
 const w=wired?.[sub]?.(q.trim().toLocaleLowerCase(),day);
 const fr=lang==="fr";
 return <>
  <header className={cx.head} aria-labelledby="gd-title">
   <span className={cx.headTile} aria-hidden="true"><Ic icon={icon}/></span>
   <div className={cx.headText}><h1 id="gd-title">{fr?item.fr:item.en}</h1><p className={cx.g}>{(fr?v.fr:v.en)===(fr?item.fr:item.en)?(fr?v.lineFr:v.lineEn):(fr?v.fr:v.en)+" · "+(fr?v.lineFr:v.lineEn)}</p></div>
   {/* The drawn button "Today, 4 Dec 2026": the browser's date box lies invisible over it, as on the doctor's home, so its calendar opens. */}
   <label className={cx.day}><Ic icon={CalendarDays}/><span className={cx.why}>{fr?"Jour affiché":"Day shown"}</span>
    <span aria-hidden="true" suppressHydrationWarning>{dayWords(lang,day)}</span><Ic icon={ChevronDown}/>
    <input type="date" value={day} max={facilityToday()} title={dayWords(lang,day)} onClick={e=>{try{e.currentTarget.showPicker?.();}catch{/* the browser opens its own */}}}
     onChange={e=>{const v=e.target.value;setDay(/^\d{4}-\d{2}-\d{2}$/.test(v)?v:facilityToday());}}/></label>
  </header>
  {actions}
  <div className={cx.tabs+" "+cx.screens} role="tablist" aria-label={fr?item.fr:item.en}>{screens.map((x,i)=><button key={x.en} type="button" role="tab" aria-selected={i===sub} tabIndex={i===sub?0:-1}
   className={cx.tab} onClick={()=>onSub(i)} onKeyDown={e=>{if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;e.preventDefault();const n=(i+(e.key==="ArrowRight"?1:-1)+screens.length)%screens.length;onSub(n);(e.currentTarget.parentElement?.children[n] as HTMLElement|undefined)?.focus();}}><Ic icon={x.icon}/>{fr?x.fr:x.en}</button>)}</div>
  <div role="tabpanel" aria-label={fr?v.fr:v.en}>
   {!v.form&&!v.list&&children}
   {v.form&&<form className={cx.card} onSubmit={e=>e.preventDefault()}>
    <div className={cx.formGrid}>{v.form.fields.map((f,i)=>{const id="gd-"+sub+"-"+i,l=fr?f.fr:f.en;return <div key={f.en} className={f.area?cx.full:undefined}>
     <label htmlFor={id}>{l}</label>
     {f.area?<textarea id={id} className={cx.in}/>:f.options?<select id={id} className={cx.in}>{f.options.map(o=><option key={o}>{o}</option>)}</select>:<input id={id} className={cx.in}/>}
    </div>;})}</div>
    <div className={cx.formActs}><Btn icon={Save} why={WHY[lang]}>{fr?"Enregistrer le brouillon":"Save draft"}</Btn><Btn primary icon={Check} why={WHY[lang]}>{fr?v.form.submitFr:v.form.submitEn}</Btn></div>
   </form>}
   {v.list&&<section className={cx.card} aria-labelledby="gd-list">
    <div className={cx.cardHead}><h2 className={cx.h2} id="gd-list"><span className={cx.h2Icon} aria-hidden="true"><Ic icon={v.icon}/></span>{fr?v.fr:v.en}{w?.phase==="ready"?" ("+w.rows.length+")":""}</h2>
     {w?.paper&&<PrintRowsButton lang={lang} className={cx.sm} disabled={w.phase!=="ready"||!w.rows.length} make={()=>({title:fr?v.fr:v.en,filters:[searchedFor(q,lang)],cols:v.list!.cols.map(c=>fr?c.fr:c.en),...w.paper!()})}/>}
     <span className={cx.f}><input className={cx.in+" "+cx.search} type="search" aria-label={fr?"Chercher un patient ou un n° de dossier":"Search patient or MRN"} placeholder={fr?"Chercher un patient ou un n° de dossier":"Search patient or MRN"} disabled={!w} value={q} onChange={e=>setQ(e.target.value)}/></span></div>
    {w&&<p className={cx.showing} aria-live="polite">{fill(fr?"Affichage de {a} à {b} sur {n}":"Showing {a}–{b} of {n}",{a:w.rows.length?1:0,b:w.rows.length,n:w.rows.length})}</p>}
    {w&&<Unread phase={w.phase} lang={lang} what={w.what}/>}
    <table className={cx.tb+" list-rows"}><caption className={cx.why}>{fr?v.fr:v.en}</caption>
     <thead><tr>{v.list.cols.map(c=><th key={c.en} scope="col">{fr?c.fr:c.en}</th>)}<th scope="col">{fr?"Action":"Action"}</th></tr></thead>
     <tbody>{w?(w.phase==="ready"?(w.rows.length?w.rows:<tr><td colSpan={v.list.cols.length+1}><p className={cx.empty}>{fr?"Rien ici.":"Nothing here."}</p></td></tr>):null)
      :<tr><td colSpan={v.list.cols.length+1}><p className={cx.empty}>{WHY[lang]}</p></td></tr>}</tbody></table>
   </section>}
  </div>
 </>;
}
