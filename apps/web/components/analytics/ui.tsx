"use client";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {ChevronLeft,ChevronRight,LogIn,RotateCw} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {PanelAction,StateMessage} from "../dashboards/kit";
import type {StateKind} from "../dashboards/kit";
import {createContext,useCallback,useContext,useEffect,useId,useRef,useState} from "react";
import type {ReactNode} from "react";
import styles from "./analytics.module.css";
import {dictionaries,errorKey,safetyLabel,translate} from "../../lib/analytics/i18n";
import type {Key,Lang} from "../../lib/analytics/i18n";
import type {Failure,Result} from "../../lib/analytics/client";

type Ctx={lang:Lang;t:(k:Key,v?:Record<string,string|number>)=>string;online:boolean};
const AnContext=createContext<Ctx>({lang:"en",t:(k,v)=>translate("en",k,v),online:true});
export function useAn(){return useContext(AnContext);}

const NAV:{href:string;key:Key;id:string}[]=[
 {href:screenPath("M28-S01"),key:"nav.dashboard",id:"M28-S01"},
 {href:screenPath("M28-S02"),key:"nav.clinical",id:"M28-S02"},
 {href:screenPath("M28-S03"),key:"nav.financial",id:"M28-S03"},
 {href:screenPath("M28-S04"),key:"nav.reports",id:"M28-S04"},
 {href:screenPath("M28-S05"),key:"nav.exports",id:"M28-S05"}
];
export {NAV};

export function AnFrame({active,title,intro,children}:{active:string;title:Key;intro:Key;children:ReactNode}){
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
 return <AnContext.Provider value={{lang,t,online}}>
  <div className={styles.root}>
   <a className={styles.skip} href="#content">{t("skip")}</a>
   <div className={styles.shell}>
    <header className={styles.header}>
     <div className={styles.headerText} data-screen-id={NAV.find(n=>n.key===`nav.${active}`)?.id} data-title={t(title)}>
      <h1>{t(title)}</h1>
      <p className={styles.intro}>{t(intro)}</p>
     </div>
     <OutsideShell><div className={styles.langBox}>
      <label htmlFor="m28-lang">{t("lang.label")}</label>
      <select id="m28-lang" className={styles.input} value={lang} onChange={e=>change(e.target.value)}>
       <option value="en">English</option><option value="fr">Français</option>
      </select>
     </div></OutsideShell>
    </header>
    <nav className={styles.nav} aria-label={lang==="fr"?"Vues analytiques":"Analytics views"}>
     {NAV.map(n=><a key={n.id} href={n.href} className={styles.tab} aria-current={n.key===`nav.${active}`?"page":undefined}>{t(n.key)}</a>)}
    </nav>
    {!online&&<StateMessage kind="unavailable" message={t("state.offline")}/>}
    <section id="content" tabIndex={-1}>{children}</section>
   </div>
  </div>
 </AnContext.Provider>;
}

