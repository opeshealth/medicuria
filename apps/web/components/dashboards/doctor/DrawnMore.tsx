"use client";
/**
 * The parts of the doctor's drawn list pages (2-doctor.html, 13 Dec 2026) that DrawnPage.tsx does not hold: the one-line "not connected yet"
 * note, the "Other … screens" row, the chart cards under the list (count rows and ring), the read of one JSON list, and the wrapper that shows
 * the drawn page first only when no patient was handed to the screen. Every figure is what a read returned; nothing is invented.
 */
import {startTransition,useEffect,useState,type ComponentType,type ReactNode,type SVGProps,type MouseEvent} from "react";
import Link from "next/link";
import {ChevronRight,CircleDashed} from "lucide-react";
import {screenLabel,screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {useSidebarRoutes} from "../../app-shell/ShellControls";
import {TabbedScreenStack} from "../../app-shell/TabbedScreenStack";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {cachedGetJson} from "../../../lib/request-cache.mjs";
import {handOffActivePatient,takeActivePatient} from "../../../lib/patient-context/active-patient";
import s from "./drawn-more.module.css";

type Icon=ComponentType<SVGProps<SVGSVGElement>>;
export type Lang="en"|"fr";

/** A drawn block with no read behind it: one short grey line in the block, never a banner and never a zero. */
export function NotConnected({children}:{children:ReactNode}){
 return <p className={s.none} data-not-connected=""><CircleDashed aria-hidden="true"/>{children}</p>;
}

/** Drawn "Other … screens": the menu item's other pages, each only when the signed-in menu can open it. */
export type ScreenGroup={en:string;fr:string;ids:readonly string[]};
export function OtherScreens({label,ids,lang,groups}:{label:string;ids:readonly string[];lang:Lang;groups?:readonly ScreenGroup[]}){
 const sidebar=useSidebarRoutes();
 const open=ids.filter(id=>{try{return sidebar.includes(screenPath(id));}catch{return false;}});
 if(!open.length)return null;
 // 2-doctor.html "mc-more" (17 Dec): many extra screens fold into one closed "More screens (n)" list, grouped in columns.
 if(groups){
  const cols=groups.map(g=>({g,ids:open.filter(id=>g.ids.includes(id))})).filter(c=>c.ids.length);
  return <details className={s.more} data-drawn-other="">
   <summary>{(lang==="fr"?"Autres écrans":"More screens")+" ("+open.length+")"}</summary>
   <div className={s.moreGrid}>{cols.map(({g,ids:list})=><div key={g.en}><h3>{lang==="fr"?g.fr:g.en}</h3>
    <ul>{list.map(id=><li key={id}><Link className={s.otherLink} href={screenPath(id)} prefetch={false}><ChevronRight aria-hidden="true"/>{screenLabel(id,lang)}</Link></li>)}</ul></div>)}</div>
  </details>;
 }
 return <nav className={s.other} aria-label={label} data-drawn-other="">
  <small>{label}</small>
  <ul>{open.map(id=><li key={id}><Link className={s.otherLink} href={screenPath(id)} prefetch={false}><ChevronRight aria-hidden="true"/>{screenLabel(id,lang)}</Link></li>)}</ul>
 </nav>;
}

/** Drawn chart row: the cards side by side (two or three), one under the other on a phone. */
export function DrawnCharts({label,children}:{label:string;children:ReactNode}){
 return <section className={s.charts} aria-label={label} data-drawn-charts="">{children}</section>;
}
/** Drawn chart card: white, 1px border, radius 9, padding 14px 16px, the bold navy title with its icon. */
export function DrawnChart({icon:I,title,children,...rest}:{icon:Icon;title:string;children:ReactNode}&Record<`data-${string}`,string|undefined>){
 return <div className={s.chart} {...rest}><h3 className={s.chartTitle}><I aria-hidden="true"/>{title}</h3>{children}</div>;
}

export type Count={key:string;label:string;value:number;tone?:"navy"|"blue"|"green"|"amber"|"red"|"grey"};
const TONES=["navy","blue","green","amber","red","grey"] as const;
/** Drawn count rows: the 10px swatch, the words, the figure; a bar under each in proportion to the largest. */
export function CountRows({rows,label}:{rows:readonly Count[];label:string}){
 const max=Math.max(1,...rows.map(r=>r.value));
 return <dl className={s.rows} aria-label={label}>{rows.map((r,i)=><div key={r.key} className={s.row}>
  <dt><span className={s.swatch} data-tone={r.tone??TONES[i%TONES.length]} aria-hidden="true"/>{r.label}</dt><dd>{r.value}</dd>
  <span className={s.track} aria-hidden="true"><span className={s.fill} data-tone={r.tone??TONES[i%TONES.length]} style={{inlineSize:Math.round(r.value/max*100)+"%"}}/></span>
 </div>)}</dl>;
}
/** 17 Dec: no pie or ring charts. The same rows as a short table with its total (the name stays so every caller keeps working). */
export function CountRing({rows,label,total:totalWord}:{rows:readonly Count[];label:string;total?:string}){
 const total=rows.reduce((n,r)=>n+r.value,0);
 const [shell]=useShellLanguage();
 const words=shell==="fr"?{what:"Libellé",n:"Nombre",total:"Total"}:{what:"Item",n:"Number",total:"Total"};
 return <table className={s.sum+" list-rows"} aria-label={label}>
  <thead><tr><th scope="col">{words.what}</th><th scope="col">{words.n}</th></tr></thead>
  <tbody>{rows.map(r=><tr key={r.key}><td>{r.label}</td><td>{r.value}</td></tr>)}</tbody>
  <tfoot><tr><th scope="row">{totalWord??words.total}</th><td>{total}</td></tr></tfoot>
 </table>;
}

export type ReadPhase="off"|"reading"|"ready"|"denied"|"login"|"failed";
/** One GET of a same-origin list. A refusal or a failure is said as such, never as an empty list. Panels that ask for the same list in the same
 * instant share one request; nothing is kept, and a later `again` always reads again. */
export function useJsonRead<T>(url:string|null,parse:(body:unknown)=>T|null,again=0):{phase:ReadPhase;data:T|null}{
 const [state,setState]=useState<{phase:ReadPhase;data:T|null}>({phase:url?"reading":"off",data:null});
 useEffect(()=>{
  if(!url){setState({phase:"off",data:null});return;}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  let live=true;
  setState(previous=>({phase:"reading",data:previous.data}));
  void (async()=>{
   try{
    const r=await cachedGetJson(url,{signal:controller.signal,ttlMs:0,sameMoment:true});
    if(!live)return;
    if(r.status===401){setState({phase:"login",data:null});return;}
    if(r.status===403||r.status===404){setState({phase:"denied",data:null});return;}
    if(r.status===503){setState({phase:"off",data:null});return;}
    // Status 0: no network, no answer in time, or an answer that is not JSON.
    if(r.status<200||r.status>=300){setState({phase:"failed",data:null});return;}
    const data=parse(r.body);
    if(live)setState(data===null?{phase:"failed",data:null}:{phase:"ready",data});
   }catch{if(live)setState({phase:"failed",data:null});}
   finally{clearTimeout(timer);}
  })();
  return()=>{live=false;controller.abort();clearTimeout(timer);};
 },[url,parse,again]);
 return state;
}

/**
 * The drawn page first, the existing screen beside it, but only when the screen was opened from the menu. A patient handed over by a row,
 * an alert or a link (or an older address with a key) opens the existing screen straight away, so no task link ever lands on a list:
 * the hand-over is read here and handed on again, unchanged, to the screen that acts on it.
 */
export function DrawnFirst({drawn,existing,drawnLabel,existingLabel}:{drawn:ReactNode;existing:ReactNode;drawnLabel:{en:string;fr:string};existingLabel:{en:string;fr:string}}){
 const [mode,setMode]=useState<"unknown"|"task"|"menu">("unknown");
 useEffect(()=>{
  const keyed=typeof window!=="undefined"&&!!window.location.search&&new URLSearchParams(window.location.search).size>0;
  const taken=keyed?null:takeActivePatient();
  if(taken)handOffActivePatient({patient:taken.patient,encounter:taken.encounter||null,triageCase:taken.triageCase??null});
  // A transition: the page chosen here loads its own code, and the screen must not go blank while it does.
  startTransition(()=>setMode(keyed||taken?"task":"menu"));
 },[]);
 // A task link on the drawn page that leads to this same address (Results inbox "Open" on a critical result) writes its hand-over and
 // navigates nowhere new, so this page does not mount again: the hand-over is read here and the existing screen opens on it.
 const sameAddressTask=(event:MouseEvent<HTMLDivElement>)=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const link=(event.target as Element|null)?.closest?.("a[data-patient-task]") as HTMLAnchorElement|null;
  if(!link)return;
  let path="";try{path=new URL(link.href,window.location.href).pathname;}catch{return;}
  if(path!==window.location.pathname)return;
  const taken=takeActivePatient();
  if(!taken)return;
  handOffActivePatient({patient:taken.patient,encounter:taken.encounter||null,triageCase:taken.triageCase??null});
  startTransition(()=>{setMode("task");});
 };
 if(mode==="unknown")return null;
 if(mode==="task")return <>{existing}</>;
 return <TabbedScreenStack tabs={[
  {id:"drawn",labelEn:drawnLabel.en,labelFr:drawnLabel.fr,content:<div onClick={sameAddressTask}>{drawn}</div>},
  {id:"screen",labelEn:existingLabel.en,labelFr:existingLabel.fr,content:existing},
 ]}/>;
}

/** Minutes since a time, on the hospital's clock as the browser sees it; null for a missing or future time. */
export function minutesSince(at:string|null|undefined,now:number):number|null{
 const t=Date.parse(at??"");
 return Number.isFinite(t)&&t<=now?Math.floor((now-t)/60000):null;
}
export const drawnMore=s;
