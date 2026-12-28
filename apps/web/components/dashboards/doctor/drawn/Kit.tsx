"use client";
/**
 * The doctor's drawn pages (2-doctor.html, 13 Dec 2026), built from the drawing's own helpers, one component each, in the drawing's
 * markup order so the drawing's sheet (styles/drawn/2-doctor.css, through Dw2) applies as drawn; drawn.module.css holds only the inline values and the AGENTS.md section 6 overrides:
 *   headW -> Head, tilesW -> Tiles, tabsW -> Tabs, card()/listW -> Card, tbl -> Table, the list toolbar -> ListBar, btn -> Btn,
 *   pill -> Pill, the progress circles -> Steps, more() -> More, the chart helpers -> Charts/Chart/Ring/Bars/Cols, side() -> Drawer,
 *   fld -> Field, acts -> Acts, toast() -> useToast, face() -> Face.
 * Nothing here reads data or invents a figure. A drawn element with no service behind it is drawn and disabled, and its reason is read
 * by screen readers (Btn `why`, Unread).
 */
import {SavedNotice,useSavedNotice} from "../../../ui/SavedNotice";
import {useEffect,useId,useRef,type ComponentType,type ReactNode,type SVGProps} from "react";
import Link from "next/link";
import {X} from "lucide-react";
import {useShellLanguage} from "../../../../lib/app-shell/lang-sync";
import {useLinkOn} from "../../../../lib/app-shell/link-on";
import {rowFacts} from "../../../../lib/consultation/queue-row-words.mjs";
import {patientLabel,type PatientIdentity} from "../../../shared-pickers/pickers";
import {Dw2} from "../../../drawn/Dw2";
import m from "./drawn.module.css";

/** The drawing's own class names for everything its sheet styles (.f .g .sm .p .pill .tb .tab .in the g4 head); the rest are this page's module classes. */
const s:Record<string,string>={...m,f:"f",g:"g",sm:"sm",p:"p",r:"r",pill:"pill",urg:"urg",rou:"rou",ok:"ok",warn:"warn",h2:"h2",tb:"tb",tabs:"tabs",tab:"tab",in:"in",n:"n",
 head:"g4head",headTile:"g4tile",headText:"g4t",cardHead:m.cardHead+" g4card"};

