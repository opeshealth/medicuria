"use client";
/**
 * The parts of the doctor's drawn list pages (2-doctor.html, 13 Dec 2026) that DrawnPage.tsx does not hold: the one-line "not connected yet"
 * note, the chart cards under the list (count rows and ring), the read of one JSON list, and the wrapper that shows
 * the drawn page first only when no patient was handed to the screen. Every figure is what a read returned; nothing is invented.
 */
import {useSearchParams} from "next/navigation";
import {startTransition,useEffect,useState,type ComponentType,type ReactNode,type SVGProps,type MouseEvent} from "react";
import {ArrowLeft,CircleDashed} from "lucide-react";
import {TaskScreen} from "./PageMore";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {cachedGetJson} from "../../../lib/request-cache.mjs";
import {readTwice} from "../../../lib/read-again.mjs";
import {readWorklistPages} from "../../../lib/beds/worklist-pages.mjs";
import {handOffActivePatient,takeActivePatient} from "../../../lib/patient-context/active-patient";
import {fullAddress} from "../../../lib/patient-context/plain-address.ts";
import s from "./drawn-more.module.css";

type Icon=ComponentType<SVGProps<SVGSVGElement>>;
export type Lang="en"|"fr";

/** A drawn block with no read behind it: one short grey line in the block, never a banner and never a zero. */
export function NotConnected({children}:{children:ReactNode}){
 return <p className={s.none} data-not-connected=""><CircleDashed aria-hidden="true"/>{children}</p>;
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
 return <table className={s.sum} aria-label={label}>
  <thead><tr><th scope="col">{words.what}</th><th scope="col">{words.n}</th></tr></thead>
  <tbody>{rows.map(r=><tr key={r.key}><td>{r.label}</td><td>{r.value}</td></tr>)}</tbody>
  <tfoot><tr><th scope="row">{totalWord??words.total}</th><td>{total}</td></tr></tfoot>
 </table>;
}

/** While a list reads itself again its last answer stays on screen: it is still "ready", not a blank "reading". */
export const shownPhase=(r:{phase:ReadPhase;data:unknown}):ReadPhase=>r.phase==="reading"&&r.data!==null?"ready":r.phase;
/** The same read for a page that reads itself again: "reading" only until the first answer, so nothing blinks. */
export const steady=<R extends {phase:ReadPhase;data:unknown}>(r:R):R=>({...r,phase:shownPhase(r)});
export type ReadPhase="off"|"reading"|"ready"|"denied"|"login"|"failed";
/** One GET of a same-origin list. A refusal or a failure is said as such, never as an empty list. Panels that ask for the same list in the same
 * instant share one request; nothing is kept, and a later `again` always reads again. */
export function useJsonRead<T>(url:string|null,parse:(body:unknown)=>T|null,again=0):{phase:ReadPhase;data:T|null}{
 const [state,put]=useState<{phase:ReadPhase;data:T|null;of:string|null}>({phase:url?"reading":"off",data:null,of:url});
 useEffect(()=>{
  const setState=(next:{phase:ReadPhase;data:T|null})=>put({...next,of:url});
  if(!url){setState({phase:"off",data:null});return;}
  const left=new AbortController();
  let live=true;
  put(previous=>({phase:"reading",data:previous.data,of:url}));
  void (async()=>{
   try{
    // Ten seconds for one answer, and one more try: a page opened while the server was busy used to say "could not be read" until it was opened again.
    const r=await readTwice(()=>readWorklistPages(url,u=>cachedGetJson(u,{signal:AbortSignal.any([left.signal,AbortSignal.timeout(10000)]),ttlMs:0,sameMoment:true})),{stopped:()=>!live});
    if(!live)return;
    if(r.status===401){setState({phase:"login",data:null});return;}
    if(r.status===403||r.status===404){setState({phase:"denied",data:null});return;}
    if(r.status===503){setState({phase:"off",data:null});return;}
    // Status 0: no network, no answer in time, or an answer that is not JSON.
    if(r.status<200||r.status>=300){setState({phase:"failed",data:null});return;}
    const data=parse(r.body);
    if(live)setState(data===null?{phase:"failed",data:null}:{phase:"ready",data});
   }catch{if(live)setState({phase:"failed",data:null});}
  })();
  return()=>{live=false;left.abort();};
 },[url,parse,again]);
 // An address that has only just been given is on its way: until its read starts it is "reading", never "off" or the state of the address before it.
 return url&&state.of!==url?{phase:"reading",data:state.data}:state;
}

