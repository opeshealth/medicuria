"use client";
import {Field as KitField} from "../dashboards/kit/Form";
import {BadgeCheck,Calculator,CalendarDays,ChevronLeft,ChevronRight,Clock,IdCard,LogIn,RefreshCw,RotateCw,Users,type LucideIcon} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import Link from "next/link";
import {cloneElement,createContext,useCallback,useContext,useEffect,useRef,useState} from "react";
import type {ReactElement,ReactNode} from "react";
import styles from "./hr.module.css";
import {dictionaries,errorKey,safetyLabel,translate} from "../../lib/hr/i18n";
import type {Key,Lang} from "../../lib/hr/i18n";
import type {Failure,Result} from "../../lib/hr/client";

type Ctx={lang:Lang;t:(k:Key,v?:Record<string,string|number>)=>string;online:boolean};
const HrContext=createContext<Ctx>({lang:"en",t:(k,v)=>translate("en",k,v),online:true});
export function useHr(){return useContext(HrContext);}

// Canonical workstation routes only: the /workforce/hr/* paths are legacy redirects and would add a hop to history.
const NAV:{href:string;key:Key;id:string;slug:string}[]=[
 {href:screenPath("M24-S01"),key:"nav.directory",id:"M24-S01",slug:"directory"},
 {href:screenPath("M24-S02"),key:"nav.employment",id:"M24-S02",slug:"employment"},
 {href:screenPath("M24-S03"),key:"nav.roster",id:"M24-S03",slug:"roster"},
 {href:screenPath("M24-S04"),key:"nav.attendance",id:"M24-S04",slug:"attendance"},
 {href:screenPath("M24-S05"),key:"nav.preparation",id:"M24-S05",slug:"preparation"},
 {href:screenPath("M24-S06"),key:"nav.approval",id:"M24-S06",slug:"approval"}
];
export {NAV};
const NAV_ICONS:Record<string,LucideIcon>={directory:Users,employment:IdCard,roster:CalendarDays,attendance:Clock,preparation:Calculator,approval:BadgeCheck};

export function HrFrame({active,title,intro,children}:{active:string;title:Key;intro:Key;children:ReactNode}){
 const [lang,setLang]=useShellLanguage();
 useFacilityProfile();
 const current=NAV.find(n=>n.slug===active)??null;
 const [online,setOnline]=useState(true);
 useEffect(()=>{
  setOnline(navigator.onLine);
  const up=()=>setOnline(true),down=()=>setOnline(false);
  window.addEventListener("online",up);window.addEventListener("offline",down);
  return()=>{window.removeEventListener("online",up);window.removeEventListener("offline",down);};
 },[]);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const t=useCallback((k:Key,v?:Record<string,string|number>)=>translate(lang,k,v),[lang]);
 const change=(value:string)=>{
  const next:Lang=value==="fr"?"fr":"en";setLang(next);
 };
 return <HrContext.Provider value={{lang,t,online}}>
  <div className={styles.root}>
   <a className={styles.skip} href="#content">{t("skip")}</a>
   <div className={styles.shell}>
    <header className={styles.header}>
     <div className={styles.headerText}>
      <OutsideShell><p className={styles.eyebrow} data-screen-id={current?.id}>{t("app.subtitle")}</p></OutsideShell>
      <h1 className={styles.title}>{t(title)}</h1>
      <p className={styles.intro}>{t(intro)}</p>
     </div>
     <OutsideShell><div className={styles.langBox}>
      <label htmlFor="m24-lang">{t("lang.label")}</label>
      <select id="m24-lang" className={styles.input} value={lang} onChange={e=>change(e.target.value)}>
       <option value="en">English</option><option value="fr">Français</option>
      </select>
     </div></OutsideShell>
    </header>
    <nav aria-label={t("nav.label")}>
     <ul className={styles.nav}>
      {NAV.map(n=>{const Icon=NAV_ICONS[n.slug];return <li key={n.href}><Link href={n.href} data-screen-id={n.id} aria-current={current?.id===n.id?"page":undefined}>
       <Icon aria-hidden="true" className="icon-md"/>{t(n.key)}</Link></li>;})}
     </ul>
    </nav>
    {!online&&<div className={`${styles.banner} ${styles.bannerWarn}`} role="status"><strong>{t("state.offline")}</strong></div>}
    <section id="content" tabIndex={-1} data-real-screen-id={current?.id}>{children}</section>
   </div>
  </div>
 </HrContext.Provider>;
}