export type Lang="en"|"fr";
export type Icon=ComponentType<SVGProps<SVGSVGElement>>;
export const cx=s;
const MONTHS={en:["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],fr:["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."]};
/** "4 Dec 2026" from a facility day (YYYY-MM-DD), as the drawing writes it. */
export function dayWords(day:string,lang:Lang,year=true):string{const [y,m,d]=day.split("-").map(Number);return !y||!m||!d?"":d+" "+MONTHS[lang][m-1]+(year?" "+y:"");}
export const fill=(t:string,v:Record<string,string|number>)=>t.replace(/\{(\w+)\}/g,(_,k:string)=>String(v[k]??""));

/** The shell's language, or the one a test asks for. */
export function useLang(asked?:Lang):Lang{const [shell]=useShellLanguage();return asked??(shell==="fr"?"fr":"en");}

/** A Lucide icon in the box of the drawing's Tabler glyph (1em of the text around it). */
export function Ic({icon:I}:{icon:Icon}){return <I className={s.i} aria-hidden="true"/>;}

/** The page (.page.g4) inside the drawing's wrapper (.dw-2 > .cx), which loads the drawing's sheet. */
export function Page({children,...rest}:{children:ReactNode}&Record<`data-${string}`,string>){return <Dw2 className={m.root}><div className={"page cx g4 "+m.pg} {...rest}>{children}</div></Dw2>;}

/** The page buttons the drawing puts above the head card, at the right. */
export function Links({label,children}:{label:string;children:ReactNode}){return <nav className={s.links} aria-label={label}>{children}</nav>;}

/** headW with the g4 head: the tile, the title and line, the actions at the right. `back` is the drawing's Back button before the tile. */
export function Head({icon,title,line,small,actions,back,id}:{icon:Icon;title:string;line?:string;small?:string;actions?:ReactNode;back?:ReactNode;id:string}){
 return <header className={s.head} aria-labelledby={id}>
  {back}
  <span className={s.headTile} aria-hidden="true"><Ic icon={icon}/></span>
  <div className={s.headText}><h1 id={id}>{title}</h1>{line&&<p className={s.g}>{line}</p>}{small&&<small>{small}</small>}</div>
  {actions!==undefined&&<span className={s.headActs}>{actions}</span>}
 </header>;
}

/** btn(): the drawn .sm button (primary .p, red .r), as a button, or a link when it opens a page. `why` disables it and says why. */
export function Btn({icon,children,primary,red,onClick,href,why,busy,wide,tall,type="button",label}:{icon?:Icon;children:ReactNode;primary?:boolean;red?:boolean;onClick?:()=>void;href?:string|null;why?:string|null;busy?:boolean;wide?:boolean;tall?:boolean;type?:"button"|"submit";label?:string}){
 const id=useId(),on=useLinkOn(href);
 if(!on)return null; // the page it opens belongs to a module the hospital switched off
 const cls=[s.sm,primary&&s.p,red&&s.r,wide&&s.wide,tall&&s.tall].filter(Boolean).join(" ");
 if(why)return <button type="button" className={cls} disabled aria-describedby={id+"-why"}>{icon&&<Ic icon={icon}/>}{children}<span id={id+"-why"} className={s.why}>{why}</span></button>;
 if(href)return <Link href={href} prefetch={false} className={cls} aria-label={label}>{icon&&<Ic icon={icon}/>}{children}</Link>;
 return <button type={type} className={cls} onClick={onClick} disabled={busy} aria-busy={busy||undefined} aria-label={label}>{icon&&<Ic icon={icon}/>}{children}</button>;
}

/** `onSelect`: the tile filters the list under it (17 Dec, "task count cards filter the task list"); `selected` marks the one in force. */
export type TileItem={key:string;icon:Icon;label:string;value:number|string|null;why?:string;tone?:"urg";onSelect?:()=>void;selected?:boolean};
/** tilesW: the figures in one row; a figure with no read is "—" and says why to a screen reader. */
export function Tiles({items,label}:{items:readonly TileItem[];label:string}){
 return <section className={s.tiles} data-n={items.length} aria-label={label}>
  {items.map(x=>{
   const body=<>
    <span className={s.ico} data-tone={x.tone} aria-hidden="true"><Ic icon={x.icon}/></span>
    <span><small>{x.label}</small><b>{x.value===null?"—":x.value}</b>{x.value===null&&x.why&&<span className={s.why}>{x.why}</span>}</span></>;
   return x.onSelect?<button key={x.key} type="button" className={s.tile+" "+s.tileButton} aria-pressed={x.selected===true} onClick={x.onSelect}>{body}</button>
    :<div key={x.key} className={s.tile}>{body}</div>;})}
 </section>;
}

/** `tone`: "amber" for a missed or late list, "red" for a critical one (COLOURS.md); the word is always on the tab. */
export type TabItem<K extends string>={key:K;label:string;icon:Icon;count?:number|null;tone?:"amber"|"red"};
/** tabsW: the page's tabs with their counts, "(n)" only when the count was read. */
export function Tabs<K extends string>({tabs,active,onChange,label,idPrefix,variant="chips"}:{tabs:readonly TabItem<K>[];active:K;onChange:(k:K)=>void;label:string;idPrefix:string;
 /** "screens": the page's own screens, underlined tabs (44px). "chips": a filter or a switch, 32px pills with counts. (17 Dec, HANDOVER 3.4) */
 variant?:"screens"|"chips"}){
 const refs=useRef<Record<string,HTMLButtonElement|null>>({});
 const move=(i:number)=>{const t=tabs[(i+tabs.length)%tabs.length];onChange(t.key);refs.current[t.key]?.focus();};
 return <div className={s.tabs+" "+s[variant]} role="tablist" aria-label={label}>{tabs.map((t,i)=>
  <button key={t.key} ref={el=>{refs.current[t.key]=el;}} type="button" role="tab" id={idPrefix+"-tab-"+t.key} aria-controls={idPrefix+"-panel"} aria-selected={t.key===active}
   tabIndex={t.key===active?0:-1} className={s.tab} data-tone={t.tone} onClick={()=>onChange(t.key)}
   onKeyDown={e=>{if(e.key==="ArrowRight"){e.preventDefault();move(i+1);}else if(e.key==="ArrowLeft"){e.preventDefault();move(i-1);}}}>
   <Ic icon={t.icon}/>{t.label}{typeof t.count==="number"?" ("+t.count+")":""}</button>)}
 </div>;
}
/** The panel the tabs control. */
export function Panel({idPrefix,active,children}:{idPrefix:string;active:string;children:ReactNode}){
 return <div id={idPrefix+"-panel"} role="tabpanel" aria-labelledby={idPrefix+"-tab-"+active}>{children}</div>;
}

/** card() with the g4 card title: the icon in its 32px square, the title, the card's actions at the right. */
export function Card({icon,title,id,actions,children}:{icon:Icon;title:string;id:string;actions?:ReactNode;children:ReactNode}){
 return <section className={s.card} aria-labelledby={id}>
  <div className={s.cardHead}><h2 className={s.h2} id={id}><span className={s.h2Icon} aria-hidden="true"><Ic icon={icon}/></span>{title}</h2>{actions}</div>
  {children}
 </section>;
}

/** The toolbar over a list: "Search this list" and "Showing 1–n of N". */
export function ListBar({q,onQ,shown,total,lang}:{q:string;onQ:(v:string)=>void;shown:number;total:number;lang:Lang}){
 const words=lang==="fr"?{search:"Rechercher dans cette liste",showing:"Affichage {a}–{b} sur {n}"}:{search:"Search this list",showing:"Showing {a}–{b} of {n}"};
 return <div className={s.bar}>
  <input className={s.in+" "+s.search} type="search" placeholder={words.search} aria-label={words.search} value={q} onChange={e=>onQ(e.target.value)}/>
  <span className={s.showing} aria-live="polite">{fill(words.showing,{a:shown?1:0,b:shown,n:total})}</span>
 </div>;
}
/** Rows whose words contain the search, case and accents ignored. */
export function matches(q:string,...words:(string|null|undefined)[]):boolean{
 const n=(v:string)=>v.normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase();
 return !q.trim()||n(words.filter(Boolean).join(" ")).includes(n(q.trim()));
}

export type Col={icon:Icon;label:string};
/** tbl / listW: the head row with an icon before each word, then the rows; an empty list says "Nothing here." */
export function Table({cols,caption,children,empty,lang}:{cols:readonly Col[];caption:string;children:ReactNode;empty?:boolean;lang:Lang}){
 if(empty)return <p className={s.empty}>{lang==="fr"?"Rien ici.":"Nothing here."}</p>;
 return <table className={s.tb+" list-rows"}>
  <caption className={s.why}>{caption}</caption>
  <thead><tr>{cols.map(c=><th key={c.label} scope="col"><span className={s.th}><Ic icon={c.icon}/>{c.label}</span></th>)}</tr></thead>
  <tbody>{children}</tbody>
 </table>;
}
/** The row actions: compact (the shared row height). */
export function RowActs({children}:{children:ReactNode}){return <span className={s.rowActs} data-row-actions="">{children}</span>;}

/** face(): the drawing's person glyph, by sex and age (a child under 16). No glyph when the sex is not recorded. */
const HEAD:Record<string,ReactNode>={
 woman:<><path d="M12 2.5c-3.4 0-5 2.4-5 5.4 0 2.6-.7 4.2-1.7 5.1h13.4c-1-.9-1.7-2.5-1.7-5.1 0-3-1.6-5.4-5-5.4z"/><circle className={s.hole} cx="12" cy="8" r="3"/><path d="M12 13c-3.9 0-6.5 3-7 8.5h14c-.5-5.5-3.1-8.5-7-8.5z"/></>,
 man:<><circle cx="12" cy="7" r="4.6"/><path d="M12 12.6c-4.6 0-7.6 3.4-7.8 8.9h15.6c-.2-5.5-3.2-8.9-7.8-8.9z"/><path className={s.hole} d="M11 13.2h2l.8 5-1.8 2-1.8-2z"/></>,
 girl:<><circle cx="6" cy="9" r="2.2"/><circle cx="18" cy="9" r="2.2"/><circle cx="12" cy="9" r="4.6"/><path d="M12 14.2c-2.8 0-4.6 2.6-5.6 7.3h11.2c-1-4.7-2.8-7.3-5.6-7.3z"/></>,
 boy:<><path d="M7.2 8.2C7.2 5 9.3 3.6 12 3.6c2.2 0 3.6.8 4.3 2l1.8.2-1.3 1.4v1c0 2.9-2.1 5-4.8 5s-4.8-2.1-4.8-5z"/><path d="M12 14.4c-3.1 0-5.2 2.5-5.6 7.1h11.2c-.4-4.6-2.5-7.1-5.6-7.1z"/></>,
};
export function faceKind(sex:string|null|undefined,age:number|null|undefined):string|null{
 const v=typeof sex==="string"?sex.trim().toLowerCase():"";
 if(v!=="female"&&v!=="male")return null;
 const child=typeof age==="number"&&Number.isFinite(age)&&age<16;
 return v==="female"?(child?"girl":"woman"):(child?"boy":"man");
}
export function Face({kind}:{kind:string|null}){
 return <span className={s.face} aria-hidden="true">{kind&&HEAD[kind]?<svg viewBox="0 0 24 24">{HEAD[kind]}</svg>:null}</span>;
}
/** The patient (or staff) cell: the glyph, the name in bold, the line under it. */
export function Who({name,line,kind}:{name:string;line?:string|null;kind?:string|null}){
 return <span className={s.who}><Face kind={kind??null}/><span><b className={s.n}>{name}</b>{line&&<small>{line}</small>}</span></span>;
}

/** A patient from the registry: the glyph by sex and age, the name, "Female · 34 years" (or the line given). */
export function PatientWho({who,lang,line}:{who:PatientIdentity|undefined;lang:Lang;line?:string|null}){
 const facts=line??(who&&!who.loading?rowFacts({administrativeSex:who.sex??null,ageYears:who.age,ageMonths:who.ageMonths,ageEstimated:who.ageEstimated},lang):"");
 return <Who name={patientLabel(who?{...who,age:null}:undefined,lang)} line={facts||null} kind={faceKind(who?.sex,who?.age)}/>;
}

export type Tone="crit"|"urg"|"rou"|"ok"|"warn"|"grey";
export function Pill({tone,icon,children}:{tone:Tone;icon?:Icon;children:ReactNode}){return <span className={s.pill+" "+s[tone]}>{icon&&<Ic icon={icon}/>}{children}</span>;}

/** The drawn progress circles with the word under them; the steps reached are navy. */
export function Steps({steps,reached,word}:{steps:readonly {icon:Icon;label:string}[];reached:number;word:string}){
 return <><ol className={s.steps} aria-label={word}>{steps.map((x,i)=><li key={x.label} className={s.f}>
  {i>0&&<span className={s.joint} data-done={i<=reached||undefined} aria-hidden="true"/>}
  <span className={s.step} data-done={i<=reached||undefined} title={x.label}><Ic icon={x.icon}/><span className={s.why}>{x.label}{i<=reached?" ✓":""}</span></span></li>)}</ol>
  <small>{word}</small></>;
}

/** The chart cards under a list. */
export function Charts({label,children}:{label:string;children:ReactNode}){return <section className={s.charts} aria-label={label}>{children}</section>;}
export function Chart({icon,title,children}:{icon:Icon;title:string;children:ReactNode}){
 return <div className={s.chart}><h3 className={s.chartTitle}><Ic icon={icon}/>{title}</h3>{children}</div>;
}
export type ChartRow={key:string;label:string;value:number;tone:"navy"|"blue"|"green"|"amber"|"red"};
/** The drawn ring (r 15.9, so the circumference is 100), the total and its word in the middle, the legend at the right. */
export function Ring({rows,word,label}:{rows:readonly ChartRow[];word:string;label:string}){
 // 17 Dec: no pie or ring charts. The same rows as a short table, the total under it with its word.
 const total=rows.reduce((n,r)=>n+r.value,0),[shell]=useShellLanguage();
 return <table className={s.sum} aria-label={label}>
  <thead><tr><th scope="col">{shell==="fr"?"Libellé":"Item"}</th><th scope="col">{shell==="fr"?"Nombre":"Number"}</th></tr></thead>
  <tbody>{rows.map(r=><tr key={r.key}><td>{r.label}</td><td>{r.value}</td></tr>)}</tbody>
  <tfoot><tr><th scope="row">{"Total · "+word}</th><td>{total}</td></tr></tfoot>
 </table>;
}
/** The drawn bar rows: the word, the bar against the largest, the figure. */
export function Bars({rows,label,empty}:{rows:readonly ChartRow[];label:string;/** What the card says when there is no row. */empty?:string}){
 if(!rows.length&&empty)return <p className={s.empty} role="status">{empty}</p>;
 const max=Math.max(1,...rows.map(r=>r.value));
 return <div role="list" aria-label={label}>{rows.map(r=><div key={r.key} role="listitem" className={s.barRow}><span>{r.label}</span>
  <svg className={s.track} width="100%" height="10" aria-hidden="true"><rect width={r.value/max*100+"%"} height="10" rx="4" className={s.ringPart} data-tone={r.tone}/></svg><b>{r.value}</b></div>)}</div>;
}
/** The drawn column chart (150px high, columns 110px at the largest). */
export function Cols({rows,label}:{rows:readonly ChartRow[];label:string}){
 const max=Math.max(1,...rows.map(r=>r.value));
 return <div className={s.cols} role="list" aria-label={label}>{rows.map(r=><div key={r.key} role="listitem" className={s.col}><b>{r.value}</b>
  <svg width="70%" height={Math.round(r.value/max*110)} aria-hidden="true"><rect width="100%" height="100%" rx="3" className={s.colBar} data-tone={r.tone}/></svg><span className={s.colWord}>{r.label}</span></div>)}</div>;
}

/** side(): the drawer from the right over the dimmed page, its title and Close. Escape and the backdrop close it; focus returns. */
export function Drawer({title,onClose,children,width,lang}:{title:string;onClose:()=>void;children:ReactNode;width?:560|860|900;lang:Lang}){
 const ref=useRef<HTMLDialogElement>(null),id=useId();
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal?.();return()=>{d?.close?.();};},[]);
 return <dialog ref={ref} className={s.box} data-w={width} aria-labelledby={id} onCancel={e=>{e.preventDefault();onClose();}}
  onClick={e=>{if(e.target===ref.current)onClose();}}>
  <div className={s.boxHead}><h2 id={id}>{title}</h2><button type="button" className={s.sm} onClick={onClose} aria-label={lang==="fr"?"Fermer":"Close"}><Ic icon={X}/></button></div>
  {children}
 </dialog>;
}
/** fld(): the label, the control, 10px after. */
export function Field({label,children,id}:{label:string;children:ReactNode;id:string}){
 return <div><label htmlFor={id}>{label}</label>{children}<div className={s.gap10}/></div>;
}
export function Acts({children}:{children:ReactNode}){return <div className={s.acts}>{children}</div>;}
/** The detail table of a drawer: Item / Detail. */
export function Detail({rows,lang}:{rows:readonly (readonly [string,ReactNode])[];lang:Lang}){
 return <table className={s.dl}><thead><tr><th scope="col">{lang==="fr"?"Élément":"Item"}</th><th scope="col">{lang==="fr"?"Détail":"Detail"}</th></tr></thead>
  <tbody>{rows.map(([k,v])=><tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>;
}

/** toast(): one short line at the bottom, also said to screen readers: [what to draw, a success, a failure (stays until closed)]. */
export function useToast():[ReactNode,(m:string)=>void,(m:string)=>void]{
 const notice=useSavedNotice();
 return [<SavedNotice key="toast" notice={notice} className={s.toast}/>,notice.say,notice.fail];
}

/** A read that failed or was refused is said, never shown as an empty list. */
export function Unread({phase,lang,what}:{phase:"reading"|"failed"|"denied"|"ready"|"off"|"login";lang:Lang;what:string}){
 if(phase==="ready")return null;
 // "off" is a 503: the service gave no answer, or the hospital has not switched it on. It is never a matter of the person's job.
 const t=phase==="off"?(lang==="fr"?"Lecture impossible : "+what+". Le service ne répond pas, ou cette partie n’est pas activée dans cet hôpital. Rouvrez la page dans une minute ; si cela continue, prévenez l’administrateur.":"Could not read "+what+". The service does not answer, or this part is not switched on in this hospital. Open the page again in a minute; if this stays, tell the administrator.")
  :phase==="reading"?(lang==="fr"?"Lecture…":"Reading…"):phase==="failed"||phase==="login"?(lang==="fr"?"Lecture impossible : "+what+". Cela ne signifie pas qu’il n’y a rien.":"Could not read "+what+". This does not mean there is nothing.")
  :(lang==="fr"?"Non ouvert à votre rôle ici : "+what+".":"Not open to your role here: "+what+".");
 return <p className={s.empty} role="status">{t}</p>;
}