export function Loading(){
 const {t}=useAn();
 return <StateMessage kind="loading" message={t("state.loading")}/>;
}
export function Empty({hint=true,message}:{hint?:boolean;message?:Key}){
 const {t}=useAn();
 return hint?<StateMessage kind="empty" title={t(message??"state.empty")} message={t("state.emptyHint")}/>:<StateMessage kind="empty" message={t(message??"state.empty")}/>;
}
/** Full-panel failure state for a failed load. */
export function FailureView({failure,onRetry}:{failure:Failure;onRetry?:()=>void}){
 const {t}=useAn();
 const kind:StateKind=failure.kind==="unauthorized"?"login":failure.kind==="forbidden"?"denied":failure.kind==="offline"||failure.kind==="notconfigured"?"unavailable":failure.kind==="notfound"?"empty":"error";
 let title:Key="state.error",hint:Key="state.errorHint";
 if(failure.kind==="unauthorized"){title="state.unauthorized";hint="state.unauthorizedHint";}
 else if(failure.kind==="forbidden"){title="state.forbidden";hint="state.forbiddenHint";}
 else if(failure.kind==="notfound"){title="state.notFound";hint="state.emptyHint";}
 else if(failure.kind==="offline"){title="state.offline";hint="state.errorHint";}
 else if(failure.kind==="notconfigured"){title="state.notConfigured";hint="state.notConfiguredHint";}
 const action=failure.kind==="unauthorized"?<PanelAction href={screenPath("G-S01")} icon={LogIn}>{t("state.signIn")}</PanelAction>
  :onRetry&&failure.kind!=="forbidden"?<PanelAction onClick={onRetry} icon={RotateCw}>{t("common.retry")}</PanelAction>:undefined;
 return <StateMessage kind={kind} title={t(title)} message={t(hint)} action={action}/>;
}
/** Inline result of a failed action (409/422/403…). Safety codes are listed in plain words. */
export function ActionError({failure,onReload}:{failure:Failure|null;onReload?:()=>void}){
 const {t,lang}=useAn();
 if(!failure)return null;
 if(failure.kind==="unauthorized")return <FailureView failure={failure}/>;
 const key=errorKey(failure.code);
 const msg=key==="err.generic"?t("err.generic",{code:failure.code}):t(key);
 const stale=failure.code==="stale_version";
 const kind:StateKind=failure.kind==="forbidden"?"denied":"error";
 return <div role="alert"><StateMessage kind={kind} title={msg} message={failure.details.map(d=>safetyLabel(lang,d)).join(" · ")}
  action={stale&&onReload?<PanelAction onClick={onReload} icon={RotateCw}>{t("common.reload")}</PanelAction>:undefined}/></div>;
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
  case "OK":case "SUCCEEDED":case "READY":case "APPROVED":case "VERIFIED":return "ok";
  case "QUEUED":case "REQUESTED":case "PENDING":case "RUNNING":case "DRAFT":return "info";
  case "INCOMPLETE":case "STALE":return "warn";
  case "FAILED":case "REJECTED":case "EXPIRED":case "SUSPENDED":return "danger";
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
 const {t}=useAn();
 const pages=Math.max(1,Math.ceil(total/size));
 return <div className={styles.pager}>
  <span role="status">{t("common.total",{total})} · {t("common.page",{page:page+1,pages})}</span>
  <span className={styles.actions} style={{marginTop:0}}>
   <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={page<=0} onClick={()=>onPage(page-1)}><ChevronLeft aria-hidden="true"/>{t("common.previous")}</button>
   <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={pages<=page+1} onClick={()=>onPage(page+1)}><ChevronRight aria-hidden="true"/>{t("common.next")}</button>
  </span>
 </div>;
}
/** A button that is either wired to an action or disabled WITH a visible reason. */
export function ActionButton({label,icon:I,onClick,reason,tone="primary",busy}:{label:string;icon:LucideIcon;onClick:()=>void;reason?:string|null;tone?:"primary"|"secondary"|"danger";busy?:boolean}){
 const {online,t}=useAn();
 const why=reason??(!online?t("disabled.offline"):null);
 const cls=tone==="danger"?styles.btnDanger:tone==="secondary"?styles.btnSecondary:"";
 const id=useId();
 return <span>
  <button type="button" className={`${styles.btn} ${cls}`} disabled={!!why||busy} aria-describedby={why?id:undefined} onClick={onClick}><I aria-hidden="true"/>{label}</button>
  {why&&<span id={id} className={styles.actionNote} style={{display:"block"}}>{why}</span>}
 </span>;
}
export function fmtTime(_lang:Lang,iso:string|null|undefined):string{return iso?showTime(iso):"—";}
/** A calendar day (YYYY-MM-DD) in the hospital date format, without a time. */
export function fmtDay(day:string|null|undefined):string{return day?showTime(/^\d{4}-\d{2}-\d{2}$/.test(day)?day+"T12:00:00":day).split(" ")[0]:"—";}
/** A readable form of an internal key ("WARD_GROUP" → "Ward group"); used only when no proper label exists. */
export function humanize(key:string|null|undefined):string{if(!key)return "—";const s=String(key).replace(/[_.\-:]+/g," ").replace(/([a-z])([A-Z])/g,"$1 $2").trim().toLowerCase();return s.charAt(0).toUpperCase()+s.slice(1);}
/** No staff name is read on these screens yet: a plain word plus a short reference for support. */
export function staffRef(lang:Lang,id:string|null|undefined):string{if(!id)return "—";return (lang==="fr"?"Membre du personnel":"Staff member")+" · "+String(id).slice(0,8);}
const DIM:Record<string,[string,string]>={ALL:["All","Tous"],TOTAL:["Total","Total"],WARD:["Ward","Service"],UNIT:["Unit","Unité"],DEPARTMENT:["Department","Département"],SERVICE:["Service","Service"],SPECIALTY:["Specialty","Spécialité"],SEX:["Sex","Sexe"],GENDER:["Sex","Sexe"],AGE_BAND:["Age band","Tranche d’âge"],AGE_GROUP:["Age band","Tranche d’âge"],PAYER:["Payer","Payeur"],PAYER_TYPE:["Payer type","Type de payeur"],FACILITY:["Facility","Établissement"],SITE:["Site","Site"],ENCOUNTER_TYPE:["Encounter type","Type de venue"],CLASS:["Class","Classe"],DIAGNOSIS:["Diagnosis","Diagnostic"],PROGRAMME:["Programme","Programme"],PROGRAM:["Programme","Programme"],DAY:["Day","Jour"],WEEK:["Week","Semaine"],MONTH:["Month","Mois"],QUARTER:["Quarter","Trimestre"],YEAR:["Year","Année"],MALE:["Male","Masculin"],FEMALE:["Female","Féminin"],OTHER:["Other","Autre"],UNKNOWN:["Unknown","Inconnu"],NONE:["None","Aucun"]};
/** Breakdown key in plain words (EN/FR). A "group:value" key translates the group and keeps the value.
 * An unknown key is shown as the code itself, the same in both languages, so a French screen never shows an English guess. */
export function dimLabel(lang:Lang,key:string|null|undefined):string{const k=String(key??"").trim();if(!k)return "—";const w=DIM[k.toUpperCase()];if(w)return lang==="fr"?w[1]:w[0];const m=/^([A-Za-z_]+)\s*[:=]\s*(.+)$/.exec(k);if(m){const g=DIM[m[1].toUpperCase()],v=DIM[m[2].toUpperCase()];if(g)return (lang==="fr"?g[1]:g[0])+" : ".slice(lang==="fr"?0:1)+(v?(lang==="fr"?v[1]:v[0]):m[2]);}return k;}
export {styles,dictionaries};