export function Loading(){
 const {t}=useHr();
 return <div className={styles.state} role="status" aria-live="polite"><h3>{t("state.loading")}</h3></div>;
}
export function Empty({hint=true,message}:{hint?:boolean;message?:Key}){
 const {t}=useHr();
 return <div className={styles.state} role="status"><h3>{t(message??"state.empty")}</h3>{hint&&<p>{t("state.emptyHint")}</p>}</div>;
}
/** Full-panel failure state for a failed load. */
export function FailureView({failure,onRetry}:{failure:Failure;onRetry?:()=>void}){
 const {t}=useHr();
 const tone=failure.kind==="unauthorized"||failure.kind==="forbidden"?styles.bannerWarn:styles.bannerDanger;
 let title:Key="state.error",hint:Key="state.errorHint";
 if(failure.kind==="unauthorized"){title="state.unauthorized";hint="state.unauthorizedHint";}
 else if(failure.kind==="forbidden"){title="state.forbidden";hint="state.forbiddenHint";}
 else if(failure.kind==="notfound"){title="state.notFound";hint="state.emptyHint";}
 else if(failure.kind==="offline"){title="state.offline";hint="state.errorHint";}
 else if(failure.kind==="notconfigured"){title="state.notConfigured";hint="state.errorHint";}
 return <div className={`${styles.banner} ${tone}`} role="alert">
  <strong>{t(title)}</strong><p>{t(hint)}</p>
  <div className={styles.actions}>
   {failure.kind==="unauthorized"&&<a className={styles.btn} href="/login?workspace=operations"><LogIn aria-hidden="true" className="icon-md"/>{t("state.signIn")}</a>}
   {onRetry&&failure.kind!=="unauthorized"&&failure.kind!=="forbidden"&&
    <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onRetry}><RotateCw aria-hidden="true" className="icon-md"/>{t("common.retry")}</button>}
  </div>
 </div>;
}
/** Inline result of a failed action (409/422/403…). Safety codes are listed in plain words. */
export function ActionError({failure,onReload}:{failure:Failure|null;onReload?:()=>void}){
 const {t,lang}=useHr();
 if(!failure)return null;
 if(failure.kind==="unauthorized")return <FailureView failure={failure}/>;
 const key=errorKey(failure.code);
 const msg=key==="err.generic"?t("err.generic",{code:failure.code}):t(key);
 const stale=failure.code==="stale_version";
 return <div className={`${styles.banner} ${failure.kind==="conflict"||failure.kind==="invalid"?styles.bannerDanger:styles.bannerWarn}`} role="alert">
  <strong>{msg}</strong>
  {failure.details.length>0&&<p>{failure.details.map(d=>safetyLabel(lang,d)).join(" · ")}</p>}
  {stale&&onReload&&<div className={styles.actions}><button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onReload}><RefreshCw aria-hidden="true" className="icon-md"/>{t("common.reload")}</button></div>}
 </div>;
}
export function Notice({children}:{children:ReactNode}){
 return <div className={`${styles.banner} ${styles.bannerOk}`} role="status">{children}</div>;
}

type Tone="info"|"ok"|"warn"|"danger"|"neutral";
export function Badge({tone,children}:{tone:Tone;children:ReactNode}){
 const cls={info:styles.bInfo,ok:styles.bOk,warn:styles.bWarn,danger:styles.bDanger,neutral:styles.bNeutral}[tone];
 return <span className={`${styles.badge} ${cls}`}>{children}</span>;
}
export function toneFor(status:string|null|undefined):Tone{
 switch(status){
  case "ACTIVE":case "APPROVED":case "PUBLISHED":case "CONFIRMED":case "RECONCILED":case "APPLIED":case "LOCKED":case "NOT_DUE":return "ok";
  case "ONBOARDING":case "DRAFT":case "REQUESTED":case "SUBMITTED":case "CALCULATED":case "INSTRUCTED":case "OPEN":case "CAPTURED":return "info";
  case "SUSPENDED":case "SCHEDULED":case "AWAITING_CONFIRMATION":case "DISPUTED":case "CORRECTED":return "warn";
  case "TERMINATED":case "REJECTED":case "REVERSED":case "FAILED":case "MISMATCH":case "MISSING":return "danger";
  default:return "neutral";
 }
}

