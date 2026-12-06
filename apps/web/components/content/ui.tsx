"use client";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import type {LucideIcon} from "lucide-react";
import {BookOpen,ChevronLeft,ChevronRight,ClipboardCheck,LogIn,Package,Pill,Power,RefreshCw,RotateCw} from "lucide-react";
import Link from "next/link";
import shellCatalog from "../../lib/app-shell/catalog.json";
import {createContext,useCallback,useContext,useEffect,useRef,useState} from "react";
import type {ReactNode} from "react";
import styles from "./content.module.css";
import {dictionaries,errorKey,safetyLabel,translate} from "../../lib/content/i18n";
import type {Key,Lang} from "../../lib/content/i18n";
import type {Failure,Result} from "../../lib/content/client";

const CANONICAL_NAV_HREF=new Map(shellCatalog.groups.flatMap(group=>group.modules.flatMap(module=>module.screens.map(screen=>[screen.id,screen.route] as const))));

type Ctx={lang:Lang;t:(k:Key,v?:Record<string,string|number>)=>string;online:boolean};
const ContentContext=createContext<Ctx>({lang:"en",t:(k,v)=>translate("en",k,v),online:true});
export function useContent(){return useContext(ContentContext);}

const NAV:{href:string;key:Key;id:string;icon:LucideIcon}[]=[
 {href:"/workforce/content/terminology",key:"nav.terminology",id:"M30-S01",icon:BookOpen},
 {href:"/workforce/content/formulary",key:"nav.formulary",id:"M30-S02",icon:Pill},
 {href:"/workforce/content/packages",key:"nav.packages",id:"M30-S03",icon:Package},
 {href:"/workforce/content/approvals",key:"nav.approvals",id:"M30-S04",icon:ClipboardCheck},
 {href:"/workforce/content/activation",key:"nav.activation",id:"M30-S05",icon:Power}
];
export {NAV};

export function ContentFrame({active,title,intro,children}:{active:string;title:Key;intro:Key;children:ReactNode}){
 const [lang,setLang]=useShellLanguage();
 useFacilityProfile();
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
 return <ContentContext.Provider value={{lang,t,online}}>
  <div className={styles.root}>
   <a className={styles.skip} href="#content">{t("skip")}</a>
   <div className={styles.shell}>
    <header className={styles.header}>
     <div className={styles.headerText}>
      <p className={styles.eyebrow} data-screen-id={NAV.find(n=>n.href.endsWith(active))?.id}>{t("app.subtitle")}</p>
      <h1 className={styles.title}>{t(title)}</h1>
      <p className={styles.intro}>{t(intro)}</p>
     </div>
     <OutsideShell><div className={styles.langBox}>
      <label htmlFor="m26-lang">{t("lang.label")}</label>
      <select id="m26-lang" className={styles.input} value={lang} onChange={e=>change(e.target.value)}>
       <option value="en">English</option><option value="fr">Français</option>
      </select>
     </div></OutsideShell>
    </header>
    <nav aria-label={t("nav.label")}>
     <ul className={styles.nav}>
      {NAV.map(n=><li key={n.href}><Link href={CANONICAL_NAV_HREF.get(n.id)??n.href} data-screen-id={n.id} aria-current={n.href.endsWith(active)?"page":undefined}>
       <n.icon className="icon-md" aria-hidden="true"/>{t(n.key)}</Link></li>)}
     </ul>
    </nav>
    {!online&&<div className={`${styles.banner} ${styles.bannerWarn}`} role="status"><strong>{t("state.offline")}</strong></div>}
    <section id="content" tabIndex={-1}>{children}</section>
   </div>
  </div>
 </ContentContext.Provider>;
}

export function Loading(){
 const {t}=useContent();
 return <div className={styles.state} role="status" aria-live="polite"><h3>{t("state.loading")}</h3></div>;
}
export function Empty({hint=true,message}:{hint?:boolean;message?:Key}){
 const {t}=useContent();
 return <div className={styles.state} role="status"><h3>{t(message??"state.empty")}</h3>{hint&&<p>{t("state.emptyHint")}</p>}</div>;
}
/** Full-panel failure state for a failed load. */
export function FailureView({failure,onRetry}:{failure:Failure;onRetry?:()=>void}){
 const {t}=useContent();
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
   {failure.kind==="unauthorized"&&<a className={styles.btn} href="/login?workspace=operations"><LogIn className="icon-md" aria-hidden="true"/>{t("state.signIn")}</a>}
   {onRetry&&failure.kind!=="unauthorized"&&failure.kind!=="forbidden"&&
    <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onRetry}><RotateCw aria-hidden="true"/>{t("common.retry")}</button>}
  </div>
 </div>;
}
/** Inline result of a failed action (409/422/403…). Safety codes are listed in plain words. */
export function ActionError({failure,onReload}:{failure:Failure|null;onReload?:()=>void}){
 const {t,lang}=useContent();
 if(!failure)return null;
 if(failure.kind==="unauthorized")return <FailureView failure={failure}/>;
 const key=errorKey(failure.code);
 const msg=key==="err.generic"?t("err.generic",{code:failure.code}):t(key);
 const stale=failure.code==="stale_version";
 return <div className={`${styles.banner} ${failure.kind==="conflict"||failure.kind==="invalid"?styles.bannerDanger:styles.bannerWarn}`} role="alert">
  <strong>{msg}</strong>
  {failure.details.length>0&&<p>{failure.details.map(d=>safetyLabel(lang,d)).join(" · ")}</p>}
  {stale&&onReload&&<div className={styles.actions}><button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onReload}><RefreshCw aria-hidden="true"/>{t("common.reload")}</button></div>}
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
  case "APPROVED":case "PUBLISHED":case "ACTIVE":case "PASSED":case "FIRED":return "ok";
  case "DRAFT":case "VALIDATED":case "PROPOSED":return "info";
  case "IN_REVIEW":case "SUBMITTED":case "DEPRECATED":case "ROLLED_BACK":case "INDETERMINATE":case "WARNING":return "warn";
  case "REJECTED":case "REVOKED":case "VALIDATION_FAILED":case "SUSPENDED":case "FAILED":case "CRITICAL":return "danger";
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