/**
 * The drawn page, and the task screen behind it. Opened from the menu, the drawn page shows alone; its More button opens the task screen, which
 * then has a Back button. A patient handed over by a row, an alert or a link (or an older address with a key) opens the task screen straight
 * away, so no task link ever lands on a list: the hand-over is read here and handed on again, unchanged, to the screen that acts on it.
 */
export function DrawnFirst({drawn,existing,drawnLabel,existingLabel}:{drawn:ReactNode;existing:ReactNode;drawnLabel:{en:string;fr:string};existingLabel:{en:string;fr:string}}){
 const [mode,setMode]=useState<"unknown"|"task"|"menu">("unknown"),[asked,setAsked]=useState(false),[lang]=useShellLanguage();
 useEffect(()=>{
  // "open" only says that a record was open here (plain-address.ts); alone it opens nothing.
  const keys=[...new URLSearchParams(fullAddress().search).keys()].filter(key=>key!=="open"),toResult=keys.includes("result");
  // ?result= is a message of the bell: the drawn inbox opens it, also when another task was open here.
  if(toResult){startTransition(()=>{setAsked(false);setMode("menu");});return;}
  const keyed=keys.length>0;
  const taken=keyed?null:takeActivePatient();
  if(taken)handOffActivePatient({patient:taken.patient,encounter:taken.encounter||null,triageCase:taken.triageCase??null});
  // A transition: the page chosen here loads its own code, and the screen must not go blank while it does.
  startTransition(()=>setMode(keyed||taken?"task":"menu"));
 },[]);
 const result=useSearchParams()?.get("result");
 useEffect(()=>{if(result)startTransition(()=>{setAsked(false);setMode("menu");});},[result]);
 // A task link on the drawn page that leads to this same address (Results inbox "Open" on a critical result) writes its hand-over and
 // navigates nowhere new, so this page does not mount again: the hand-over is read here and the existing screen opens on it.
 const sameAddressTask=(event:MouseEvent<HTMLDivElement>)=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const link=(event.target as Element|null)?.closest?.("a[data-patient-task]") as HTMLAnchorElement|null;
  if(!link)return;
  let path="";try{path=new URL(link.href,fullAddress().href).pathname;}catch{return;}
  if(path!==fullAddress().pathname)return;
  const taken=takeActivePatient();
  if(!taken)return;
  handOffActivePatient({patient:taken.patient,encounter:taken.encounter||null,triageCase:taken.triageCase??null});
  startTransition(()=>{setMode("task");});
 };
 if(mode==="unknown")return null;
 const word=(w:{en:string;fr:string})=>lang==="fr"?w.fr:w.en;
 if(mode==="task")return <>{existing}</>;
 if(asked)return <div className={s.behind} data-task-screen=""><button type="button" className={"button-secondary "+s.back} onClick={()=>startTransition(()=>setAsked(false))}><ArrowLeft aria-hidden="true"/>{(lang==="fr"?"Retour à : ":"Back to ")+word(drawnLabel)}</button>{existing}</div>;
 return <TaskScreen.Provider value={{label:word(existingLabel),open:()=>startTransition(()=>setAsked(true))}}><div onClick={sameAddressTask}>{drawn}</div></TaskScreen.Provider>;
}

/** Minutes since a time, on the hospital's clock as the browser sees it; null for a missing or future time. */
export function minutesSince(at:string|null|undefined,now:number):number|null{
 const t=Date.parse(at??"");
 return Number.isFinite(t)&&t<=now?Math.floor((now-t)/60000):null;
}
export const drawnMore=s;