/** Loads a resource, discarding stale async results when inputs change or the screen unmounts. */
export function useLoad<T>(loader:(signal:AbortSignal)=>Promise<Result<T>>,deps:unknown[]){
 const [state,setState]=useState<{phase:"loading"|"ready"|"failed";data?:T;failure?:Failure}>({phase:"loading"});
 const [tick,setTick]=useState(0);
 const latest=useRef(0);
 useEffect(()=>{
  const id=++latest.current;const ctl=new AbortController();
  setState(s=>({phase:"loading",data:s.data}));
  loader(ctl.signal).then(r=>{
   if(id!==latest.current)return;
   setState(r.ok?{phase:"ready",data:r.data}:{phase:"failed",failure:r});
  });
  return()=>ctl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[...deps,tick]);
 const reload=useCallback(()=>setTick(x=>x+1),[]);
 return {...state,reload};
}

/** The shared kit field (required mark, hint and error wiring) keyed by the control id used across HR. */
export function Field({label,hint,children,wide,id,required}:{label:string;hint?:string;children:ReactElement<Record<string,unknown>>;wide?:boolean;id:string;required?:boolean}){
 const {lang}=useHr();
 return <KitField label={label} lang={lang} hint={hint} wide={wide} required={required}>{cloneElement(children,{id})}</KitField>;
}
export function Pager({page,size,total,onPage}:{page:number;size:number;total:number;onPage:(p:number)=>void}){
 const {t}=useHr();
 const pages=Math.max(1,Math.ceil(total/size));
 return <div className={styles.pager}>
  <span role="status">{t("common.total",{total})} · {t("common.page",{page:page+1,pages})}</span>
  <span className={styles.actions} style={{marginTop:0}}>
   <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={page<=0} onClick={()=>onPage(page-1)}><ChevronLeft aria-hidden="true" className="icon-md"/>{t("common.previous")}</button>
   <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={page+1>=pages} onClick={()=>onPage(page+1)}>{t("common.next")}<ChevronRight aria-hidden="true" className="icon-md"/></button>
  </span>
 </div>;
}
/** A button that is either wired to an action or disabled WITH a visible reason. */
export function ActionButton({label,icon:Icon,onClick,reason,tone="primary",busy}:{label:string;icon:LucideIcon;onClick:()=>void;reason?:string|null;tone?:"primary"|"secondary"|"danger";busy?:boolean}){
 const {online,t}=useHr();
 const why=reason??(!online?t("disabled.offline"):null);
 const cls=tone==="danger"?styles.btnDanger:tone==="secondary"?styles.btnSecondary:"";
 const id=`why-${label.replace(/\W+/g,"-")}`;
 return <span>
  <button type="button" className={`${styles.btn} ${cls}`} disabled={!!why||busy} aria-describedby={why?id:undefined} onClick={onClick}><Icon aria-hidden="true" className="icon-md"/>{label}</button>
  {why&&<span id={id} className={styles.actionNote} style={{display:"block"}}>{why}</span>}
 </span>;
}
export function fmtTime(_lang:Lang,iso:string|null|undefined):string{return iso?showTime(iso):"—";}
/** A calendar day ("2026-12-05") in the hospital date format. Read at midday UTC so no time zone moves it to another day. */
export function fmtDay(day:string|null|undefined):string{
 if(!day)return "—";
 return /^\d{4}-\d{2}-\d{2}$/.test(day)?showTime(day+"T12:00:00Z",{utc:true}).split(" ")[0]:day;
}
/** A user identifier shown to people: "Staff member" plus a short ID (no name is loaded for these fields). */
export function staffWho(t:Ctx["t"],id:string|null|undefined):string|null{
 if(!id)return null;const s=String(id).trim();return t("common.staffMember",{id:s.length>8?s.slice(0,8):s});
}
export {styles,dictionaries};