export function Field({label,hint,children,wide,id}:{label:string;hint?:string;children:ReactNode;wide?:boolean;id:string}){
 return <div className={`${styles.field} ${wide?styles.wide:""}`}>
  <label htmlFor={id}>{label}</label>{children}{hint&&<span className={styles.hint} id={id+"-hint"}>{hint}</span>}
 </div>;
}
export function Pager({page,size,total,onPage}:{page:number;size:number;total:number;onPage:(p:number)=>void}){
 const {t}=useContent();
 const pages=Math.max(1,Math.ceil(total/size));
 return <div className={styles.pager}>
  <span role="status">{t("common.total",{total})} · {t("common.page",{page:page+1,pages})}</span>
  <span className={styles.actions} style={{marginTop:0}}>
   <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={page<=0} onClick={()=>onPage(page-1)}><ChevronLeft aria-hidden="true"/>{t("common.previous")}</button>
   <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={page+1>=pages} onClick={()=>onPage(page+1)}>{t("common.next")}<ChevronRight aria-hidden="true"/></button>
  </span>
 </div>;
}
/** A button that is either wired to an action or disabled WITH a visible reason. */
export function ActionButton({icon:Icon,label,onClick,reason,tone="primary",busy}:{icon?:LucideIcon;label:string;onClick:()=>void;reason?:string|null;tone?:"primary"|"secondary"|"danger";busy?:boolean}){
 const {online,t}=useContent();
 const why=reason??(!online?t("disabled.offline"):null);
 const cls=tone==="danger"?styles.btnDanger:tone==="secondary"?styles.btnSecondary:"";
 const id=`why-${label.replace(/\W+/g,"-")}`;
 return <span>
  <button type="button" className={`${styles.btn} ${cls}`} disabled={!!why||busy} aria-describedby={why?id:undefined} onClick={onClick}>{Icon&&<Icon aria-hidden="true"/>}{label}</button>
  {why&&<span id={id} className={styles.actionNote} style={{display:"block"}}>{why}</span>}
 </span>;
}
export function fmtTime(_lang:Lang,iso:string|null|undefined):string{return iso?showTime(iso):"—";}
/** A readable form of an internal key ("WARD_GROUP" → "Ward group"); used only when no proper label exists. */
export function humanize(key:string|null|undefined):string{if(!key)return "—";const s=String(key).replace(/[_.\-:]+/g," ").replace(/([a-z])([A-Z])/g,"$1 $2").trim().toLowerCase();return s.charAt(0).toUpperCase()+s.slice(1);}
/** No staff name is read on these screens yet: a plain word plus a short reference for support. */
export function staffRef(lang:Lang,id:string|null|undefined):string{if(!id)return "—";return (lang==="fr"?"Membre du personnel":"Staff member")+" · "+String(id).slice(0,8);}
const SEV:Record<string,[string,string]>={CRITICAL:["Critical","Critique"],SEVERE:["Severe","Sévère"],HIGH:["High","Élevée"],MAJOR:["Major","Majeure"],MODERATE:["Moderate","Modérée"],MEDIUM:["Medium","Moyenne"],MINOR:["Minor","Mineure"],LOW:["Low","Faible"],INFO:["Information","Information"],INFORMATIONAL:["Information","Information"],NOTICE:["Notice","Avis"],WARNING:["Warning","Avertissement"],WARN:["Warning","Avertissement"],CAUTION:["Caution","Prudence"],ERROR:["Error","Erreur"],BLOCKING:["Blocking","Bloquante"],HARD_STOP:["Hard stop","Arrêt obligatoire"],CONTRAINDICATED:["Contraindicated","Contre-indiquée"],NONE:["None","Aucune"]};
/** Severity in plain words (EN/FR). An unknown value is shown as the code itself, the same in both languages, never an English guess. */
export function severityWord(lang:Lang,v:string|null|undefined):string{const raw=String(v??"").trim();const w=SEV[raw.toUpperCase().replace(/[\s-]+/g,"_")];const word=w?(lang==="fr"?w[1]:w[0]).toLowerCase():(raw||"—");return (lang==="fr"?"Gravité : ":"Severity: ")+word;}
export {styles,dictionaries};
